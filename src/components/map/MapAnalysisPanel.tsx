"use client";

import { Badge } from "@codegouvfr/react-dsfr/Badge";
import { Card } from "@codegouvfr/react-dsfr/Card";
import { Select } from "@codegouvfr/react-dsfr/Select";
import { ToggleSwitch } from "@codegouvfr/react-dsfr/ToggleSwitch";

import type { MapDisplayMode, MapModeDefinition } from "@/lib/irve/mapModes";
import { MapSidePanel } from "./MapSidePanel";

interface MapAnalysisPanelProps {
  isOpen: boolean;
  onClose: () => void;
  mode: MapDisplayMode;
  onModeChange: (mode: MapDisplayMode) => void;
  modes: MapModeDefinition[];
  activeMode: MapModeDefinition;
  onlyStationsWithPrice: boolean;
  onOnlyStationsWithPriceChange: (value: boolean) => void;
}

export function MapAnalysisPanel({
  isOpen,
  onClose,
  mode,
  onModeChange,
  modes,
  activeMode,
  onlyStationsWithPrice,
  onOnlyStationsWithPriceChange,
}: MapAnalysisPanelProps) {
  const isPricingMode = mode === "pricing";

  return (
    <MapSidePanel
      id="map-analysis"
      className="z-1220!"
      isOpen={isOpen}
      onClose={onClose}
      eyebrow="Carte de recharge"
      title="Informations sur la carte"
    >
      <Card
        title="Mode d'analyse"
        titleAs="h3"
        size="small"
        border
        end={
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>
              {activeMode.description}
            </span>
            <Badge noIcon severity="new">
              {isPricingMode ? "Tarifs" : "Stations"}
            </Badge>
          </div>
        }
      />

      <Select
        label="Vue thématique"
        hint="Chaque vue mesure un aspect différent de la qualité de service."
        nativeSelectProps={{
          value: mode,
          onChange: (event) => {
            onModeChange(event.target.value as MapDisplayMode);
          },
        }}
      >
        {modes.map((viewMode) => (
          <option key={viewMode.value} value={viewMode.value}>
            {viewMode.shortLabel}
          </option>
        ))}
      </Select>

      {isPricingMode ? (
        <ToggleSwitch
          helperText="Conserve uniquement les stations pour lesquelles un prix exploitable a été détecté."
          inputTitle="Afficher uniquement les stations avec prix"
          label="Stations avec prix seulement"
          labelPosition="left"
          showCheckedHint
          checked={onlyStationsWithPrice}
          onChange={onOnlyStationsWithPriceChange}
        />
      ) : null}

    </MapSidePanel>
  );
}
