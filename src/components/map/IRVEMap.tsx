"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@codegouvfr/react-dsfr/Button";
import { SegmentedControl } from "@codegouvfr/react-dsfr/SegmentedControl";

import { useIRVEData } from "@/hooks/useIRVEData";
import { useStationDetails } from "@/hooks/useStationDetails";
import { useMapUrlState } from "@/hooks/useMapUrlState";
import { useExternalIRVEData } from "@/hooks/useExternalIRVEData";
import {
  MAP_MODES,
  type MapDisplayMode,
} from "@/lib/irve/mapModes";
import { isModalDismissed, MODAL_DISMISSAL_KEYS } from "@/lib/modal-preferences";
import { DEFAULT_MAP_FILTERS, getPowerFilterOptions, matchesStationFilters } from "@/lib/irve/mapFilters";
import { LoadingOverlay } from "./LoadingOverlay";
import { MapAnalysisPanel } from "./MapAnalysisPanel";
import { MapFiltersPanel } from "./MapFiltersPanel";
import { MapViewport } from "./MapViewport";
import { StationDetailsPanel } from "./StationDetailsPanel";
import { PricingModal, pricingModal } from "../PricingModal";

import "leaflet/dist/leaflet.css";
import "leaflet-defaulticon-compatibility/dist/leaflet-defaulticon-compatibility.css";
import "leaflet-defaulticon-compatibility";

