import { afterEach, describe, expect, it, vi } from "vitest";
import { combineTariffs, loadCombinedTariffs } from "./load-combined";
import { loadLocalTariffFiles } from "./load-local-files";
import { loadOpenDataTariffs } from "./load-opendata";
import { loadApplicableTariffsSafely } from "./index";
import { selectApplicableTariffs } from "./applicable";
import type { IndexedTariff } from "./types";

vi.mock("./load-local-files", () => ({ loadLocalTariffFiles: vi.fn() }));
vi.mock("./load-opendata", () => ({ loadOpenDataTariffs: vi.fn() }));
afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });

function tariff(id: string, pdcs: string[], updated = "2026-10-01T00:00:00Z"): IndexedTariff {
  const parsed = { country_code: "FR", party_id: "MBI", id: "tariff-1", last_updated: updated };
  return {
    id, parsed, raw: JSON.stringify(parsed), original_id: "FRMBItariff-1",
    original_last_updated: updated, start: "2025-01-01T00:00:00Z", end: null,
    id_pdc_itinerance: pdcs,
  };
}

describe("combined tariffs", () => {
  it("loads both sources and preserves distinct coverage", async () => {
    const local = tariff("local", ["PDC1"]);
    const production = tariff("production", ["PDC2"]);
    production.parsed = { ...production.parsed, party_id: "PD1" };
    vi.mocked(loadLocalTariffFiles).mockResolvedValue([local]);
    vi.mocked(loadOpenDataTariffs).mockResolvedValue([production]);
    vi.stubEnv("TARIFF_SOURCE_MODE", "combined");
    vi.stubEnv("TARIFF_PARQUET_DIR", "data/tariffs");
    const selected = await loadApplicableTariffsSafely(new Date("2026-10-14"));
    expect([...selected.keys()].sort()).toEqual(["PDC1", "PDC2"]);
    expect(loadLocalTariffFiles).toHaveBeenCalledExactlyOnceWith("data/tariffs");
    expect(loadOpenDataTariffs).toHaveBeenCalledOnce();
  });

  it("merges identical versions with production content and all unique PDC links", () => {
    const local = tariff("provider::local", ["PDC1", "PDC2"]);
    const production = tariff("production", ["PDC2", "PDC3"], "2026-10-01T00:00:00.000Z");
    production.raw = "production content";
    const combined = combineTariffs([local], [production]);
    expect(combined).toHaveLength(1);
    expect(combined[0]).toMatchObject({ id: "production", raw: "production content", id_pdc_itinerance: ["PDC1", "PDC2", "PDC3"] });
    expect(local.id_pdc_itinerance).toEqual(["PDC1", "PDC2"]);
  });

  it("keeps different versions and selects the newest applicable one per PDC", () => {
    const local = tariff("local", ["PDC1", "PDC2"], "2026-10-02T00:00:00Z");
    const production = tariff("production", ["PDC2", "PDC3"]);
    const combined = combineTariffs([local], [production]);
    expect(combined).toHaveLength(2);
    const selected = selectApplicableTariffs(combined, new Date("2026-10-14"));
    expect(selected.get("PDC2")?.id).toBe("local");
    expect(selected.get("PDC3")?.id).toBe("production");
  });

  it("does not merge different validity periods", () => {
    const local = tariff("local", ["PDC1"]);
    const production = { ...tariff("production", ["PDC1"]), start: "2026-11-01T00:00:00Z" };
    const combined = combineTariffs([local], [production]);
    expect(combined).toHaveLength(2);
    expect(selectApplicableTariffs(combined, new Date("2026-10-14")).get("PDC1")?.id).toBe("local");
  });

  it.each(["local", "production"])("propagates a %s failure to preserve the previous cache", async (source) => {
    vi.stubEnv("TARIFF_SOURCE_MODE", "combined");
    vi.mocked(loadLocalTariffFiles).mockResolvedValue([tariff("local", ["PDC1"])]);
    vi.mocked(loadOpenDataTariffs).mockResolvedValue([tariff("production", ["PDC2"])]);
    const loader = source === "local" ? loadLocalTariffFiles : loadOpenDataTariffs;
    vi.mocked(loader).mockRejectedValue(new Error("source unavailable"));
    await expect(loadApplicableTariffsSafely(new Date())).rejects.toThrow("source unavailable");
  });

  it("accepts an empty production export", async () => {
    vi.mocked(loadLocalTariffFiles).mockResolvedValue([tariff("local", ["PDC1"])]);
    vi.mocked(loadOpenDataTariffs).mockResolvedValue([]);
    expect(await loadCombinedTariffs("data/tariffs")).toHaveLength(1);
  });
});
