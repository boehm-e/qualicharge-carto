import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadOpenDataTariffs } from "./load-opendata";
import { loadApplicableTariffsSafely } from "./index";

beforeEach(() => {
  vi.stubEnv("OPENDATA_BASE_URL", "https://opendata.example");
  vi.stubEnv("OPENDATA_USERNAME", "test-user");
  vi.stubEnv("OPENDATA_PASSWORD", "test-password");
  vi.stubEnv("TARIFF_SOURCE_MODE", "opendata");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("production tariffs", () => {
  it("authenticates and reads OCPI identity, validity and PDC links from CSV", async () => {
    const raw = { country_code: "FR", party_id: "PD1", id: "tariff-1", last_updated: "2026-10-01T00:00:00Z" };
    const escape = (value: string) => `"${value.replaceAll('"', '""')}"`;
    const csv = "raw,start,end,id_pdc_itinerance\n" + [
      JSON.stringify(raw), "2026-10-01T00:00:00Z", "", JSON.stringify(["FR*PD1*E1", "FR*PD1*E2"]),
    ].map(escape).join(",");
    const fetchMock = vi.fn(async () => new Response(csv));
    vi.stubGlobal("fetch", fetchMock);

    const tariffs = await loadOpenDataTariffs();
    expect(tariffs).toHaveLength(1);
    expect(tariffs[0]).toMatchObject({
      original_id: "FRPD1tariff-1", parsed: raw,
      start: "2026-10-01T00:00:00.000Z", end: null,
      id_pdc_itinerance: ["FR*PD1*E1", "FR*PD1*E2"],
    });
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith("https://opendata.example/d/tariffs.csv", {
      cache: "no-store",
      headers: { Accept: "text/csv", Authorization: `Basic ${Buffer.from("test-user:test-password").toString("base64")}` },
    });
  });

  it("propagates production failures so the dataset cache is not replaced without tariffs", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 503 })));
    await expect(loadApplicableTariffsSafely(new Date())).rejects.toThrow("HTTP 503");
  });
});
