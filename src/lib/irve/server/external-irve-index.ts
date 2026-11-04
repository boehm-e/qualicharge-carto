import type { QualichargeEVSEPdc } from "@/types/irve";
import type { IRVEMapStation } from "@/types/irve-runtime";
import type { ExternalDataQuality } from "@/lib/irve/dataQuality";
import { consolidateStation, createMapStation, getDynamicSummary } from "./stations/consolidate";
import { toStaticRow } from "./stations/static-row";
import type { StaticSourceRow } from "./sources/types";
import type { ApplicableTariffsByPdc } from "./tariffs/types";
import { toPublicTariff } from "./tariffs";
import { getStationMarkerPricing } from "@/lib/irve/tariffs";

export type ExternalSourceRow = StaticSourceRow & Record<string, unknown>;
const MISSING_CHECKS = ["id_station_itinerance", "id_pdc_itinerance", "nom_station", "adresse_station", "nom_operateur", "puissance_nominale", "condition_acces", "horaires"] as const;
export const EXTERNAL_MAP_COLUMNS = [
  ...MISSING_CHECKS, "nom_amenageur", "coordonneesXY", "accessibilite_pmr", "gratuit",
  "paiement_acte", "paiement_cb", "reservation", "station_deux_roues",
  "prise_type_ef", "prise_type_2", "prise_type_combo_ccs", "prise_type_chademo", "prise_type_autre",
];
const validId = (value: unknown) => typeof value === "string" && value.trim() && value.trim().toLowerCase() !== "non concerné" ? value.trim() : "";

export function normalizeExternalRow(row: ExternalSourceRow, tariffs?: ApplicableTariffsByPdc): QualichargeEVSEPdc {
  const pdc = toStaticRow({
    ...row,
    tarification: null,
    puissance_nominale: typeof row.puissance_nominale === "string" ? row.puissance_nominale.replace(",", ".") : row.puissance_nominale,
  });
  return { ...pdc, applicable_tariff: toPublicTariff(tariffs?.get(pdc.id_pdc_itinerance)) };
}

export function isUsableExternalLocation(value: string) {
  try {
    const coords: unknown = JSON.parse(value);
    if (!Array.isArray(coords) || coords.length !== 2 || coords.some((v) => v === null || v === "" || typeof v === "boolean")) return false;
    const [lng, lat] = coords.map(Number);
    return Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lng) <= 180 && Math.abs(lat) <= 90;
  } catch { return false; }
}

export class ExternalIndexBuilder {
  private seen: Set<string>;
  private stations = new Map<string, IRVEMapStation>();
  private index = new Map<string, { quality: ExternalDataQuality; rows: number[] }>();
  private pricingPdcs = new Map<string, QualichargeEVSEPdc[]>();
  readonly counts = {
    externe: { rows: 0, displayedPdcs: 0, duplicates: 0, invalidCoordinates: 0 },
    incomplete: { rows: 0, displayedPdcs: 0, duplicates: 0, invalidCoordinates: 0 },
  };
  private now = new Date();

  constructor(primaryPdcIds: Set<string> = new Set(), private tariffs: ApplicableTariffsByPdc = new Map()) { this.seen = new Set(primaryPdcIds); }

  add(row: ExternalSourceRow, quality: ExternalDataQuality, rowIndex: number) {
    const stats = this.counts[quality];
    stats.rows++;
    const pdcId = validId(row.id_pdc_itinerance);
    if (pdcId && this.seen.has(pdcId.toUpperCase())) { stats.duplicates++; return; }
    const pdc = normalizeExternalRow(row, this.tariffs);
    if (!isUsableExternalLocation(pdc.coordonneesXY)) { stats.invalidCoordinates++; return; }
    if (pdcId) this.seen.add(pdcId.toUpperCase());
    const identity = validId(row.id_station_itinerance) || pdcId || `row-${rowIndex}`;
    const key = `external:${quality}:${identity}`;
    const missing = MISSING_CHECKS.filter((field) => row[field] == null || String(row[field]).trim() === "");
    let station = this.stations.get(key);
    if (!station) {
      const detail = consolidateStation([pdc], this.now)!;
      station = createMapStation(key, detail, getDynamicSummary([], this.now), -(this.stations.size + 1))!;
      station.data_quality = quality;
      station.missing_fields = [...missing];
      station.nom_station ||= "Station sans nom";
      this.stations.set(key, station);
      this.index.set(key, { quality, rows: [] });
    } else {
      station.pdc_count++;
      if (pdc.id_pdc_itinerance) station.pdc_itinerance_ids.push(pdc.id_pdc_itinerance);
      station.summary.max_power = Math.max(station.summary.max_power, pdc.puissance_nominale);
      station.summary.total_power += pdc.puissance_nominale;
      station.summary.has_prise_type_ef ||= pdc.prise_type_ef;
      station.summary.has_prise_type_2 ||= pdc.prise_type_2;
      station.summary.has_prise_type_combo_ccs ||= pdc.prise_type_combo_ccs;
      station.summary.has_prise_type_chademo ||= pdc.prise_type_chademo;
      station.summary.has_prise_type_autre ||= pdc.prise_type_autre;
      station.missing_fields = [...new Set([...station.missing_fields ?? [], ...missing])];
    }
    this.index.get(key)!.rows.push(rowIndex);
    if (pdc.applicable_tariff) {
      const pricing = this.pricingPdcs.get(key) ?? [];
      pricing.push(pdc);
      this.pricingPdcs.set(key, pricing);
    }
    stats.displayedPdcs++;
  }

  finish() {
    for (const [key, pdcs] of this.pricingPdcs) {
      const station = this.stations.get(key)!;
      const pricing = getStationMarkerPricing(pdcs, this.now);
      station.has_tarification = true;
      Object.assign(station.summary, {
        applicable_tariff_count: pdcs.length, price_per_kwh: pricing.pricePerKwh,
        pricing_value: pricing.value, pricing_dimension: pricing.dimension, pricing_unit: pricing.unit,
        pricing_status: pricing.status, pricing_headline: pricing.headline, pricing_tariff_id: pricing.tariffId,
      });
    }
    return { stations: [...this.stations.values()], index: this.index, counts: this.counts };
  }
}
