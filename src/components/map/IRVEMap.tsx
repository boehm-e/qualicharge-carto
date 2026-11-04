"use client";

import { useEffect, useMemo, useState } from "react";
import { Badge } from "@codegouvfr/react-dsfr/Badge";
import { Button } from "@codegouvfr/react-dsfr/Button";
import { SegmentedControl, type SegmentedControlProps } from "@codegouvfr/react-dsfr/SegmentedControl";

import { useMapFiltersState } from "@/hooks/useMapFiltersState";
import { useIRVEData } from "@/hooks/useIRVEData";
import { useStationDetails } from "@/hooks/useStationDetails";
import { useMapUrlState } from "@/hooks/useMapUrlState";
import { useExternalIRVEData } from "@/hooks/useExternalIRVEData";
import {
  getHeatmapDefinition,
  SERVICE_HEATMAPS,
  type HeatmapMode,
} from "@/lib/irve/heatmaps";
import {
  buildMapModes,
  isHeatmapDisplayMode,
  type MapDisplayMode,
} from "@/lib/irve/mapModes";
import { isModalDismissed, MODAL_DISMISSAL_KEYS } from "@/lib/modal-preferences";
import { matchesStationFilters } from "@/lib/irve/mapFilters";
import { LoadingOverlay } from "./LoadingOverlay";
import { MapAnalysisPanel } from "./MapAnalysisPanel";
import { MapFiltersPanel } from "./MapFiltersPanel";
import { MapViewport } from "./MapViewport";
import { StationDetailsPanel } from "./StationDetailsPanel";
import { LaunchInfoModal } from "../LaunchInfoModal";
import { PricingModal, pricingModal } from "../PricingModal";

import "leaflet/dist/leaflet.css";
import "leaflet-defaulticon-compatibility/dist/leaflet-defaulticon-compatibility.css";
import "leaflet-defaulticon-compatibility";

