"use client";

import { Button } from "@codegouvfr/react-dsfr/Button";
import { Checkbox } from "@codegouvfr/react-dsfr/Checkbox";
import type { POWER_FILTER_OPTIONS, MapFiltersState, PowerFilterId } from "@/lib/irve/mapFilters";
import styles from "./MapFiltersPanel.module.css";

interface MapFiltersPanelProps {
  filters: MapFiltersState;
  powerOptions: typeof POWER_FILTER_OPTIONS;
  stationCount: number;
  onReset: () => void;
  onTogglePower: (value: PowerFilterId) => void;
}

const closeFilters = { popoverTarget: "map-filters", popoverTargetAction: "hide" } as const;

export function MapFiltersPanel({
  filters,
  powerOptions,
  stationCount,
  onReset,
  onTogglePower,
}: MapFiltersPanelProps) {
  return (
    <section
      id="map-filters"
      className={styles.panel}
      popover="auto"
      role="dialog"
      aria-labelledby="power-title"
    >
      <header className={styles.header}>
        <h2 id="power-title">Puissance maximale</h2>
        <Button
          title="Fermer les filtres"
          iconId="fr-icon-close-line"
          priority="tertiary no outline"
          size="small"
          nativeButtonProps={closeFilters}
        />
      </header>
      {powerOptions.map(({ id, label, description, level }) => (
        <Checkbox
          key={id}
          className={styles.option}
          small
          options={[{
            label: (
              <>
                <span className={styles.meter} aria-hidden="true">
                  {[1, 2, 3, 4].map(bar => (
                    <span key={bar} style={{ height: bar * 5, opacity: bar <= level ? 1 : 0.15 }} />
                  ))}
                </span>
                <span>
                  <strong>{label}</strong>
                  {description && <span className={styles.range}>{description}</span>}
                </span>
              </>
            ),
            nativeInputProps: {
              checked: filters.power.includes(id),
              onChange: () => onTogglePower(id),
            },
          }]}
        />
      ))}
      <footer className={styles.footer}>
        <Button priority="tertiary no outline" size="small" disabled={!filters.power.length} onClick={onReset}>
          Réinitialiser
        </Button>
        <Button nativeButtonProps={closeFilters} size="small">
          <span aria-live="polite">Voir {stationCount.toLocaleString("fr-FR")} station{stationCount > 1 ? "s" : ""}</span>
        </Button>
      </footer>
    </section>
  );
}
