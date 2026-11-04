import "server-only";

import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { parquetMetadataAsync, parquetReadObjects, type AsyncBuffer } from "hyparquet";
import { compressors } from "hyparquet-compressors";
import type { QualichargeEVSEConsolidated } from "@/types/irve";
import type { IRVEMapStation } from "@/types/irve-runtime";
import type { ExternalDataQuality } from "@/lib/irve/dataQuality";
import { getCachedIRVEPointsResponse } from "./points-cache";
import { consolidateStation } from "./stations/consolidate";
import { EXTERNAL_MAP_COLUMNS, ExternalIndexBuilder, normalizeExternalRow, type ExternalSourceRow } from "./external-irve-index";
import type { ApplicableTariffsByPdc } from "./tariffs/types";

const SOURCES: Array<{ quality: ExternalDataQuality; filename: string }> = [
  { quality: "externe", filename: "IRVE_hors_qualicharge.parquet" },
  { quality: "incomplete", filename: "IRVE_hors_qualicharge_non_integre.parquet" },
];

async function loadExternalDataset(primaryPdcIds: Set<string>, paths: string[], tariffs: ApplicableTariffsByPdc) {
  const builder = new ExternalIndexBuilder(primaryPdcIds, tariffs);
  const files = new Map<ExternalDataQuality, AsyncBuffer>();
  for (const [sourceIndex, { quality }] of SOURCES.entries()) {
    const bytes = await readFile(paths[sourceIndex]);
    const file: AsyncBuffer = {
      byteLength: bytes.byteLength,
      slice: (start, end) => bytes.buffer.slice(bytes.byteOffset + start, bytes.byteOffset + (end ?? bytes.byteLength)),
    };
    files.set(quality, file);
    const metadata = await parquetMetadataAsync(file);
    let start = 0;
    // Read row groups sequentially, keeping only map summaries and row indexes.
    // Full external station/PDC objects are reconstructed only when a panel opens.
    for (const group of metadata.row_groups) {
      const end = start + Number(group.num_rows);
      const columns = EXTERNAL_MAP_COLUMNS.filter((name) => metadata.schema.some((field) => field.name === name));
      const rows = await parquetReadObjects({ file, metadata, compressors, columns, rowStart: start, rowEnd: end });
      for (let i = 0; i < rows.length; i++) builder.add(rows[i], quality, start + i);
      start = end;
    }
  }
  const dataset = builder.finish();
  const gzip = gzipSync(JSON.stringify({ stations: dataset.stations, total: dataset.stations.length, counts: dataset.counts }), { level: 4 });
  return { ...dataset, files, gzip, tariffs };
}

type ExternalDataset = Awaited<ReturnType<typeof loadExternalDataset>>;
const externalGlobal = globalThis as typeof globalThis & {
  __externalIRVE?: { key?: string; loading?: Promise<ExternalDataset>; dataset?: ExternalDataset };
};
const cache = (externalGlobal.__externalIRVE ??= {});

export async function getExternalDataset() {
  if (cache.loading) return cache.loading;
  const root = resolve(process.env.IRVE_EXTERNAL_DATA_DIR?.trim() || "data/external-irve");
  const paths = SOURCES.map(({ filename }) => resolve(root, filename));
  const stats = await Promise.all(paths.map((path) => stat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") throw new Error("Fichiers IRVE externes introuvables. Configurez IRVE_EXTERNAL_DATA_DIR avec le dossier contenant les deux Parquets.");
    throw error;
  })));
  const primary = await getCachedIRVEPointsResponse();
  const primaryPdcIds = new Set<string>();
  for (const station of primary.stationsByKey.values()) {
    for (const pdc of station.pdcs) if (pdc.id_pdc_itinerance) primaryPdcIds.add(pdc.id_pdc_itinerance.trim().toUpperCase());
  }
  const membership = createHash("sha256").update([...primaryPdcIds].sort().join("\n")).digest("hex");
  const key = JSON.stringify([root, stats.map(({ mtimeMs, size }) => [mtimeMs, size]), membership, primary.loadedAt]);
  if (cache.key === key && cache.dataset) return cache.dataset;
  // Check again after asynchronous stat/primary-cache reads to deduplicate callers.
  if (cache.loading) return cache.loading;
  cache.loading = loadExternalDataset(primaryPdcIds, paths, primary.applicableTariffs).then((dataset) => {
    cache.key = key;
    cache.dataset = dataset;
    return dataset;
  }).finally(() => { cache.loading = undefined; });
  return cache.loading;
}

export async function getExternalStation(stationKey: string): Promise<QualichargeEVSEConsolidated | null> {
  const dataset = await getExternalDataset();
  const entry = dataset.index.get(stationKey);
  if (!entry) return null;
  const file = dataset.files.get(entry.quality)!;
  const pdcs = [];
  // Most station rows are adjacent. Coalesce those reads without scanning the file.
  const ranges: Array<[number, number]> = [];
  for (const rowIndex of entry.rows) {
    const last = ranges.at(-1);
    if (last && last[1] === rowIndex) last[1]++;
    else ranges.push([rowIndex, rowIndex + 1]);
  }
  for (const [rowStart, rowEnd] of ranges) {
    const rows = await parquetReadObjects({ file, compressors, rowStart, rowEnd });
    pdcs.push(...rows.map((row) => normalizeExternalRow(row as ExternalSourceRow, dataset.tariffs)));
  }
  const station = consolidateStation(pdcs, new Date());
  return station ? { ...station, data_quality: entry.quality, missing_fields: dataset.stations.find((s: IRVEMapStation) => s.station_key === stationKey)?.missing_fields } : null;
}
