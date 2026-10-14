import { loadLocalTariffFiles } from "./load-local-files";
import { loadOpenDataTariffs } from "./load-opendata";
import type { IndexedTariff } from "./types";

function getVersionKey(tariff: IndexedTariff) {
  const raw = tariff.parsed;
  const identity = raw?.country_code && raw.party_id && raw.id
    ? [raw.country_code, raw.party_id, raw.id]
    : [tariff.original_id ?? tariff.id];
  const updated = raw?.last_updated ?? tariff.original_last_updated;
  const normalizeDate = (value: string | null | undefined) => {
    if (!value) return null;
    const timestamp = Date.parse(value);
    return Number.isNaN(timestamp) ? value : new Date(timestamp).toISOString();
  };
  return JSON.stringify([identity, normalizeDate(updated), normalizeDate(tariff.start), normalizeDate(tariff.end)]);
}

export function combineTariffs(local: IndexedTariff[], production: IndexedTariff[]) {
  const merged = new Map<string, IndexedTariff>();
  // Production comes last so it supplies the content of an identical version.
  for (const tariff of [...local, ...production]) {
    const key = getVersionKey(tariff);
    const previous = merged.get(key);
    merged.set(key, {
      ...tariff,
      id_pdc_itinerance: Array.from(new Set([
        ...(previous?.id_pdc_itinerance ?? []),
        ...tariff.id_pdc_itinerance,
      ])),
    });
  }
  return Array.from(merged.values());
}

export async function loadCombinedTariffs(rootDir: string) {
  const [local, production] = await Promise.all([
    loadLocalTariffFiles(rootDir),
    loadOpenDataTariffs(),
  ]);
  return combineTariffs(local, production);
}
