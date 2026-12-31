import type { StationTabId } from "@/components/map/tabs/shared";
import { POWER_FILTER_OPTIONS, type MapFiltersState } from "./mapFilters";
import type { MapDisplayMode } from "./mapModes";

export interface MapUrlState {
  stationKey: string | null;
  stationTab: StationTabId;
  mode: MapDisplayMode;
  onlyStationsWithPrice: boolean;
  filters: MapFiltersState;
}

const TABS: StationTabId[] = ["essentiel", "connecteurs", "acces", "tarification", "details"];
const MODE_LABELS = {
  markers: "disponibilite",
  pricing: "tarification",
} as const satisfies Partial<Record<MapDisplayMode, string>>;

function parseMode(value: string | null): MapDisplayMode {
  // Accept the original internal names as aliases for existing shared links.
  return (Object.keys(MODE_LABELS) as Array<keyof typeof MODE_LABELS>)
    .find((mode) => mode === value || MODE_LABELS[mode] === value) ?? "markers";
}
// Also clear retired filter keys when updating a legacy link.
const STATE_KEYS = ["station", "tab", "mode", "priced", "access", "power", "connector", "q", "operator", "qualite"];

function enumValue<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return allowed.find((entry) => entry === value) ?? fallback;
}

function enumList<T extends string>(values: string[], allowed: readonly T[]): T[] {
  return allowed.filter((value) => values.includes(value));
}

export function parseMapStateHash(hash: string): MapUrlState {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const stationKey = params.get("station")?.trim().replace(/^external:externe:/, "external:incomplete:") || null;
  return {
    stationKey,
    stationTab: stationKey ? enumValue(params.get("tab"), TABS, "essentiel") : "essentiel",
    mode: parseMode(params.get("mode")),
    onlyStationsWithPrice: params.get("priced") !== "0",
    filters: {
      power: enumList(params.getAll("power"), POWER_FILTER_OPTIONS.map(({ id }) => id)),
    },
  };
}

// Update only our keys: moving the map and changing filters must not erase each other.
export function formatMapStateHash(state: MapUrlState, currentHash = "") {
  const params = new URLSearchParams(currentHash.replace(/^#/, ""));
  for (const key of STATE_KEYS) params.delete(key);
  if (state.stationKey) {
    params.set("station", state.stationKey);
    if (state.stationTab !== "essentiel") params.set("tab", state.stationTab);
  }
  params.set("mode", MODE_LABELS[state.mode as keyof typeof MODE_LABELS] ?? MODE_LABELS.markers);
  if (!state.onlyStationsWithPrice) params.set("priced", "0");
  for (const value of state.filters.power) params.append("power", value);
  return params.size ? `#${params}` : "";
}
