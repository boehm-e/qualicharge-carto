import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getConnectorTags } from "@/lib/irve/formatters";
import { getConnectorStatusItems } from "@/components/map/tabs/shared";
import type { DynamicSourceRow, StaticSourceRow } from "./sources/types";
import type { QualichargeTariff } from "@/types/irve";

const fixtures = vi.hoisted(() => ({
  staticRows: [] as StaticSourceRow[], dynamicRows: [] as DynamicSourceRow[],
  tariffs: new Map<string, QualichargeTariff>(),
}));
vi.mock("server-only", () => ({}));
vi.mock("./sources", () => ({ getIRVESourceLoader: () => ({
  async *streamStaticRows() { yield* fixtures.staticRows; },
  async *streamDynamicRows() { yield* fixtures.dynamicRows; },
}) }));
vi.mock("./tariffs", () => ({
  loadApplicableTariffsSafely: async () => fixtures.tariffs,
  toPublicTariff: (tariff: QualichargeTariff | undefined) => tariff,
}));
import { loadIRVEDataset } from "./dataset";

const NOW = new Date("2026-11-04T12:00:00Z");
const staticRow = (id: string, power = 250): StaticSourceRow => ({
  id_station_itinerance: "FRTSLP1759", id_pdc_itinerance: id, nom_station: "Orange, France",
  nbre_pdc: 32, puissance_nominale: power, coordonneesXY: "[4.851759,44.112164]",
  prise_type_combo_ccs: true,
});
const status = (id: string, at = "2026-11-04T11:00:00Z"): DynamicSourceRow => ({
  id_pdc_itinerance: id, horodatage: at, etat_pdc: "en_service", occupation_pdc: "libre",
});
const tariff = (id: string, price: number): QualichargeTariff => ({
  id, raw: "{}", id_pdc_itinerance: [id],
  parsed: { currency: "EUR", tax_included: "YES", elements: [{ price_components: [{ type: "ENERGY", price }] }] },
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  fixtures.staticRows = [];
  fixtures.dynamicRows = [];
  fixtures.tariffs.clear();
});
afterEach(() => vi.useRealTimers());

