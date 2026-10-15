"use client";

import { useCallback, useMemo } from "react";

import {
  DEFAULT_MAP_FILTERS,
  getActiveFilterCount,
  type AccessFilter,
  type MapFiltersState,
  type PowerFilterId,
} from "@/lib/irve/mapFilters";
import { useDebouncedValue } from "./useDebouncedValue";

const SEARCH_DEBOUNCE_MS = 250;

function toggleListValue<T extends string>(items: T[], value: T) {
  return items.includes(value)
    ? items.filter((item) => item !== value)
    : [...items, value];
}

export function useMapFiltersState(
  values: MapFiltersState,
  setFilters: (update: (current: MapFiltersState) => MapFiltersState) => void,
) {
  const itineranceInputValue = values.itineranceQuery;
  const debouncedItineranceQuery = useDebouncedValue(itineranceInputValue.trim(), SEARCH_DEBOUNCE_MS);
  const filters = useMemo(() => ({ ...values, itineranceQuery: debouncedItineranceQuery }), [values, debouncedItineranceQuery]);
  const setItineranceInputValue = useCallback((itineranceQuery: string) => {
    setFilters((current) => ({ ...current, itineranceQuery }));
  }, [setFilters]);
  const setSelectedOperators = useCallback((selectedOperators: string[]) => {
    setFilters((current) => ({ ...current, selectedOperators }));
  }, [setFilters]);

  const resetFilters = useCallback(() => {
    setFilters(() => DEFAULT_MAP_FILTERS);
  }, [setFilters]);

  const setAccess = useCallback((access: AccessFilter) => {
    setFilters((current) => ({ ...current, access }));
  }, [setFilters]);

  const togglePower = useCallback((value: PowerFilterId) => {
    setFilters((current) => ({
      ...current,
      power: toggleListValue(current.power, value),
    }));
  }, [setFilters]);

  const toggleConnector = useCallback((value: MapFiltersState["connectors"][number]) => {
    setFilters((current) => ({
      ...current,
      connectors: toggleListValue(current.connectors, value),
    }));
  }, [setFilters]);

  const activeFilterCount = useMemo(() => getActiveFilterCount(filters), [filters]);

  return {
    filters,
    itineranceInputValue,
    selectedOperators: values.selectedOperators,
    activeFilterCount,
    setItineranceInputValue,
    setSelectedOperators,
    resetFilters,
    setAccess,
    togglePower,
    toggleConnector,
  };
}
