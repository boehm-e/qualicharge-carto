import "server-only";

import { createHash } from "node:crypto";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

import { loadIRVEDataset } from "@/lib/irve/server/dataset";
import { jsonReplacer } from "@/lib/json";
import type { QualichargeEVSEConsolidated } from "@/types/irve";
import type { IRVEPointsPayload } from "@/types/irve-runtime";
import type { ApplicableTariffsByPdc } from "./tariffs/types";

const DEFAULT_REFRESH_INTERVAL_SECONDS = 300;

interface CachedResponse {
  body: string;
  brotliBody: ArrayBuffer;
  etag: string;
  gzipBody: ArrayBuffer;
  loadedAt: number;
  total: number;
  stationsByKey: Map<string, QualichargeEVSEConsolidated>;
  applicableTariffs: ApplicableTariffsByPdc;
}

interface IRVEPointsCacheState {
  response?: CachedResponse;
  refreshPromise?: Promise<CachedResponse>;
  timer?: ReturnType<typeof setInterval>;
  lastRefreshAttemptAt?: number;
  lastRefreshError?: unknown;
}

const globalCache = globalThis as typeof globalThis & {
  __irvePointsCache?: IRVEPointsCacheState;
};

// In development, a timer kept across hot reloads would keep calling the old dataset loader.
if (process.env.NODE_ENV === "development" && globalCache.__irvePointsCache) {
  clearInterval(globalCache.__irvePointsCache.timer);
  delete globalCache.__irvePointsCache;
}

const state = (globalCache.__irvePointsCache ??= {});

function toArrayBuffer(buffer: Buffer): ArrayBuffer {
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
}

export function getIRVEPointsRefreshIntervalSeconds() {
  const parsed = Number(process.env.IRVE_REFRESH_INTERVAL_SECONDS);

  return Number.isInteger(parsed) && parsed > 0 ? parsed : DEFAULT_REFRESH_INTERVAL_SECONDS;
}

function getRefreshIntervalMs() {
  return getIRVEPointsRefreshIntervalSeconds() * 1000;
}

function createPointsETag(stations: IRVEPointsPayload["stations"], total: number) {
  const hash = createHash("sha256")
    .update(JSON.stringify({ stations, total }, jsonReplacer))
    .digest("base64url");

  return `W/"irve-points-${hash}"`;
}

async function refreshCache() {
  if (state.refreshPromise) {
    return state.refreshPromise;
  }

  if (state.lastRefreshAttemptAt != null && Date.now() - state.lastRefreshAttemptAt < getRefreshIntervalMs()) {
    if (state.response) return state.response;
    throw state.lastRefreshError;
  }

  state.lastRefreshAttemptAt = Date.now();
  state.refreshPromise = loadIRVEDataset()
    .then(({ stations, stationsByKey, applicableTariffs = new Map() }) => {
      const loadedAt = Date.now();
      const payload: IRVEPointsPayload = {
        stations,
        total: stations.length,
        updatedAt: new Date(loadedAt).toISOString(),
      };
      const body = JSON.stringify(payload, jsonReplacer);
      const response = {
        body,
        brotliBody: new ArrayBuffer(0),
        etag: createPointsETag(stations, stations.length),
        gzipBody: new ArrayBuffer(0),
        loadedAt,
        total: stations.length,
        stationsByKey,
        applicableTariffs,
      };
      response.brotliBody = toArrayBuffer(
        brotliCompressSync(response.body, {
          params: {
            [constants.BROTLI_PARAM_QUALITY]: 4,
          },
        })
      );
      response.gzipBody = toArrayBuffer(gzipSync(response.body));

      state.response = response;

      return response;
    })
    .catch((error: unknown) => {
      state.lastRefreshError = error;
      throw error;
    })
    .finally(() => {
      state.refreshPromise = undefined;
    });

  return state.refreshPromise;
}

function ensureRefreshTimer() {
  if (state.timer) {
    return;
  }

  state.timer = setInterval(() => {
    void refreshCache().catch((error: unknown) => {
      console.error("Failed to refresh IRVE points cache", error);
    });
  }, getRefreshIntervalMs());

  state.timer.unref?.();
}

export async function getCachedIRVEPointsResponse() {
  ensureRefreshTimer();

  if (!state.response) {
    return refreshCache();
  }

  if (Date.now() - state.response.loadedAt >= getRefreshIntervalMs()) {
    void refreshCache().catch((error: unknown) => {
      console.error("Failed to refresh stale IRVE points cache", error);
    });
  }

  return state.response;
}

export async function getCachedIRVEStation(stationKey: string) {
  const cached = await getCachedIRVEPointsResponse();

  return cached.stationsByKey.get(stationKey) ?? null;
}
