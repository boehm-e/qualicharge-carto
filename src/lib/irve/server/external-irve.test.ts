import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ primary: vi.fn(), fetch: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("./points-cache", () => ({ getCachedIRVEPointsResponse: mocks.primary }));
const header = "id_station_itinerance,id_pdc_itinerance,coordonneesXY,datagouv_dataset_id,datagouv_organization_or_owner";
const row = (id: string, owner = "Operator", source = "external") => `STATION,${id},"[2,48]",${source},${owner}`;
const csv = (...rows: string[]) => new Response([header, ...rows].join("\n"));

beforeEach(() => {
  vi.resetModules();
  delete (globalThis as { __deduplicatedPanIRVE?: unknown }).__deduplicatedPanIRVE;
  vi.stubGlobal("fetch", mocks.fetch.mockReset());
  mocks.primary.mockReset().mockResolvedValue({ loadedAt: 1, applicableTariffs: new Map(), stationsByKey: new Map([["S", { pdcs: [{ id_pdc_itinerance: "PDC1" }] }]]) });
});
afterEach(() => vi.unstubAllGlobals());

describe("server PAN import", () => {
  it("loads the deduplicated CSV once, filters provenance and duplicates and serves map and detail", async () => {
    mocks.fetch.mockImplementationOnce(() => csv(row("PDC1"), row("PDC2"), row("pdc2"), row("PDC5"), row("PDC3", " QualiCharge "), row("PDC4", "alias", "6818bce2d9af175f6e01a1b2")));
    const { getExternalDataset, getExternalStation } = await import("./external-irve");
    expect(await getExternalDataset(false)).toBeNull();
    const [a,b] = await Promise.all([getExternalDataset(), getExternalDataset()]);
    expect(a).toBe(b);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(mocks.fetch.mock.calls[0][0]).toBe("https://proxy.transport.data.gouv.fr/resource/consolidation-transport-irve-statique");
    const station = JSON.parse(new TextDecoder().decode(a!.body)).stations[0];
    expect(station.pdc_itinerance_ids).toEqual(["PDC2","PDC5"]);
    expect((await getExternalStation(station.station_key))?.pdcs.map(p => p.id_pdc_itinerance)).toEqual(["PDC2","PDC5"]);
    const primary = await mocks.primary();
    mocks.primary.mockResolvedValue({ ...primary, loadedAt: 2, stationsByKey: new Map() });
    expect(await getExternalDataset()).toBe(a);
    await vi.waitFor(async () => expect((await getExternalDataset())?.stations[0].pdc_count).toBe(3));
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });

  it("omits EF-only stations and returns the same mixed-station PDCs in the map and detail", async () => {
    mocks.fetch.mockResolvedValueOnce(new Response([
      header + ",prise_type_ef,prise_type_2",
      row("EF1").replace("STATION", "ONLY") + ",true,false",
      row("EF2") + ",true,false",
      row("MIXED") + ",true,true",
    ].join("\n")));
    const { getExternalDataset, getExternalStation } = await import("./external-irve");
    const result = await getExternalDataset();
    expect(result?.stations).toMatchObject([{ pdc_count: 1, pdc_itinerance_ids: ["MIXED"] }]);
    expect(await getExternalStation("external:incomplete:ONLY")).toBeNull();
    const detail = await getExternalStation("external:incomplete:STATION");
    expect(detail?.pdcs.map(pdc => pdc.id_pdc_itinerance)).toEqual(["MIXED"]);
  });

  it("does not publish a partial snapshot or hammer the source after failure", async () => {
    mocks.fetch.mockResolvedValueOnce(new Response("unavailable", {status: 503}));
    const { getExternalDataset } = await import("./external-irve");
    await expect(getExternalDataset()).rejects.toThrow("PAN HTTP 503");
    await expect(getExternalDataset()).rejects.toThrow("PAN HTTP 503");
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });
});

describe("external IRVE HTTP response", () => {
  it("streams whitespace while loading, then returns the same JSON from cache", async () => {
    const { GET } = await import("@/app/api/irve/external/route");
    const pending = Promise.withResolvers<Response>();
    mocks.fetch.mockReturnValueOnce(pending.promise);
    const cold = await GET();
    const reader = cold.clone().body!.getReader();
    expect(new TextDecoder().decode((await reader.read()).value)).toBe(" ");
    void reader.cancel();
    pending.resolve(csv(row("PDC2")));
    const payload = await cold.json();
    expect(payload).toMatchObject({ total: 1, stations: [{ pdc_itinerance_ids: ["PDC2"] }] });
    const cached = await GET();
    expect(await cached.json()).toEqual(payload);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    for (const response of [cold, cached]) {
      expect(response.headers.has("content-encoding")).toBe(false);
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
  });

  it("keeps a failed cold import readable as JSON and throttles retries", async () => {
    const { GET } = await import("@/app/api/irve/external/route");
    const pending = Promise.withResolvers<Response>();
    mocks.fetch.mockReturnValueOnce(pending.promise);
    const cold = await GET();
    pending.resolve(new Response("unavailable", { status: 503 }));
    expect(await cold.json()).toEqual({ error: "PAN HTTP 503" });
    expect((await GET()).status).toBe(503);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });
});
