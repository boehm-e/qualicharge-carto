import { describe, expect, it } from "vitest";
import { ExternalIndexBuilder, isUsableExternalLocation } from "./external-irve-index";
import { DEFAULT_MAP_FILTERS, matchesStationFilters } from "../mapFilters";
import type { QualichargeTariff } from "@/types/irve";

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
    builder.add(row({ tarification: "0.01 €/kWh" }), "externe", 0);
    builder.add(row({ id_pdc_itinerance: "PDC2", tarification: "Gratuit" }), "externe", 1);
    const station = builder.finish().stations[0];
    expect(station).toMatchObject({ has_tarification: true, summary: { pricing_value: 0.42, pricing_dimension: "ENERGY", pricing_tariff_id: "OCPI-TARIFF", applicable_tariff_count: 1 } });
    const noMatch = new ExternalIndexBuilder();
    noMatch.add(row({ tarification: "0.01 €/kWh" }), "incomplete", 0);
    expect(noMatch.finish().stations[0]).toMatchObject({ has_tarification: false, summary: { pricing_value: null, applicable_tariff_count: 0 } });
  });

  it("includes low-power static-only stations and aggregates PDCs without pretending to have live status", () => {
    const index = new ExternalIndexBuilder();
    index.add(row(), "externe", 0);
    index.add(row({ id_pdc_itinerance: "PDC2", puissance_nominale: "22", prise_type_combo_ccs: "true" }), "externe", 1);
    const { stations, counts } = index.finish();
    expect(stations).toHaveLength(1);
    expect(stations[0]).toMatchObject({ station_key: "external:externe:STATION1", data_quality: "externe", pdc_count: 2, summary: { max_power: 22, total_power: 29.4, has_prise_type_combo_ccs: true }, dynamic_summary: { pdcs_with_dynamic_count: 0, latest_status_timestamp: null } });
    expect(counts.externe.displayedPdcs).toBe(2);
  });

  it("gives QualiCharge priority over external data, and conformant data over incomplete duplicates", () => {
    const index = new ExternalIndexBuilder(new Set(["PDC1"]));
    index.add(row(), "externe", 0);
    index.add(row({ id_pdc_itinerance: "PDC2" }), "externe", 1);
    index.add(row({ id_pdc_itinerance: "pdc2" }), "incomplete", 0);
    expect(index.finish().stations).toHaveLength(1);
    expect(index.counts.externe.duplicates).toBe(1);
    expect(index.counts.incomplete.duplicates).toBe(1);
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

  it.each(["[2, null]", "[2, 91]", "[181, 40]", "[2, false]", "invalid"])("does not place malformed coordinates %s on the map", (coords) => {
    expect(isUsableExternalLocation(coords)).toBe(false);
    const index = new ExternalIndexBuilder();
    index.add(row({ coordonneesXY: coords }), "incomplete", 0);
    expect(index.finish().stations).toHaveLength(0);
    expect(index.counts.incomplete.invalidCoordinates).toBe(1);
  });

  it("requires explicit activation, applies normal filters, and can hide all quality layers", () => {
    const index = new ExternalIndexBuilder();
    index.add(row(), "externe", 0);
    const station = index.finish().stations[0];
    expect(matchesStationFilters(station, DEFAULT_MAP_FILTERS)).toBe(false);
    expect(matchesStationFilters(station, { ...DEFAULT_MAP_FILTERS, qualities: ["externe"] })).toBe(true);
    expect(matchesStationFilters(station, { ...DEFAULT_MAP_FILTERS, qualities: ["externe"], power: ["veryFast"] })).toBe(false);
    expect(matchesStationFilters(station, { ...DEFAULT_MAP_FILTERS, qualities: [] })).toBe(false);
  });
});
