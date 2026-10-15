"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { formatMapStateHash, parseMapStateHash, type MapUrlState } from "@/lib/irve/mapStateHash";
import { MAP_HASH_CHANGE_EVENT, replaceMapHash } from "@/lib/irve/mapViewportHash";
import type { MapFiltersState } from "@/lib/irve/mapFilters";

function subscribe(onChange: () => void) {
  const events = ["hashchange", "popstate", MAP_HASH_CHANGE_EVENT];
  for (const event of events) window.addEventListener(event, onChange);
  return () => {
    for (const event of events) window.removeEventListener(event, onChange);
  };
}

// Viewport-only changes must not rebuild the filters or the station cluster index.
const getSnapshot = () => formatMapStateHash(parseMapStateHash(window.location.hash));
const getServerSnapshot = () => "";

export function useMapUrlState() {
  const hash = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const state = useMemo(() => parseMapStateHash(hash), [hash]);
  const filtersKey = JSON.stringify(state.filters);
  const filters = useMemo<MapFiltersState>(() => JSON.parse(filtersKey), [filtersKey]);
  const updateState = useCallback((update: Partial<MapUrlState> | ((current: MapUrlState) => Partial<MapUrlState>)) => {
    const current = parseMapStateHash(window.location.hash);
    const changes = typeof update === "function" ? update(current) : update;
    replaceMapHash(formatMapStateHash({ ...current, ...changes }, window.location.hash));
  }, []);
  const setFilters = useCallback((update: (current: MapFiltersState) => MapFiltersState) => {
    updateState((current) => ({ filters: update(current.filters) }));
  }, [updateState]);

  return { state: { ...state, filters }, updateState, setFilters };
}
