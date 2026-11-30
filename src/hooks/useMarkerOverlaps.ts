"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Map as LeafletMap } from "leaflet";
import type { IRVEMapStation } from "@/types/irve-runtime";
import { groupOverlappingMarkers, type MarkerBox } from "@/lib/irve/markerOverlap";

export function useMarkerOverlaps(
  map: LeafletMap,
  stations: IRVEMapStation[],
  getHtml: (station: IRVEMapStation) => string,
) {
  const sizeCache = useRef(new Map<string, { width: number; height: number }>());
  const [revision, setRevision] = useState(0);
  const [groups, setGroups] = useState<MarkerBox[][]>([]);
  useEffect(() => {
    let active = true;
    const update = () => { if (active) setRevision((value) => value + 1); };
    const invalidate = () => { sizeCache.current.clear(); update(); };
    map.on("moveend", update);
    map.on("resize", invalidate);
    document.fonts.ready.then(() => { if (active) invalidate(); });
    // Reflow after the legend animation settles, not for every animation frame.
    let resizeTimer: ReturnType<typeof setTimeout>;
    const observer = new ResizeObserver(() => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(update, 100);
    });
    const legend = map.getContainer().parentElement?.querySelector('[aria-label="Légende de la carte"]');
    if (legend) observer.observe(legend);
    return () => {
      active = false;
      clearTimeout(resizeTimer);
      observer.disconnect();
      map.off("moveend", update);
      map.off("resize", invalidate);
    };
  }, [map]);

  useLayoutEffect(() => {
    if (map.getZoom() < 18) {
      // Layout measurement must update grouping before the browser paints the pins.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setGroups([]);
      return;
    }
    // Measure the actual HTML labels in the map's font context, including prices.
    // A detached-from-layout probe avoids depending on currently grouped markers.
    const probe = document.createElement("div");
    probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none;left:-10000px;top:0;width:max-content";
    probe.setAttribute("aria-hidden", "true");
    map.getContainer().appendChild(probe);
    const sizes = sizeCache.current;
    if (sizes.size > 2000) sizes.clear();
    const boxes = stations.map((station) => {
      const html = getHtml(station);
      let size = sizes.get(html);
      if (!size) {
        probe.innerHTML = html;
        const card = probe.querySelector<HTMLElement>(".irve-point-card")!;
        const rect = card.getBoundingClientRect();
        // Reserve selection scaling, the pointer and stroke, even before selection.
        size = { width: rect.width * 1.08 + 6, height: (rect.height + 12) * 1.08 + 6 };
        sizes.set(html, size);
      }
      const point = map.latLngToContainerPoint([station.lat, station.lng]);
      return { id: station.station_key, x: point.x, y: point.y, ...size };
    });
    probe.remove();
    setGroups(groupOverlappingMarkers(boxes));
  }, [map, stations, getHtml, revision]);
  return groups;
}