export default function IRVEMap() {
  const { stations: primaryStations, loadState } = useIRVEData();
  const { state: urlState, updateState, setFilters } = useMapUrlState();
  const external = useExternalIRVEData();
  // Keep the primary markers and the selected station visible during a PAN retry.
  const waitingForLayers = (external.isLoading && !external.isRetrying) || loadState.status === "loading";
  const stations = useMemo(() => waitingForLayers ? [] : [...primaryStations, ...(external.stations ?? [])],
    [waitingForLayers, primaryStations, external.stations]);
  const [isAnalysisPanelOpen, setIsAnalysisPanelOpen] = useState(false);
  const mapDisplayMode = urlState.mode;
  const onlyStationsWithPrice = urlState.onlyStationsWithPrice;
  const setMapDisplayMode = (mode: MapDisplayMode) => updateState({ mode });
  const setOnlyStationsWithPrice = (value: boolean) => updateState({ onlyStationsWithPrice: value });
  const pricedOnly = mapDisplayMode === "pricing" && onlyStationsWithPrice;
  const modeStations = useMemo(
    () => pricedOnly ? stations.filter(station => station.summary.pricing_value !== null) : stations,
    [stations, pricedOnly],
  );
  const powerOptions = useMemo(() => getPowerFilterOptions(modeStations), [modeStations]);
  // A shared link can select a power band unavailable in the current mode.
  const filters = useMemo(() => ({
    power: urlState.filters.power.filter(id => powerOptions.some(option => option.id === id)),
  }), [urlState.filters, powerOptions]);
  const activeFilterCount = filters.power.length;

  const mapModes = MAP_MODES;
  const activeMode = useMemo(
    () => mapModes.find((entry) => entry.value === mapDisplayMode) ?? mapModes[0],
    [mapModes, mapDisplayMode]
  );

  const filteredStations = useMemo(
    () => filters.power.length ? modeStations.filter(station => matchesStationFilters(station, filters)) : modeStations,
    [filters, modeStations],
  );

  const uniqueStationCount = useMemo(() => {
    const stationIds = new Set<string>();

    for (const station of filteredStations) {
      stationIds.add(station.station_key);
    }

    return stationIds.size;
  }, [filteredStations]);

  const visibleSelectedStation = useMemo(
    () => filteredStations.find((station) => station.station_key === urlState.stationKey) ?? null,
    [filteredStations, urlState.stationKey],
  );
  const {
    station: selectedStationDetails,
    isLoading: isStationDetailsLoading,
    error: stationDetailsError,
  } = useStationDetails(visibleSelectedStation?.station_key ?? null);

  useEffect(() => {
    if (loadState.status === "done" && !external.isLoading && !external.error && urlState.stationKey && !visibleSelectedStation) {
      updateState({ stationKey: null });
    }
  }, [loadState.status, external.isLoading, external.error, urlState.stationKey, visibleSelectedStation, updateState]);
  const hasOpenPanel = isAnalysisPanelOpen || visibleSelectedStation !== null;

  return (
    <div className="irve-map-wrapper">
      <div className="irve-map-toolbar-shell absolute top-3 right-3 left-3 z-500 flex justify-end sm:left-auto">
        <div className="irve-map-toolbar-panel">
          <SegmentedControl
            className="irve-map-toolbar__segmented"
            hideLegend
            segments={[
              {
                label: "Disponibilité",
                iconId: "fr-icon-road-map-line",
                nativeInputProps: {
                  checked: mapDisplayMode === "markers",
                  onChange: () => setMapDisplayMode("markers"),
                },
              },
              {
                label: "Tarification",
                iconId: "fr-icon-money-euro-circle-line",
                nativeInputProps: {
                  checked: mapDisplayMode === "pricing",
                  onChange: () => {
                    setMapDisplayMode("pricing");
                    if (!isModalDismissed(MODAL_DISMISSAL_KEYS.pricing)) {
                      pricingModal.open();
                    }
                  },
                },
              },
            ]}
          />

          <div className="irve-map-toolbar-panel__actions">
            <Button
              priority={isAnalysisPanelOpen ? "primary" : "tertiary no outline"}
              size="small"
              iconId="fr-icon-information-line"
              title="Informations sur la carte"
              onClick={() => setIsAnalysisPanelOpen((open) => !open)}
            />

            <Button
              priority={activeFilterCount ? "primary" : "secondary"}
              iconId="fr-icon-filter-line"
              className="irve-map-toolbar-panel__filters-btn"
              nativeButtonProps={{ popoverTarget: "map-filters", "aria-haspopup": "dialog" }}
              onClick={() => setIsAnalysisPanelOpen(false)}
            >
              Filtres{activeFilterCount > 0 && ` (${activeFilterCount})`}
            </Button>
          </div>
        </div>
      </div>

      <MapAnalysisPanel
        isOpen={isAnalysisPanelOpen}
        onClose={() => setIsAnalysisPanelOpen(false)}
        mode={mapDisplayMode}
        onModeChange={setMapDisplayMode}
        modes={mapModes}
        activeMode={activeMode}
        onlyStationsWithPrice={onlyStationsWithPrice}
        onOnlyStationsWithPriceChange={setOnlyStationsWithPrice}
      />

      <MapFiltersPanel
        filters={filters}
        powerOptions={powerOptions}
        stationCount={uniqueStationCount}
        onReset={() => setFilters(() => DEFAULT_MAP_FILTERS)}
        onTogglePower={(id) => setFilters(() => ({
          power: filters.power.includes(id) ? filters.power.filter(value => value !== id) : [...filters.power, id],
        }))}
      />

      <MapViewport
        stations={filteredStations}
        mode={mapDisplayMode}
        selectedStation={visibleSelectedStation}
        isPanelOpen={hasOpenPanel}
        onStationSelect={(station) => {
          setIsAnalysisPanelOpen(false);
          updateState({ stationKey: station?.station_key ?? null });
        }}
      />

      <StationDetailsPanel
        station={visibleSelectedStation ? selectedStationDetails : null}
        previewStation={visibleSelectedStation}
        isLoading={Boolean(visibleSelectedStation) && isStationDetailsLoading}
        error={visibleSelectedStation ? stationDetailsError : null}
        isOpen={visibleSelectedStation !== null}
        onClose={() => updateState({ stationKey: null })}
        selectedTabId={urlState.stationTab}
        onTabChange={(stationTab) => updateState({ stationTab })}
      />

      <LoadingOverlay
        loadState={waitingForLayers
          ? { status: "loading", loaded: 0, total: 0, message: "Chargement des stations…" }
          : loadState}
        externalError={external.error}
        isRetrying={external.isRetrying}
        onExternalRetry={external.retry}
      />

      <PricingModal />
    </div>
  );
}
