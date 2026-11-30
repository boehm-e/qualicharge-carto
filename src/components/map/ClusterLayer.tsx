"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { DivIcon } from "leaflet";
import { CircleMarker, Marker, Polyline, useMap } from "react-leaflet";
import L from "leaflet";
import type SuperclusterType from "supercluster";

import type { IRVEClusterOrPoint, IRVEMapStation, IRVEPointProperties, IRVEClusterAggregates } from "@/types/irve-runtime";
import { isClusterFeature } from "@/hooks/useMapClusters";
import type { MarkerDisplayMode } from "@/lib/irve/mapModes";
import { getStationRecencyRanks } from "@/lib/irve/markerOrder";
import { getPowerTone, getPricingTone } from "@/lib/irve/markerAppearance";
import { getMarkerCardHtml } from "@/lib/irve/markerMarkup";
import { observeMarkerShapes } from "@/lib/irve/observeMarkerShapes";
import { DATA_QUALITY_OPTIONS, getDataQuality, getDataQualityOption } from "@/lib/irve/dataQuality";

import { useMarkerOverlaps } from "@/hooks/useMarkerOverlaps";
import { layoutSpiderMarkers } from "@/lib/irve/markerOverlap";
import styles from "./ClusterLayer.module.css";

const pointIconCache = new Map<string, DivIcon>();
const MARKER_Z_INDEX_STEP = 1_000;
const integerPowerFormatter = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const decimalPowerFormatter = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
interface MarkerVisualContent {
  primaryLabel: string;
  secondaryLabel: string;
  toneColor: string | null;
  primaryTextColor?: string | null;
  secondaryTextColor?: string | null;
}

type MarkerContentBuilder = (station: IRVEMapStation) => MarkerVisualContent;

