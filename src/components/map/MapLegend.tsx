"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Accordion } from "@codegouvfr/react-dsfr/Accordion";
import { getPowerTone, getPricingTone, POWER_LEGEND, PRICING_LEGEND } from "@/lib/irve/markerAppearance";
import { getMarkerCardHtml } from "@/lib/irve/markerMarkup";
import { observeMarkerShapes } from "@/lib/irve/observeMarkerShapes";
import { Button } from "@codegouvfr/react-dsfr/Button";
import type { DataQuality } from "@/lib/irve/dataQuality";
import styles from "./MapLegend.module.css";

interface MapLegendProps {
  qualities: DataQuality[];
  isPricingMode: boolean;
}

function LegendPin({
  isPricingMode, external = false, selected = false, unknownValue = false, secondaryLabel,
}: {
  isPricingMode: boolean;
  external?: boolean;
  selected?: boolean;
  unknownValue?: boolean;
  secondaryLabel?: string;
}) {
  const tone = isPricingMode
    ? getPricingTone(unknownValue ? null : "ENERGY")
    : getPowerTone(unknownValue ? null : 22);
  const html = getMarkerCardHtml({
    primaryLabel: unknownValue ? "-" : isPricingMode ? "0,45 €" : "22",
    secondaryLabel: secondaryLabel ?? (isPricingMode ? unknownValue ? "N/C" : "par kWh" : external ? "N/D" : "1/2"),
    toneColor: tone.bg,
    primaryTextColor: tone.text,
    isExternal: external,
    isSelected: selected,
  });
  return <div className={styles.pin} aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />;
}

export function MapLegend({ qualities, isPricingMode }: MapLegendProps) {
  const [isOpen, setIsOpen] = useState(true);
  const contentId = useId();
  const legendRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (legendRef.current) return observeMarkerShapes(legendRef.current);
  }, []);

  return (
    <aside ref={legendRef} className={styles.legend} aria-label="Légende de la carte">
      <Button
        priority="tertiary no outline"
        className={styles.toggle}
        iconId={isOpen ? "fr-icon-arrow-down-s-line" : "fr-icon-arrow-up-s-line"}
        iconPosition="right"
        nativeButtonProps={{ "aria-expanded": isOpen, "aria-controls": contentId }}
        onClick={() => setIsOpen((open) => !open)}
      >
        Légende
      </Button>
      <div id={contentId} className={styles.collapse} data-open={isOpen} inert={!isOpen} aria-hidden={!isOpen}>
        <div className={styles.content}>
          {qualities.length === 0 ? (
            <p className={styles.empty}>Aucune source sélectionnée</p>
          ) : (
            <>
              <section className={styles.sources} aria-label="Sources des données">
                <h3 className={styles.sectionTitle}>Sources des données</h3>
                <ul className={styles.rows}>
                  {qualities.includes("qualicharge") && (
                    <li>
                      <LegendPin isPricingMode={isPricingMode} />
                      <span><strong>QualiCharge</strong><small>Données de qualité élevée</small></span>
                    </li>
                  )}
                  {qualities.includes("incomplete") && (
                    <li>
                      <LegendPin isPricingMode={isPricingMode} external />
                      <span><strong>Stations externes</strong><small>Données potentiellement incomplètes</small></span>
                    </li>
                  )}
                </ul>
              </section>

              <div className={styles.guide}>
                <Accordion label="Lire les marqueurs" titleAs="h3" className={styles.accordion}>
                  <ul className={styles.rows}>
                    <li>
                      <LegendPin isPricingMode={isPricingMode} />
                      <span>
                        <strong>{isPricingMode ? "0,45 € par kWh" : "22 kW maximum"}</strong>
                        <small>{isPricingMode
                          ? "Conditions et autres frais dans la fiche"
                          : "1 PDC disponible sur 2 avec un statut renseigné"}</small>
                        {!isPricingMode && <small>Puissance arrondie</small>}
                      </span>
                    </li>
                    <li>
                      <span className={styles.cluster} aria-hidden="true">12</span>
                      <span><strong>12 stations regroupées</strong><small>Cliquez pour zoomer</small></span>
                    </li>
                    <li>
                      <LegendPin isPricingMode={isPricingMode} selected />
                      <span><strong>Station sélectionnée</strong><small>Sa fiche est ouverte</small></span>
                    </li>
                  </ul>
                  <p className={styles.note}>À fort zoom, les stations superposées sont écartées automatiquement. Un trait indique leur position réelle.</p>
                  <h4 className={styles.subheading}>Données non renseignées</h4>
                  <ul className={styles.rows}>
                    <li>
                      <LegendPin isPricingMode={isPricingMode} unknownValue />
                      <span>{isPricingMode ? "Prix ou type de tarif inconnu" : "Puissance inconnue"}</span>
                    </li>
                    {!isPricingMode && (
                      <li>
                        <LegendPin isPricingMode={false} secondaryLabel="N/D" />
                        <span>Disponibilité inconnue</span>
                      </li>
                    )}
                  </ul>
                </Accordion>

                <Accordion label={isPricingMode ? "Couleurs des tarifs" : "Couleurs de puissance"} titleAs="h3" className={styles.accordion}>
                  <p className={styles.note}>{isPricingMode ? "Type de tarif affiché sur la carte" : "Puissance maximale de la station en kW"}</p>
                  <ul className={`${styles.rows} ${styles.scale}`}>
                    {(isPricingMode
                      ? PRICING_LEGEND.filter(({ dimension }) => dimension !== null).map(({ dimension, label }) => ({ label, color: getPricingTone(dimension).bg }))
                      : POWER_LEGEND.filter(({ power }) => power !== null).map(({ power, label }) => ({ label, color: getPowerTone(power).bg }))
                    ).map(({ label, color }) => (
                      <li key={label}><i style={{ backgroundColor: color }} aria-hidden="true" /><span>{label}</span></li>
                    ))}
                  </ul>
                </Accordion>
              </div>
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
