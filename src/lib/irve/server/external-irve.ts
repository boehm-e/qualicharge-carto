import "server-only";
import { gzipSync } from "node:zlib";
import { getCachedIRVEPointsResponse } from "./points-cache";
import { consolidateStation } from "./stations/consolidate";
import { ExternalIndexBuilder, normalizeExternalRow } from "./external-irve-index";
import { downloadPanSnapshot, PAN_BLOCK_SIZE, readPanBlock } from "./pan-snapshot";

type Primary = Awaited<ReturnType<typeof getCachedIRVEPointsResponse>>;
async function buildDataset(blocks: Buffer[], primary: Primary) {
  const known = new Set<string>();
  for (const station of primary.stationsByKey.values()) {
    for (const pdc of station.pdcs) if (pdc.id_pdc_itinerance) known.add(pdc.id_pdc_itinerance.trim().toUpperCase());
  }
  const builder = new ExternalIndexBuilder(known, primary.applicableTariffs);
  let index = 0;
  for (const block of blocks) {
    for (const row of await readPanBlock(block)) builder.add(row, "incomplete", index++);
  }
  const dataset = builder.finish();
  const gzip = gzipSync(JSON.stringify({ stations: dataset.stations, total: dataset.stations.length, counts: dataset.counts }), { level: 4 });
  return { ...dataset, gzip, blocks, tariffs: primary.applicableTariffs, primaryLoadedAt: primary.loadedAt };
}

type Dataset = Awaited<ReturnType<typeof buildDataset>>;
type Cache = { dataset?: Dataset; loading?: Promise<Dataset>; nextDownload: number; retryAfter: number; error?: unknown };
const scope = globalThis as typeof globalThis & { __deduplicatedPanIRVE?: Cache };
const cache = scope.__deduplicatedPanIRVE ??= { nextDownload: 0, retryAfter: 0 };

export async function getExternalDataset(wait = true) {
  // On a cold start, the PAN download can run while QualiCharge is loading.
  const cachedPrimary = cache.dataset ? await getCachedIRVEPointsResponse() : undefined;
  const now = Date.now();
  if (!cache.loading && now >= cache.retryAfter && (!cache.dataset || now >= cache.nextDownload || cache.dataset.primaryLoadedAt !== cachedPrimary?.loadedAt)) {
    cache.loading = (async () => {
      const download = !cache.dataset || now >= cache.nextDownload;
      const [blocks, primary] = await Promise.all([
        download ? downloadPanSnapshot() : cache.dataset!.blocks,
        cachedPrimary ?? getCachedIRVEPointsResponse(),
      ]);
      const dataset = await buildDataset(blocks, primary);
      if (download) cache.nextDownload = Date.now() + 24 * 60 * 60_000;
      cache.dataset = dataset;
      return dataset;
    })().catch(error => {
      cache.error = error;
      cache.retryAfter = Date.now() + 60_000;
      console.error("Actualisation PAN impossible", error);
      throw error;
    }).finally(() => { cache.loading = undefined; });
    void cache.loading.catch(() => {});
  }
  if (cache.dataset) return cache.dataset;
  if (!cache.loading) throw cache.error;
  return wait ? cache.loading : null;
}

export async function getExternalStation(stationKey: string) {
  const dataset = await getExternalDataset();
  const entry = dataset?.index.get(stationKey);
  if (!dataset || !entry) return null;
  const pdcs = [];
  let current = -1;
  let rows: Awaited<ReturnType<typeof readPanBlock>> = [];
  for (const index of entry.rows) {
    const block = Math.floor(index / PAN_BLOCK_SIZE);
    if (block !== current) {
      rows = await readPanBlock(dataset.blocks[block]);
      current = block;
    }
    pdcs.push(normalizeExternalRow(rows[index % PAN_BLOCK_SIZE], dataset.tariffs));
  }
  const station = consolidateStation(pdcs, new Date());
  return station ? { ...station, data_quality: entry.quality, missing_fields: dataset.stations.find(s => s.station_key === stationKey)?.missing_fields } : null;
}
