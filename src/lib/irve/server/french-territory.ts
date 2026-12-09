import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";

type Ring = [longitude: number, latitude: number][];
type Geometry = { type: "Polygon"; coordinates: Ring[] } | { type: "MultiPolygon"; coordinates: Ring[][] };

// French regions and overseas territories, see data/geography/README.md.
const CONTOURS_PATH = "data/geography/france-regions-2026-50m.geojson.gz";

// The contours hold ~175 000 edges, so they are indexed by latitude band: a lookup only
// reads the edges crossing the band of the point instead of every edge.
const BAND_DEGREES = 0.1;
const EDGE_SIZE = 5;
// Band number -> flat list of edges (polygon, x1, y1, x2, y2), grouped by polygon.
type Bands = Map<number, number[]>;

let bands: Bands | undefined;

const bandOf = (latitude: number) => Math.floor(latitude / BAND_DEGREES);

function loadBands(): Bands {
  const file = gunzipSync(readFileSync(join(process.cwd(), CONTOURS_PATH))).toString();
  const { features } = JSON.parse(file) as { features: { geometry: Geometry }[] };
  // A polygon is an outer ring followed by its holes.
  const polygons = features.flatMap(({ geometry }) =>
    geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates,
  );

  const index: Bands = new Map();
  polygons.forEach((rings, polygon) => {
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) {
        const [x1, y1] = ring[i - 1];
        const [x2, y2] = ring[i];
        for (let band = bandOf(Math.min(y1, y2)); band <= bandOf(Math.max(y1, y2)); band++) {
          let edges = index.get(band);
          if (!edges) index.set(band, (edges = []));
          edges.push(polygon, x1, y1, x2, y2);
        }
      }
    }
  });
  return index;
}

export function isInFrenchTerritory(longitude: number, latitude: number) {
  // Loaded on first use. A missing or corrupt file throws, so a refresh fails
  // instead of silently letting foreign stations through.
  bands ??= loadBands();
  const edges = bands.get(bandOf(latitude));
  if (!edges) return false;

  // Even-odd ray casting, one polygon at a time: a point is inside a polygon when a ray
  // crosses its edges an odd number of times (crossing a hole flips it back to outside).
  let polygon = -1;
  let inside = false;
  for (let i = 0; i < edges.length; i += EDGE_SIZE) {
    if (edges[i] !== polygon) {
      if (inside) return true;
      polygon = edges[i];
    }
    const x1 = edges[i + 1], y1 = edges[i + 2], x2 = edges[i + 3], y2 = edges[i + 4];
    if (y1 > latitude !== y2 > latitude && longitude < ((x2 - x1) * (latitude - y1)) / (y2 - y1) + x1) {
      inside = !inside;
    }
  }
  return inside;
}

/** Parses a `coordonneesXY` value ("[longitude, latitude]"); null when unusable. */
export function parseCoordinates(value: string): [longitude: number, latitude: number] | null {
  let coordinates: unknown;
  try {
    coordinates = JSON.parse(value);
  } catch {
    return null;
  }
  if (!Array.isArray(coordinates) || coordinates.length !== 2) return null;
  if (!coordinates.every((v) => typeof v === "number" || (typeof v === "string" && v.trim() !== ""))) return null;

  const [longitude, latitude] = coordinates.map(Number);
  const valid = Number.isFinite(longitude) && Number.isFinite(latitude) && Math.abs(longitude) <= 180 && Math.abs(latitude) <= 90;
  return valid ? [longitude, latitude] : null;
}

export type PdcLocation = "inside" | "outside" | "invalid";

export function locatePdc(coordonneesXY: string): PdcLocation {
  const coordinates = parseCoordinates(coordonneesXY);
  if (!coordinates) return "invalid";
  return isInFrenchTerritory(...coordinates) ? "inside" : "outside";
}
