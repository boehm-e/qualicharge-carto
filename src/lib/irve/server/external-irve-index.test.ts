import { describe, expect, it, vi } from "vitest";
import { ExternalIndexBuilder, isUsableExternalLocation } from "./external-irve-index";
import { DEFAULT_MAP_FILTERS, getPowerFilterOptions, matchesStationFilters, POWER_FILTER_OPTIONS } from "../mapFilters";
import type { QualichargeTariff } from "@/types/irve";
vi.mock("server-only", () => ({}));

const row = (overrides: Record<string, unknown> = {}) => ({
  id_station_itinerance: "STATION1", id_pdc_itinerance: "PDC1", nom_station: "Externe",
  nom_operateur: "Opérateur", adresse_station: "Rue de test", condition_acces: "Accès libre",
  horaires: "24/7", puissance_nominale: "7,4", coordonneesXY: "[2.3, 48.8]", prise_type_2: "true",
  ...overrides,
});

describe("external IRVE index", () => {
  it("associates only structured tariffs by PDC ID, including tariffs on a later PDC", () => {
    const tariff: QualichargeTariff = {
      id: "OCPI-TARIFF", raw: "{}", id_pdc_itinerance: ["PDC2"],
      parsed: { currency: "EUR", tax_included: "YES", elements: [{ price_components: [{ type: "ENERGY", price: 0.42 }] }] },
    };
    const builder = new ExternalIndexBuilder(new Set(), new Map([["PDC2", tariff]]));
    builder.add(row({ tarification: "0.01 €/kWh" }), "incomplete", 0);
    builder.add(row({ id_pdc_itinerance: "PDC2", tarification: "Gratuit" }), "incomplete", 1);
    const station = builder.finish().stations[0];
    expect(station).toMatchObject({ has_tarification: true, summary: { pricing_value: 0.42, pricing_dimension: "ENERGY", pricing_tariff_id: "OCPI-TARIFF", applicable_tariff_count: 1 } });
    const noMatch = new ExternalIndexBuilder();
    noMatch.add(row({ tarification: "0.01 €/kWh" }), "incomplete", 0);
    expect(noMatch.finish().stations[0]).toMatchObject({ has_tarification: false, summary: { pricing_value: null, applicable_tariff_count: 0 } });
  });

  it("includes low-power static-only stations and aggregates PDCs without pretending to have live status", () => {
    const index = new ExternalIndexBuilder();
    index.add(row(), "incomplete", 0);
    index.add(row({ id_pdc_itinerance: "PDC2", puissance_nominale: "22", prise_type_combo_ccs: "true" }), "incomplete", 1);
    const { stations, counts } = index.finish();
    expect(stations).toHaveLength(1);
    expect(stations[0]).toMatchObject({ station_key: "external:incomplete:STATION1", data_quality: "incomplete", pdc_count: 2, summary: { max_power: 22, total_power: 29.4, has_prise_type_combo_ccs: true }, dynamic_summary: { pdcs_with_dynamic_count: 0, latest_status_timestamp: null } });
    expect(counts.incomplete.displayedPdcs).toBe(2);
  });

  it("gives QualiCharge priority over external data, and deduplicates external PDCs", () => {
    const index = new ExternalIndexBuilder(new Set(["PDC1"]));
    index.add(row(), "incomplete", 0);
    index.add(row({ id_pdc_itinerance: "PDC2" }), "incomplete", 1);
    index.add(row({ id_pdc_itinerance: "pdc2" }), "incomplete", 0);
    expect(index.finish().stations).toHaveLength(1);
    expect(index.counts.incomplete.duplicates).toBe(2);
  });

  it("keeps anonymous rows separate and flags missing fields", () => {
    const index = new ExternalIndexBuilder();
    index.add(row({ id_station_itinerance: null, id_pdc_itinerance: null, nom_station: null }), "incomplete", 0);
    index.add(row({ id_station_itinerance: "Non concerné", id_pdc_itinerance: "Non concerné" }), "incomplete", 1);
    const { stations } = index.finish();
    expect(stations).toHaveLength(2);
    expect(stations[0].missing_fields).toContain("nom_station");
    expect(stations[0].nom_station).toBe("Station sans nom");
  });

  it("drops PDCs located outside the French territory and counts them apart from invalid coordinates", () => {
    const builder = new ExternalIndexBuilder();
    builder.add(row({ coordonneesXY: "[-0.12,51.5]" }), "incomplete", 0); // London
    builder.add(row(), "incomplete", 1);
    builder.add(row({ id_pdc_itinerance: "PDC2", puissance_nominale: 350, coordonneesXY: "[12.5,41.9]" }), "incomplete", 2); // Rome
    builder.add(row({ id_station_itinerance: "TAHITI", id_pdc_itinerance: "PDC3", coordonneesXY: "[-149.5,-17.65]" }), "incomplete", 3);
    const { stations, index, counts } = builder.finish();

    expect(stations.map((station) => station.station_key)).toEqual(["external:incomplete:STATION1", "external:incomplete:TAHITI"]);
    expect(stations[0]).toMatchObject({ pdc_count: 1, summary: { max_power: 7.4 } });
    // PDC1 was first seen abroad: that row must not hide the valid one as a duplicate.
    expect(index.get("external:incomplete:STATION1")?.rows).toEqual([1]);
    expect(counts.incomplete).toMatchObject({ rows: 4, displayedPdcs: 2, outsideTerritory: 2, invalidCoordinates: 0, duplicates: 0 });
  });

  it.each(["[2, null]", "[2, 91]", "[181, 40]", "[2, false]", "invalid"])("does not place malformed coordinates %s on the map", (coords) => {
    expect(isUsableExternalLocation(coords)).toBe(false);
    const index = new ExternalIndexBuilder();
    index.add(row({ coordonneesXY: coords }), "incomplete", 0);
    expect(index.finish().stations).toHaveLength(0);
    expect(index.counts.incomplete.invalidCoordinates).toBe(1);
  });

  it("keeps external stations subject to the same power filters", () => {
    const index = new ExternalIndexBuilder();
    index.add(row(), "incomplete", 0);
    const station = index.finish().stations[0];
    expect(matchesStationFilters(station, DEFAULT_MAP_FILTERS)).toBe(true);
    expect(matchesStationFilters(station, { power: ["slow"] })).toBe(true);
    expect(matchesStationFilters(station, { power: ["veryFast"] })).toBe(false);
  });

  it("only offers the unknown power filter when at least one station lacks a power value", () => {
    const index = new ExternalIndexBuilder();
    index.add(row(), "incomplete", 0);
    index.add(row({ id_station_itinerance: "STATION2", id_pdc_itinerance: "PDC2", puissance_nominale: "" }), "incomplete", 1);
    const { stations } = index.finish();
    const knownOptions = POWER_FILTER_OPTIONS.filter(option => option.id !== "unknown");
    expect(getPowerFilterOptions([])).toEqual(knownOptions);
    expect(getPowerFilterOptions([stations[0]])).toEqual(knownOptions);
    expect(getPowerFilterOptions(stations)).toEqual(POWER_FILTER_OPTIONS);
  });

  it.each([
    ["", "unknown"], ["0", "unknown"], ["7,4", "slow"], ["49,9", "slow"],
    ["50", "veryFast"], ["150", "ultraLevel1"], ["350", "ultraLevel2"],
  ])("matches exactly one power band for %s kW, including missing power", (power, expected) => {
    const index = new ExternalIndexBuilder();
    index.add(row({ puissance_nominale: power }), "incomplete", 0);
    const station = index.finish().stations[0];
    const ids = POWER_FILTER_OPTIONS.map(({ id }) => id);
    expect(ids.filter(id => matchesStationFilters(station, { power: [id] }))).toEqual([expected]);
    expect(matchesStationFilters(station, { power: ids })).toBe(true);
  });

  it("keeps unknown connectors and EF with another socket, including other types", () => {
    const builder = new ExternalIndexBuilder();
    const base = { prise_type_2: "false", prise_type_ef: "oui" };
    builder.add(row(base), "incomplete", 0);
    builder.add(row({ ...base, id_pdc_itinerance: "PDC2", prise_type_autre: "1" }), "incomplete", 1);
    builder.add(row({ prise_type_2: "", id_pdc_itinerance: "PDC3" }), "incomplete", 2);
    const { stations, counts, index } = builder.finish();
    expect(counts.incomplete).toMatchObject({ efOnly: 1, displayedPdcs: 2 });
    expect(stations[0].pdc_itinerance_ids).toEqual(["PDC2", "PDC3"]);
    expect(index.get(stations[0].station_key)?.rows).toEqual([1, 2]);
  });
});
