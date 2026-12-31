import { describe, expect, it } from "vitest";
import { DEFAULT_MAP_FILTERS } from "./mapFilters";
import { formatMapStateHash, parseMapStateHash, type MapUrlState } from "./mapStateHash";
import { formatMapViewportHash, parseMapViewportHash } from "./mapViewportHash";

describe("shared map state", () => {
  it("keeps old viewport-only links compatible with default controls", () => {
    expect(parseMapStateHash("#lat=46&lng=2&z=12")).toEqual({
      stationKey: null, stationTab: "essentiel", mode: "markers",
      onlyStationsWithPrice: true, filters: DEFAULT_MAP_FILTERS,
    });
  });

  it("round-trips a station, tab, mode and every filter, including special characters", () => {
    const state: MapUrlState = {
      stationKey: "FR*TEST/P1", stationTab: "tarification", mode: "pricing",
      onlyStationsWithPrice: false,
      filters: { power: ["ultraLevel2", "veryFast", "unknown"] },
    };
    const hash = formatMapStateHash(state, "#lat=46&lng=2&z=12&other=keep");
    expect(parseMapStateHash(hash)).toEqual(state);
    expect(parseMapViewportHash(hash)).toEqual({ center: [46, 2], zoom: 12 });
    expect(new URLSearchParams(hash.slice(1)).get("other")).toBe("keep");
  });

  it("preserves the selected station and filters when the viewport moves", () => {
    const hash = "#latitude=46&longitude=2&zoom=12&station=FR1&tab=details&mode=plugCount&power=slow";
    const moved = formatMapViewportHash({ center: [47, 3], zoom: 14 }, hash);
    expect(parseMapStateHash(moved)).toEqual(parseMapStateHash(hash));
    expect(parseMapViewportHash(moved)).toEqual({ center: [47, 3], zoom: 14 });
    expect(moved).not.toContain("latitude=");
  });

  it("ignores invalid enums and duplicate filters without losing valid selections", () => {
    const state = parseMapStateHash("#station=FR1&tab=nope&mode=bad&priced=bad&access=bad&power=bad&power=veryFast&power=veryFast&connector=ccs&connector=bad&operator=A&operator=A");
    expect(state).toEqual({
      stationKey: "FR1", stationTab: "essentiel", mode: "markers", onlyStationsWithPrice: true,
      filters: { ...DEFAULT_MAP_FILTERS, power: ["veryFast"] },
    });
  });

  it("removes station and tab on close and removes filters on reset", () => {
    const hash = "#lat=46&lng=2&z=12&station=FR1&tab=details&mode=pricing&access=free&power=veryFast&q=FR&operator=A";
    const state = parseMapStateHash(hash);
    const closed = formatMapStateHash({ ...state, stationKey: null, filters: DEFAULT_MAP_FILTERS }, hash);
    expect(closed).toBe("#lat=46&lng=2&z=12&mode=tarification");
    expect(formatMapStateHash(parseMapStateHash(""))).toBe("#mode=disponibilite");
  });

  it.each(["markers", "pricing"])("restores the %s picker value", (mode) => {
    expect(parseMapStateHash(`#mode=${mode}`).mode).toBe(mode);
  });

  it.each([
    ["disponibilite", "markers"],
    ["tarification", "pricing"],
  ] as const)("uses the French URL value %s", (label, mode) => {
    expect(parseMapStateHash(`#mode=${label}`).mode).toBe(mode);
    const hash = formatMapStateHash({ ...parseMapStateHash(""), mode });
    expect(new URLSearchParams(hash.slice(1)).get("mode")).toBe(label);
  });

  it.each(["capacite-totale", "plugCount"])("falls back to availability for removed mode %s without losing station or filters", mode => {
    const state = parseMapStateHash(`#mode=${mode}&station=FR1&tab=details&power=slow`);
    expect(state.mode).toBe("markers");
    expect(state.stationKey).toBe("FR1");
    expect(state.stationTab).toBe("details");
    expect(state.filters.power).toEqual(["slow"]);
    expect(formatMapStateHash(state)).toContain("mode=disponibilite");
  });

  it("ignores retired filters and cleans legacy links without losing station or power", () => {
    const hash = "#station=external:externe:FR1&tab=connecteurs&qualite=aucune&q=unknown&connector=ef&operator=Test&access=free&power=slow";
    const state = parseMapStateHash(hash);
    expect(state.filters).toEqual({ power: ["slow"] });
    expect(formatMapStateHash(state, hash)).toBe(
      "#station=external%3Aincomplete%3AFR1&tab=connecteurs&mode=disponibilite&power=slow"
    );
  });
});