function getClusterIcon(count: number): L.DivIcon {
  const size = count < 10 ? 36 : count < 100 ? 44 : count < 1000 ? 52 : 62;
  return L.divIcon({
    html: `<div class="irve-cluster" style="width:${size}px;height:${size}px;font-size:${size < 44 ? 12 : 13}px">${count > 9999 ? "10k+" : count}</div>`,
    className: "",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function getClusterClassName(count: number) {
  if (count < 10) return "irve-cluster-marker irve-cluster-marker--sm";
  if (count < 100) return "irve-cluster-marker irve-cluster-marker--md";
  if (count < 1000) return "irve-cluster-marker irve-cluster-marker--lg";
  return "irve-cluster-marker irve-cluster-marker--xl";
}

function getPointPowerLabel(power: number | null | undefined) {
  if (!power || !Number.isFinite(power)) return "-";
  return (power >= 20 ? integerPowerFormatter : decimalPowerFormatter).format(power);
}

function getPointPlugsLabel(available: number, total: number | null | undefined) {
  if (!total) return "N/D";
  return `${available}/${total}`;
}

function getPricingTypeLabel(dimension: string | null | undefined) {
  switch (dimension) {
    case "ENERGY":
      return "par kWh";
    case "TIME":
      return "par heure";
    case "FLAT":
      return "forfait";
    default:
      return "N/C";
  }
}

function getCompactPricingHeadline(headline: string | null | undefined) {
  return headline?.replace(/(€)\s*\/\s*(?:kwh|h)$/i, "$1") ?? null;
}

const markerContentBuilders: Record<MarkerDisplayMode, MarkerContentBuilder> = {
  markers: (station) => {
    const tone = getPowerTone(station.summary.max_power);

    return {
      primaryLabel: getPointPowerLabel(station.summary.max_power),
      secondaryLabel: getDataQuality(station) !== "qualicharge" ? "N/D" : getPointPlugsLabel(
        station.dynamic_summary.available_count,
        station.dynamic_summary.pdcs_with_dynamic_count
      ),
      toneColor: tone.bg,
      primaryTextColor: tone.text,
      secondaryTextColor: "#334155",
    };
  },
  pricing: (station) => {
    const tone = getPricingTone(station.summary.pricing_dimension);
    const topLabel =
      station.summary.pricing_status === "FREE"
        ? "Gratuit"
        : getCompactPricingHeadline(station.summary.pricing_headline) ?? "-";

    return {
      primaryLabel: topLabel,
      secondaryLabel: getPricingTypeLabel(station.summary.pricing_dimension),
      toneColor: tone.bg,
      primaryTextColor: tone.text,
      secondaryTextColor: "#334155",
    };
  },
};

function getPointIcon(
  primaryLabel: string,
  secondaryLabel: string,
  toneColor: string | null,
  isSelected: boolean,
  isExternal: boolean,
  primaryTextColor?: string | null,
  secondaryTextColor?: string | null,
  isSpread = false,
): DivIcon {
  const cacheKey = `${primaryLabel}|${secondaryLabel}|${toneColor ?? "neutral"}|${primaryTextColor ?? "default"}|${secondaryTextColor ?? "default"}|${isSelected ? "selected" : "default"}|${isExternal ? "external" : "qualicharge"}|${isSpread ? "spread" : "positioned"}`;
  const cached = pointIconCache.get(cacheKey);

  if (cached) {
    return cached;
  }

  const icon = L.divIcon({
    html: `<div class="irve-point-anchor">${getMarkerCardHtml({
      primaryLabel, secondaryLabel, toneColor, primaryTextColor, secondaryTextColor,
      isSelected, isExternal,
    })}</div>`,
    className: isSpread ? styles.spreadPoint : "",
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    popupAnchor: [0, -50],
  });

  pointIconCache.set(cacheKey, icon);
  return icon;
}

interface ClusterLayerProps {
  clusters: IRVEClusterOrPoint[];
  supercluster: SuperclusterType<IRVEPointProperties, IRVEClusterAggregates>;
  displayMode?: MarkerDisplayMode;
  selectedStationId?: string | null;
  isPanelOpen?: boolean;
  onStationSelect?: (station: IRVEPointProperties["row"]) => void;
}

export function ClusterLayer({
  clusters,
  supercluster,
  displayMode = "markers",
  selectedStationId,
  isPanelOpen = false,
  onStationSelect,
}: ClusterLayerProps) {
  const map = useMap();
  const getMarkerContent = markerContentBuilders[displayMode];

  const pointStations = useMemo(() => clusters.flatMap((feature) =>
    isClusterFeature(feature) ? [] : [feature.properties.row]
  ), [clusters]);
  const getHtml = useCallback((station: IRVEMapStation) => getMarkerCardHtml(getMarkerContent(station)), [getMarkerContent]);
  const overlapGroups = useMarkerOverlaps(map, pointStations, getHtml);
  const [pageState, setPageState] = useState<{ index: typeof supercluster; pages: Record<string, number> } | null>(null);
  const [hoveredStationId, setHoveredStationId] = useState<string | null>(null);
  const size = map.getSize();
  const panelElement = map.getContainer().parentElement?.querySelector<HTMLElement>('[data-map-side-panel-content]');
  const panelWidth = isPanelOpen && size.x >= 768 ? (panelElement?.getBoundingClientRect().width ?? Math.min(704, size.x)) : 0;
  const legend = map.getContainer().parentElement?.querySelector<HTMLElement>('[aria-label="Légende de la carte"]');
  const legendTop = legend ? legend.getBoundingClientRect().top - map.getContainer().getBoundingClientRect().top : size.y;
  const top = size.x < 768 ? 80 : 144;
  const bottom = Math.max(top + 100, Math.min(size.y - 80, legendTop - 16));
  const layouts = useMemo(() => overlapGroups.map((boxes) => {
    const id = JSON.stringify(boxes.map((box) => box.id));
    return { id, boxes, ...layoutSpiderMarkers(boxes, {
      left: panelWidth + 32, right: size.x - 32, top, bottom,
    }, pageState?.index === supercluster ? pageState.pages[id] ?? 0 : 0) };
  }), [overlapGroups, panelWidth, size.x, top, bottom, pageState, supercluster]);
  const groupedStations = new Set(overlapGroups.flatMap((boxes) => boxes.map((box) => box.id)));
  const spreadPositions = new Map(layouts.flatMap((layout) => layout.positions.map((box) =>
    [box.id, map.containerPointToLatLng([box.x, box.y])] as const
  )));

  const recencyRanks = useMemo(() => getStationRecencyRanks(pointStations), [pointStations]);
  const selectedMarkerZIndex = (pointStations.length + 1) * MARKER_Z_INDEX_STEP;

  const elements = clusters.map((feature) => {
    const [lng, lat] = feature.geometry.coordinates;

    if (isClusterFeature(feature)) {
      const { cluster_id, point_count } = feature.properties;

      return (
        <Marker
          key={`cluster-${cluster_id}`}
          position={[lat, lng]}
          icon={getClusterIcon(point_count)}
          title={feature.properties.quality_counts ? DATA_QUALITY_OPTIONS.map(({ id, label }) => `${label} : ${feature.properties.quality_counts?.[id] ?? 0} stations`).join(" · ") : `${point_count} stations`}
          zIndexOffset={point_count}
          eventHandlers={{
            click: () => {
              const expansionZoom = Math.min(
                supercluster.getClusterExpansionZoom(cluster_id),
                18
              );
              const targetPoint = map.project([lat, lng], expansionZoom)
                .subtract([panelWidth / 2, 0]);
              map.setView(map.unproject(targetPoint, expansionZoom), expansionZoom, { animate: true });
            },
            add: (event) => {
              const element = event.target.getElement();
              if (!element) return;

              const markerElement = element.querySelector(".irve-cluster");
              if (!markerElement) return;

              markerElement.className = `${getClusterClassName(point_count)} irve-cluster`;
            },
          }}
        />
      );
    }

    const p = feature.properties.row;
    const spreadPosition = spreadPositions.get(p.station_key);
    if (groupedStations.has(p.station_key) && !spreadPosition) return null;
    const isSelected = p.station_key === selectedStationId;
    const markerContent = getMarkerContent(p);
    const quality = getDataQuality(p);
    const recencyZIndex = (recencyRanks.get(p.station_key) ?? 0) * MARKER_Z_INDEX_STEP;

    return (
      <Fragment key={`point-${p.station_key}`}>
      {spreadPosition && <Polyline positions={[[lat, lng], spreadPosition]} interactive={false}
        pathOptions={{
          color: isSelected || hoveredStationId === p.station_key ? "#000091" : "#64748b",
          weight: isSelected || hoveredStationId === p.station_key ? 1.4 : 1,
          opacity: isSelected || hoveredStationId === p.station_key ? 0.8 : 0.4,
        }} />}
      <Marker
        position={spreadPosition ?? [lat, lng]}
        title={`${p.nom_station} · ${getDataQualityOption(p).description}${quality !== "qualicharge" ? " · Disponibilité inconnue" : ""}`}
        alt={`${p.nom_station} · ${getDataQualityOption(p).label}`}
        icon={getPointIcon(
          markerContent.primaryLabel,
          markerContent.secondaryLabel,
          markerContent.toneColor,
          isSelected,
          quality !== "qualicharge",
          markerContent.primaryTextColor,
          markerContent.secondaryTextColor,
          Boolean(spreadPosition),
        )}
        zIndexOffset={isSelected ? selectedMarkerZIndex + 1000 : spreadPosition ? selectedMarkerZIndex : recencyZIndex}
        eventHandlers={{
          mouseover: () => { if (spreadPosition) setHoveredStationId(p.station_key); },
          mouseout: () => setHoveredStationId(null),
          click: () => {
            if (spreadPosition) {
              onStationSelect?.(p);
              return;
            }
            const panelWidth = window.innerWidth >= 768 ? Math.min(608, window.innerWidth) : 0;
            const offsetX = panelWidth > 0 ? panelWidth / 2 : 0;
            const targetPoint = map.project([lat, lng], Math.max(map.getZoom(), 14)).subtract([offsetX, 0]);
            const targetLatLng = map.unproject(targetPoint, Math.max(map.getZoom(), 14));

            map.setView(targetLatLng, Math.max(map.getZoom(), 14), { animate: true });
            onStationSelect?.(p);
          },
          add: (event) => {
            const element = event.target.getElement();
            if (!element) return;

            element.classList.add("irve-point-marker");
          },
        }}
      />
      </Fragment>
    );
  });

  useEffect(() => observeMarkerShapes(map.getContainer()), [map]);

  const origins = new Map(pointStations.filter((station) => spreadPositions.has(station.station_key))
    .map((station) => [`${station.lat},${station.lng}`, station] as const));

  return <>{elements}
    {[...origins].map(([key, station]) => <CircleMarker key={`origin-${key}`}
      center={[station.lat, station.lng]} radius={3} interactive={false}
      pathOptions={{ color: "#ffffff", weight: 1.5, fillColor: "#64748b", fillOpacity: 0.85, opacity: 0.9 }} />)}
    {layouts.filter((layout) => layout.pages > 1).map((layout) => {
      // Very dense groups remain navigable without shrinking their clickable pins.
      const x = layout.positions.reduce((sum, box) => sum + box.x, 0) / layout.positions.length;
      const y = Math.min(...layout.positions.map((box) => box.y - box.height)) - 20;
      return <Marker key={`pages-${layout.id}`} position={map.containerPointToLatLng([x, y])}
        icon={L.divIcon({ className: styles.pager, html: `${layout.page + 1} / ${layout.pages} →`, iconSize: [80, 28], iconAnchor: [40, 14] })}
        title={`${layout.boxes.length} stations proches · Afficher les suivantes`}
        alt={`${layout.boxes.length} stations proches · Page ${layout.page + 1} sur ${layout.pages} · Afficher les suivantes`}
        zIndexOffset={selectedMarkerZIndex + 2000}
        eventHandlers={{ click: () => setPageState((previous) => ({ index: supercluster, pages: {
          ...(previous?.index === supercluster ? previous.pages : {}),
          [layout.id]: (layout.page + 1) % layout.pages,
        } })) }} />;
    })}
  </>;
}