describe("active station PDC consolidation", () => {
  it("drops PDCs located outside the French territory before grouping stations", async () => {
    const elsewhere = (id: string, coordonneesXY: string) => ({ ...staticRow(id), id_station_itinerance: id, coordonneesXY });
    fixtures.staticRows = [
      staticRow("FRENCH", 22),
      { ...staticRow("LONDON", 350), coordonneesXY: "[-0.12,51.5]" }, // same station as FRENCH
      elsewhere("TAHITI", "[-149.5,-17.65]"),
      elsewhere("ROME", "[12.5,41.9]"),
      elsewhere("BROKEN", "not coordinates"),
    ];
    fixtures.dynamicRows = fixtures.staticRows.map((row) => status(String(row.id_pdc_itinerance)));

    const { stations, stationsByKey } = await loadIRVEDataset();

    expect([...stationsByKey.keys()].sort()).toEqual(["FRTSLP1759", "TAHITI"]);
    expect(stations).toHaveLength(2);
    expect(stationsByKey.get("FRTSLP1759")?.pdcs.map((pdc) => pdc.id_pdc_itinerance)).toEqual(["FRENCH"]);
    expect(stations.find((station) => station.station_key === "FRTSLP1759")).toMatchObject({ pdc_count: 1, summary: { max_power: 22 } });
  });
  it("excludes EF-only PDCs from stations, prices and availability, retaining mixed PDCs", async () => {
    const ef = { ...staticRow("EF", 3), prise_type_combo_ccs: false, prise_type_ef: true };
    fixtures.staticRows = [
      { ...ef, id_station_itinerance: "ONLY", id_pdc_itinerance: "SINGLE" },
      ef,
      { ...staticRow("MIXED", 50), prise_type_ef: true },
    ];
    fixtures.dynamicRows = ["SINGLE", "EF", "MIXED"].map((id) => status(id));
    fixtures.tariffs.set("EF", tariff("EF", 0.01));
    const { stations, stationsByKey } = await loadIRVEDataset();
    expect(stationsByKey.has("ONLY")).toBe(false);
    expect(stations).toHaveLength(1);
    expect(stations[0]).toMatchObject({
      pdc_count: 1, pdc_itinerance_ids: ["MIXED"], has_tarification: false,
      summary: { total_power: 50 }, dynamic_summary: { available_count: 1 },
    });
    const details = stationsByKey.get("FRTSLP1759")!;
    expect(getConnectorTags(details)).toEqual(["Combo CCS"]);
    expect(getConnectorStatusItems(details).map(({ label }) => label)).toEqual(["Combo CCS"]);
  });

  it("counts Orange's 32 recent PDCs and CCS connectors instead of 41 static rows", async () => {
    fixtures.staticRows = Array.from({ length: 41 }, (_, i) => ({ ...staticRow(`PDC${i}`), prise_type_2: i < 8 || i >= 32 }));
    fixtures.dynamicRows = Array.from({ length: 40 }, (_, i) => status(`PDC${i}`, i < 32 ? "2026-11-04T11:00:00Z" : "2026-03-04T11:00:00Z"));
    const { stations, stationsByKey } = await loadIRVEDataset();
    expect(stations).toHaveLength(1);
    expect(stations[0]).toMatchObject({ pdc_count: 32, summary: { max_power: 250, total_power: 8000 }, dynamic_summary: { pdcs_with_dynamic_count: 32 } });
    expect(stations[0].pdc_itinerance_ids).toHaveLength(32);
    const detail = stationsByKey.get("FRTSLP1759")!;
    expect(detail.pdcs).toHaveLength(32);
    const connectors = getConnectorStatusItems(detail);
    expect(connectors.find((c) => c.label === "Combo CCS")?.totalCount).toBe(32);
    expect(connectors.find((c) => c.label === "Type 2")?.totalCount).toBe(8);
  });

  it("does not choose an inactive PDC's power, connector types or cheaper tariff", async () => {
    fixtures.staticRows = [
      { ...staticRow("OLD", 350), prise_type_chademo: true },
      staticRow("ACTIVE", 150),
    ];
    fixtures.dynamicRows = [status("OLD", "2026-03-04T11:00:00Z"), status("ACTIVE")];
    fixtures.tariffs.set("OLD", tariff("OLD", 0.01));
    fixtures.tariffs.set("ACTIVE", tariff("ACTIVE", 0.45));
    const { stations } = await loadIRVEDataset();
    expect(stations[0]).toMatchObject({ pdc_count: 1, summary: {
      max_power: 150, total_power: 150, has_prise_type_chademo: false,
      applicable_tariff_count: 1, pricing_value: 0.45, pricing_tariff_id: "ACTIVE",
    } });
  });

  it("keeps recent PDCs of all powers without equating occupied/out-of-service with inactive", async () => {
    fixtures.staticRows = [staticRow("BOUNDARY"), staticRow("RECENT"), staticRow("LOW", 22)];
    fixtures.dynamicRows = [
      status("BOUNDARY", "2026-10-05T12:00:00Z"),
      { ...status("RECENT", "2026-10-05T12:00:01Z"), etat_pdc: "hors_service", occupation_pdc: "occupe" },
      status("LOW"),
    ];
    const { stations, stationsByKey } = await loadIRVEDataset();
    expect(stations[0].pdc_itinerance_ids).toEqual(["RECENT", "LOW"]);
    expect(stationsByKey.get("FRTSLP1759")?.pdcs[0].dynamic?.etat_pdc).toBe("hors_service");
  });

  it("still omits stations with no recent status", async () => {
    fixtures.staticRows = [staticRow("OLD"), staticRow("MISSING")];
    fixtures.dynamicRows = [status("OLD", "2026-03-04T11:00:00Z")];
    const { stations, stationsByKey } = await loadIRVEDataset();
    expect(stations).toEqual([]);
    expect(stationsByKey.size).toBe(0);
  });
});
