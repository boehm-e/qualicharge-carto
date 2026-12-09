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
      filters: {
        qualities: ["qualicharge"],
        access: "restricted", power: ["ultraLevel2", "veryFast"], connectors: ["ccs", "chademo"],
        itineranceQuery: "FR*TEST + 1", selectedOperators: ["Énergie & Co", "A,B / C"],
      },
    };
    const hash = formatMapStateHash(state, "#lat=46&lng=2&z=12&other=keep");
    expect(parseMapStateHash(hash)).toEqual(state);
    expect(parseMapViewportHash(hash)).toEqual({ center: [46, 2], zoom: 12 });
    expect(new URLSearchParams(hash.slice(1)).get("other")).toBe("keep");
  });

  it("preserves the selected station and filters when the viewport moves", () => {
    const hash = "#latitude=46&longitude=2&zoom=12&station=FR1&tab=details&mode=plugCount&operator=A%26B";
    const moved = formatMapViewportHash({ center: [47, 3], zoom: 14 }, hash);
    expect(parseMapStateHash(moved)).toEqual(parseMapStateHash(hash));
    expect(parseMapViewportHash(moved)).toEqual({ center: [47, 3], zoom: 14 });
    expect(moved).not.toContain("latitude=");
  });

  it("ignores invalid enums and duplicate filters without losing valid selections", () => {
    const state = parseMapStateHash("#station=FR1&tab=nope&mode=bad&priced=bad&access=bad&power=bad&power=veryFast&power=veryFast&connector=ccs&connector=bad&operator=A&operator=A");
    expect(state).toEqual({
      stationKey: "FR1", stationTab: "essentiel", mode: "markers", onlyStationsWithPrice: true,
      filters: { ...DEFAULT_MAP_FILTERS, power: ["veryFast"], connectors: ["ccs"], selectedOperators: ["A"] },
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

  it("shares selected quality layers, including disabling every layer", () => {
    const state = parseMapStateHash("#qualite=externe&qualite=incomplete");
    expect(state.filters.qualities).toEqual(["incomplete"]);
    expect(parseMapStateHash(formatMapStateHash(state))).toEqual(state);
    expect(parseMapStateHash("#qualite=aucune").filters.qualities).toEqual([]);
    expect(parseMapStateHash(formatMapStateHash(parseMapStateHash("#qualite=aucune"))).filters.qualities).toEqual([]);
    expect(parseMapStateHash("#qualite=invalid").filters.qualities).toEqual(["qualicharge", "incomplete"]);
  });
});
