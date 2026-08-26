import { afterEach, describe, expect, it, vi } from "vitest";

const { loadIRVEDatasetMock } = vi.hoisted(() => ({
  loadIRVEDatasetMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/irve/server/dataset", () => ({
  loadIRVEDataset: loadIRVEDatasetMock,
}));

type CacheGlobal = typeof globalThis & {
  __irvePointsCache?: {
    timer?: ReturnType<typeof setInterval>;
  };
};

function clearGlobalCache() {
  const cacheGlobal = globalThis as CacheGlobal;
  if (cacheGlobal.__irvePointsCache?.timer) {
    clearInterval(cacheGlobal.__irvePointsCache.timer);
  }
  delete cacheGlobal.__irvePointsCache;
}

afterEach(() => {
  clearGlobalCache();
  delete process.env.PARQUET_REFRESH_INTERVAL_SECONDS;
  vi.restoreAllMocks();
  vi.resetModules();
});

describe("getCachedIRVEPointsResponse", () => {
  it("returns stale data immediately while refreshing it in the background", async () => {
    process.env.PARQUET_REFRESH_INTERVAL_SECONDS = "1";
    let now = 1_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    loadIRVEDatasetMock.mockResolvedValueOnce({
      stations: [],
      stationsByKey: new Map(),
    });

    const { getCachedIRVEPointsResponse } = await import("./points-cache");
    const initialResponse = await getCachedIRVEPointsResponse();

    let finishRefresh: ((value: { stations: []; stationsByKey: Map<string, never> }) => void) | undefined;
    const pendingRefresh = new Promise<{ stations: []; stationsByKey: Map<string, never> }>((resolve) => {
      finishRefresh = resolve;
    });
    loadIRVEDatasetMock.mockReturnValueOnce(pendingRefresh);
    now = 2_001;

    const staleResponse = await getCachedIRVEPointsResponse();

    expect(staleResponse).toBe(initialResponse);
    expect(loadIRVEDatasetMock).toHaveBeenCalledTimes(2);

    finishRefresh?.({ stations: [], stationsByKey: new Map<string, never>() });
    await pendingRefresh;
  });
});
