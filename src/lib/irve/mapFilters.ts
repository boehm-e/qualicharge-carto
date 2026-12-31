import type { IRVEMapStation } from "@/types/irve-runtime";

export type PowerFilterId = "ultraLevel2" | "ultraLevel1" | "veryFast" | "slow" | "unknown";

export interface MapFiltersState {
  power: PowerFilterId[];
}

export const DEFAULT_MAP_FILTERS: MapFiltersState = { power: [] };

export const POWER_FILTER_OPTIONS: Array<{
  id: PowerFilterId;
  label: string;
  description?: string;
  level: number;
}> = [
  { id: "ultraLevel2", level: 4, label: "Ultra-rapide niveau 2", description: "350 kW et plus" },
  { id: "ultraLevel1", level: 3, label: "Ultra-rapide niveau 1", description: "De 150 à moins de 350 kW" },
  { id: "veryFast", level: 2, label: "Rapide DC", description: "De 50 à moins de 150 kW" },
  { id: "slow", level: 1, label: "Recharge lente", description: "Moins de 50 kW" },
  { id: "unknown", level: 0, label: "Puissance non renseignée" },
];

export function hasKnownPower(power: number) {
  return Number.isFinite(power) && power > 0;
}

export function getPowerFilterOptions(stations: IRVEMapStation[]) {
  return stations.some(station => !hasKnownPower(station.summary.max_power))
    ? POWER_FILTER_OPTIONS
    : POWER_FILTER_OPTIONS.filter(option => option.id !== "unknown");
}

function powerBand(power: number): PowerFilterId {
  if (!hasKnownPower(power)) return "unknown";
  if (power >= 350) return "ultraLevel2";
  if (power >= 150) return "ultraLevel1";
  if (power >= 50) return "veryFast";
  return "slow";
}

export function matchesStationFilters(station: IRVEMapStation, filters: MapFiltersState) {
  return filters.power.length === 0 || filters.power.includes(powerBand(station.summary.max_power));
}
