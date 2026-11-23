import "server-only";
import { promisify } from "node:util";
import { gzip, gunzip } from "node:zlib";
import { parseCsvRecordStream } from "./csv";
import type { ExternalSourceRow } from "./external-irve-index";

const compress = promisify(gzip);
const decompress = promisify(gunzip);
export const PAN_BLOCK_SIZE = 256;
const PAN_CSV_URL = "https://proxy.transport.data.gouv.fr/resource/consolidation-transport-irve-statique";
const REQUIRED = ["id_station_itinerance", "id_pdc_itinerance", "coordonneesXY", "datagouv_dataset_id", "datagouv_organization_or_owner"];

export async function readPanBlock(block: Buffer): Promise<ExternalSourceRow[]> {
  return JSON.parse((await decompress(block)).toString());
}

export async function downloadPanSnapshot() {
  const seen = new Set<string>();
  const blocks: Buffer[] = [];
  let batch: Record<string, string>[] = [];
  async function flush() {
    blocks.push(await compress(JSON.stringify(batch), { level: 1 }));
    batch = [];
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20 * 60_000);
  try {
    const response = await fetch(PAN_CSV_URL, { cache: "no-store", signal: controller.signal });
    if (!response.ok || !response.body) throw new Error(`PAN HTTP ${response.status}`);
    let validated = false;
    for await (const row of parseCsvRecordStream(response.body)) {
      if (!validated) {
        if (!REQUIRED.every((key) => Object.hasOwn(row, key))) throw new Error("Schéma CSV du PAN inattendu.");
        validated = true;
      }
      const owner = row.datagouv_organization_or_owner.trim().toLowerCase();
      const key = row.id_pdc_itinerance.trim().toUpperCase();
      if (!owner || owner === "qualicharge" || row.datagouv_dataset_id.trim() === "6818bce2d9af175f6e01a1b2" || row.soft_deleted_at) continue;
      if (!key || /^NON CONCERN[ÉE]$/.test(key) || seen.has(key)) continue;
      seen.add(key);
      delete row.tarification;
      batch.push(row);
      if (batch.length === PAN_BLOCK_SIZE) await flush();
    }
    if (!validated || !seen.size) throw new Error("Export PAN vide.");
  } finally {
    clearTimeout(timeout);
    controller.abort();
  }
  if (batch.length) await flush();
  return blocks;
}