export default function IRVEMap() {
  const { stations: primaryStations, loadState } = useIRVEData();
  const { state: urlState, updateState, setFilters } = useMapUrlState();
  const needsExternal = (urlState.filters.qualities ?? []).some((value) => value !== "qualicharge");
  const external = useExternalIRVEData(needsExternal);
  const stations = useMemo(() => [...primaryStations, ...external.stations ?? []], [primaryStations, external.stations]);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [isHeatmapPanelOpen, setIsHeatmapPanelOpen] = useState(false);
  const mapDisplayMode = urlState.mode;
  const onlyStationsWithPrice = urlState.onlyStationsWithPrice;
  const setMapDisplayMode = (mode: MapDisplayMode) => updateState({ mode });
  const setOnlyStationsWithPrice = (value: boolean) => updateState({ onlyStationsWithPrice: value });
  const {
    filters,
    itineranceInputValue,
    activeFilterCount,
    setItineranceInputValue,
    setSelectedOperators,
    resetFilters,
    setAccess,
    togglePower,
    toggleConnector,
  } = useMapFiltersState(urlState.filters, setFilters);

  const mapModes = useMemo(() => buildMapModes(SERVICE_HEATMAPS), []);
  const activeMode = useMemo(
    () => mapModes.find((entry) => entry.value === mapDisplayMode) ?? mapModes[0],
    [mapModes, mapDisplayMode]
  );
  const activeHeatmapMode = isHeatmapDisplayMode(mapDisplayMode) ? mapDisplayMode : null;

  const { operatorOptions, operatorsWithoutTarification } = useMemo(() => {
    const withTarification = new Set<string>();
    const withoutTarification = new Set<string>();

    for (const station of stations) {
      if (station.nom_operateur) {
        (station.has_tarification ? withTarification : withoutTarification).add(station.nom_operateur);
      }
      if (station.nom_amenageur) {
        (station.has_tarification ? withTarification : withoutTarification).add(station.nom_amenageur);
      }
    }

    // If an operator appears in both sets (has some stations with and some without tarification),
    // it should be considered as having tarification
    for (const operator of withTarification) {
      withoutTarification.delete(operator);
    }

    const enabledOperators = Array.from(withTarification)
      .sort((a, b) => a.localeCompare(b))
      .map((name) => ({ value: name, label: name }));

    const disabledOperators = Array.from(withoutTarification)
      .sort((a, b) => a.localeCompare(b))
      .map((name) => ({ value: name, label: name }));

    const allOperators = [...enabledOperators, ...disabledOperators];

    return {
      operatorOptions: allOperators,
      operatorsWithoutTarification: Array.from(withoutTarification).sort((a, b) => a.localeCompare(b)),
    };
  }, [stations]);

  const filteredStations = useMemo(() => {
    return stations.filter((station) => {
      const matchesFilters = matchesStationFilters(station, filters);
      if (!matchesFilters) {
        return false;
      }

      if (mapDisplayMode === "pricing" && onlyStationsWithPrice) {
        return station.summary.pricing_value !== null;
      }

      return true;
    });
  }, [filters, mapDisplayMode, onlyStationsWithPrice, stations]);

  const uniqueStationCount = useMemo(() => {
    const stationIds = new Set<string>();

    for (const station of filteredStations) {
      stationIds.add(station.station_key);
    }

    return stationIds.size;
  }, [filteredStations]);

  const activeHeatmap = useMemo(
    () => (activeHeatmapMode ? getHeatmapDefinition(activeHeatmapMode as HeatmapMode) : null),
    [activeHeatmapMode]
  );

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
    // Wait for both the dataset and the debounced search before deciding that a
    // linked station is unavailable. Otherwise a shared link loses its selection.
    if (loadState.status === "done" && !external.isLoading && !external.error && urlState.stationKey && !visibleSelectedStation &&
        filters.itineranceQuery === urlState.filters.itineranceQuery.trim()) {
      updateState({ stationKey: null });
    }
  }, [loadState.status, external.isLoading, external.error, urlState.stationKey, urlState.filters.itineranceQuery, filters.itineranceQuery, visibleSelectedStation, updateState]);
  const hasOpenPanel = isFiltersOpen || isHeatmapPanelOpen || visibleSelectedStation !== null;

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
              ...mapModes
                .filter((m) => m.kind === "heatmap")
                .map((mapMode) => ({
                  label: mapMode.shortLabel,
                  iconId: "fr-icon-fire-line" as const,
                  nativeInputProps: {
                    checked: mapDisplayMode === mapMode.value,
                    onChange: () => setMapDisplayMode(mapMode.value),
                  },
                })),
            ] as unknown as [SegmentedControlProps.SegmentWithoutIcon, SegmentedControlProps.SegmentWithoutIcon]}
          />

          <div className="irve-map-toolbar-panel__actions">
            <Button
              priority={isHeatmapPanelOpen ? "primary" : "tertiary no outline"}
              size="small"
              iconId="fr-icon-information-line"
              title="Informations sur la vue courante"
              onClick={() => {
                if (isHeatmapPanelOpen === false) {
                  setIsFiltersOpen(false);
                }
                setIsHeatmapPanelOpen((open) => !open);
              }}
            />

            <Button
              priority={isFiltersOpen ? "primary" : "secondary"}
              iconId="fr-icon-filter-line"
              className="irve-map-toolbar-panel__filters-btn"
              onClick={() => {
                if (isFiltersOpen === false) {
                  setIsHeatmapPanelOpen(false);
                }
                setIsFiltersOpen((open) => !open);
              }}
            >
              Filtres
            </Button>
            {activeFilterCount > 0 && (
              <Badge noIcon severity="info">
                {activeFilterCount} filtre{activeFilterCount > 1 ? "s" : ""}
              </Badge>
            )}
          </div>
        </div>
      </div>

      <MapAnalysisPanel
        isOpen={isHeatmapPanelOpen}
        onClose={() => setIsHeatmapPanelOpen(false)}
        mode={mapDisplayMode}
        onModeChange={setMapDisplayMode}
        modes={mapModes}
        activeMode={activeMode}
        activeHeatmap={activeHeatmap}
        legendStops={activeHeatmap ? activeHeatmap.getStops(activeHeatmap.legendKind === "absolute" ? filteredStations.length : 1) : []}
        activePointCount={filteredStations.length}
        onlyStationsWithPrice={onlyStationsWithPrice}
        onOnlyStationsWithPriceChange={setOnlyStationsWithPrice}
      />

      <MapFiltersPanel
        filters={filters}
        itineranceInputValue={itineranceInputValue}
        isOpen={isFiltersOpen}
        activeCount={activeFilterCount}
        stationCount={uniqueStationCount}
        operatorOptions={operatorOptions}
        operatorsWithoutTarification={operatorsWithoutTarification}
        mapDisplayMode={mapDisplayMode}
        onClose={() => setIsFiltersOpen(false)}
        onReset={resetFilters}
        onAccessChange={setAccess}
        onTogglePower={togglePower}
        onToggleConnector={toggleConnector}
        onItineranceQueryChange={setItineranceInputValue}
        onSelectedOperatorsChange={setSelectedOperators}
        onQualitiesChange={(qualities) => setFilters((current) => ({ ...current, qualities }))}
        qualityStations={stations}
        externalLoading={external.isLoading}
        externalError={external.error}
        onExternalRetry={external.retry}
      />

      <div className="irve-quality-legend" aria-label="Qualité des données affichées">
        {urlState.filters.qualities?.length === 0 && <span>Aucune couche affichée</span>}
        {(urlState.filters.qualities ?? ["qualicharge"]).includes("qualicharge") && <span><i style={{ background: "#3b82f6" }} />QualiCharge</span>}
        {(urlState.filters.qualities ?? []).includes("externe") && <span><i style={{ background: "#a55800" }} />Hors QualiCharge</span>}
        {(urlState.filters.qualities ?? []).includes("incomplete") && <span><i style={{ background: "#6b7280" }} />À vérifier</span>}
        {external.isLoading && <span role="status">Chargement des données externes…</span>}
        {needsExternal && external.error && <button onClick={() => setIsFiltersOpen(true)}>Données externes indisponibles · voir les filtres</button>}
      </div>

      <MapViewport
        stations={filteredStations}
        mode={mapDisplayMode}
        selectedStation={visibleSelectedStation}
        isPanelOpen={hasOpenPanel}
        onStationSelect={(station) => {
          setIsFiltersOpen(false);
          setIsHeatmapPanelOpen(false);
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

      <LoadingOverlay loadState={loadState} />

      <LaunchInfoModal />
      <PricingModal />
    </div>
  );
}
