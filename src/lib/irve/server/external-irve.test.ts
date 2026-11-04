import { gunzipSync } from "node:zlib";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ stat: vi.fn(), readFile: vi.fn(), readObjects: vi.fn(), primary: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("node:fs/promises", () => ({ stat: mocks.stat, readFile: mocks.readFile }));
vi.mock("./points-cache", () => ({ getCachedIRVEPointsResponse: mocks.primary }));
vi.mock("hyparquet", () => ({
  parquetMetadataAsync: async () => ({ row_groups: [{ num_rows: 2 }], schema: ["id_pdc_itinerance", "id_station_itinerance", "coordonneesXY", "puissance_nominale", "nom_station"].map((name) => ({ name })) }),
  parquetReadObjects: mocks.readObjects,
}));

const row = (id: string) => ({ id_pdc_itinerance: id, id_station_itinerance: `STATION-${id}`, coordonneesXY: "[2,48]", puissance_nominale: "22", nom_station: id, tarification: "0.01 €/kWh" });

beforeEach(() => {
  vi.resetModules();
  delete (globalThis as { __externalIRVE?: unknown }).__externalIRVE;
  mocks.primary.mockReset().mockResolvedValue({ loadedAt: 1, applicableTariffs: new Map(), stationsByKey: new Map([["PRIMARY", { pdcs: [{ id_pdc_itinerance: "PDC1" }] }]]) });
  mocks.stat.mockReset().mockResolvedValue({ mtimeMs: 1, size: 10 });
  mocks.readFile.mockReset().mockImplementation(async (path: string) => Buffer.from(path.includes("non_integre") ? "bad" : "good"));
  mocks.readObjects.mockReset().mockImplementation(async ({ file, rowStart, rowEnd }) => {
    const rows = file.byteLength === 4 ? [row("PDC1"), row("PDC2")] : [row("PDC2"), row("PDC3")];
    return rows.slice(rowStart, rowEnd);
  });
});

describe("external snapshot cache", () => {
  it("shares the primary tariff index in map and detail responses and follows its refresh", async () => {
    const primary = await mocks.primary();
    const makeTariff = (price: number) => ({ id: "OCPI", raw: "{}", id_pdc_itinerance: ["PDC3"], parsed: { currency: "EUR", tax_included: "YES", elements: [{ price_components: [{ type: "ENERGY", price }] }] } });
    mocks.primary.mockResolvedValue({ ...primary, applicableTariffs: new Map([["PDC3", makeTariff(0.42)]]) });
    const { getExternalDataset, getExternalStation } = await import("./external-irve");
    const first = await getExternalDataset();
    expect(first.stations.find((s) => s.data_quality === "incomplete")?.summary.pricing_value).toBe(0.42);
    const station = await getExternalStation("external:incomplete:STATION-PDC3");
    expect(station?.pdcs[0].applicable_tariff?.id).toBe("OCPI");
    expect(station?.pdcs[0].tarification).toBeNull();
    expect(station?.summary.pricing_value).toBe(0.42);
    mocks.primary.mockResolvedValue({ ...primary, loadedAt: 2, applicableTariffs: new Map([["PDC3", makeTariff(0.48)]]) });
    const refreshed = await getExternalDataset();
    expect(refreshed).not.toBe(first);
    expect(refreshed.stations.find((s) => s.data_quality === "incomplete")?.summary.pricing_value).toBe(0.48);
  });

  it("deduplicates concurrent loads and caches a compressed snapshot with source priority", async () => {
    const { getExternalDataset } = await import("./external-irve");
    const [first, concurrent] = await Promise.all([getExternalDataset(), getExternalDataset()]);
    expect(first).toBe(concurrent);
    expect(await getExternalDataset()).toBe(first);
    expect(mocks.readFile).toHaveBeenCalledTimes(2);
    expect(first.stations.map((s) => [s.pdc_itinerance_ids, s.data_quality])).toEqual([[ ["PDC2"], "externe" ], [ ["PDC3"], "incomplete" ]]);
    const payload = JSON.parse(gunzipSync(first.gzip).toString());
    expect(payload.total).toBe(2);
    expect(payload.stations).toEqual(first.stations);
  });

  it("rebuilds changed files and reads details from the matching snapshot rows", async () => {
    const { getExternalDataset, getExternalStation } = await import("./external-irve");
    const first = await getExternalDataset();
    const station = await getExternalStation("external:incomplete:STATION-PDC3");
    expect(station?.pdcs.map((pdc) => pdc.id_pdc_itinerance)).toEqual(["PDC3"]);
    expect(station?.data_quality).toBe("incomplete");
    expect(await getExternalStation("external:incomplete:unknown")).toBeNull();
    mocks.stat.mockResolvedValue({ mtimeMs: 2, size: 10 });
    expect(await getExternalDataset()).not.toBe(first);
    expect(mocks.readFile).toHaveBeenCalledTimes(4);
  });

  it("reports missing files explicitly", async () => {
    mocks.stat.mockRejectedValue(Object.assign(new Error("not found"), { code: "ENOENT" }));
    const { getExternalDataset } = await import("./external-irve");
    await expect(getExternalDataset()).rejects.toThrow("IRVE_EXTERNAL_DATA_DIR");
    expect(mocks.readFile).not.toHaveBeenCalled();
  });
});
