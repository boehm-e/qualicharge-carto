export interface MarkerBox {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Connected components of overlapping screen-space marker bounds (tip anchored). */
export function groupOverlappingMarkers(markers: MarkerBox[]): MarkerBox[][] {
  const parents = markers.map((_, i) => i);
  const root = (i: number): number => {
    while (parents[i] !== i) {
      parents[i] = parents[parents[i]];
      i = parents[i];
    }
    return i;
  };
  // Sweep along x; only nearby rectangles need a precise intersection check.
  const ordered = markers.map((box, i) => ({ box, i })).sort(
    (a, b) => a.box.x - a.box.width / 2 - (b.box.x - b.box.width / 2),
  );
  let active: typeof ordered = [];
  for (const item of ordered) {
    const left = item.box.x - item.box.width / 2;
    active = active.filter(({ box }) => box.x + box.width / 2 + 8 >= left);
    for (const other of active) {
      if (item.box.y + 8 >= other.box.y - other.box.height &&
          other.box.y + 8 >= item.box.y - item.box.height) {
        parents[root(item.i)] = root(other.i);
      }
    }
    active.push(item);
  }
  const groups = new Map<number, MarkerBox[]>();
  markers.forEach((box, i) => {
    const key = root(i);
    const group = groups.get(key) ?? [];
    group.push(box);
    groups.set(key, group);
  });
  return [...groups.values()].filter((group) => group.length > 1)
    .map((group) => group.sort((a, b) => a.id.localeCompare(b.id)));
}

export interface ScreenBounds { left: number; top: number; right: number; bottom: number }

/** Fit an expanded group inside the usable map, with pagination on small screens. */
export function layoutSpiderMarkers(boxes: MarkerBox[], bounds: ScreenBounds, page = 0) {
  const width = Math.max(...boxes.map((box) => box.width)) + 12;
  const height = Math.max(...boxes.map((box) => box.height)) + 12;
  const columns = Math.max(1, Math.floor((bounds.right - bounds.left) / width));
  const rows = Math.max(1, Math.floor((bounds.bottom - bounds.top) / height));
  const perPage = columns * rows;
  const pages = Math.ceil(boxes.length / perPage);
  const currentPage = Math.min(page, pages - 1);
  const visible = boxes.slice(currentPage * perPage, (currentPage + 1) * perPage);
  const center = {
    x: boxes.reduce((sum, box) => sum + box.x, 0) / boxes.length,
    y: boxes.reduce((sum, box) => sum + box.y, 0) / boxes.length,
  };
  // Rotate the fan to avoid the tall cross layout. Solve the smallest radius
  // that keeps each pair of rectangular pins apart, using their actual sizes.
  const angles = visible.map((_, i) => -Math.PI / 2 + Math.PI / visible.length + i * 2 * Math.PI / visible.length);
  let radius = 0;
  if (visible.length <= 8) {
    for (let i = 0; i < angles.length; i++) {
      for (let j = i + 1; j < angles.length; j++) {
        const dx = Math.abs(Math.cos(angles[i]) - Math.cos(angles[j]));
        const dy = Math.abs(Math.sin(angles[i]) - Math.sin(angles[j]));
        radius = Math.max(radius, Math.min(1 / dx, 1 / dy));
      }
    }
  }
  const ringFits = visible.length <= 8 && width * (radius * 2 + 1) <= bounds.right - bounds.left &&
    height * (radius * 2 + 1) <= bounds.bottom - bounds.top;
  const gridColumns = Math.min(columns, Math.max(Math.ceil(Math.sqrt(visible.length)), Math.ceil(visible.length / rows)));
  const offsets = visible.map((box, i) => {
    const angle = angles[i];
    return { ...box,
      x: ringFits ? Math.cos(angle) * radius * width : (i % gridColumns) * width,
      y: ringFits ? Math.sin(angle) * radius * height : Math.floor(i / gridColumns) * height,
    };
  });
  const left = Math.min(...offsets.map((box) => box.x - box.width / 2));
  const right = Math.max(...offsets.map((box) => box.x + box.width / 2));
  const top = Math.min(...offsets.map((box) => box.y - box.height));
  const bottom = Math.max(...offsets.map((box) => box.y));
  const x = Math.max(bounds.left - left, Math.min(center.x - (left + right) / 2, bounds.right - right));
  const y = Math.max(bounds.top - top, Math.min(center.y - (top + bottom) / 2, bounds.bottom - bottom));
  return { positions: offsets.map((box) => ({ ...box, x: box.x + x, y: box.y + y })), pages, page: currentPage };
}
