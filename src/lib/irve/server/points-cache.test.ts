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
  delete process.env.IRVE_REFRESH_INTERVAL_SECONDS;
  vi.useRealTimers();
  loadIRVEDatasetMock.mockReset();
  vi.restoreAllMocks();
  vi.resetModules();
});

describe("getCachedIRVEPointsResponse", () => {
  it("returns stale data immediately while refreshing it in the background", async () => {
    process.env.IRVE_REFRESH_INTERVAL_SECONDS = "1";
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


describe("refresh request limits", () => {
  it.each([undefined, "", "invalid", "0", "-1", "1oops", "1.5", "300"])("uses a 5-minute cycle with configuration %s", async (value) => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    if (value === undefined) delete process.env.IRVE_REFRESH_INTERVAL_SECONDS;
    else process.env.IRVE_REFRESH_INTERVAL_SECONDS = value;
    loadIRVEDatasetMock.mockResolvedValue({ stations: [], stationsByKey: new Map() });
    const { getCachedIRVEPointsResponse } = await import("./points-cache");
    await Promise.all(Array.from({ length: 10 }, () => getCachedIRVEPointsResponse()));
    expect(loadIRVEDatasetMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(299_999);
    await getCachedIRVEPointsResponse();
    expect(loadIRVEDatasetMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(loadIRVEDatasetMock).toHaveBeenCalledTimes(2);
  });

  it("retains stale data after a failed refresh and throttles retries", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    loadIRVEDatasetMock.mockResolvedValueOnce({ stations: [], stationsByKey: new Map() });
    const { getCachedIRVEPointsResponse } = await import("./points-cache");
    const initial = await getCachedIRVEPointsResponse();
    loadIRVEDatasetMock.mockRejectedValue(new Error("production unavailable"));
    await vi.advanceTimersByTimeAsync(300_000);
    for (let i = 0; i < 10; i++) expect(await getCachedIRVEPointsResponse()).toBe(initial);
    expect(loadIRVEDatasetMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(300_000);
    expect(loadIRVEDatasetMock).toHaveBeenCalledTimes(3);
  });

  it("throttles failed initial loads too", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    loadIRVEDatasetMock.mockRejectedValue(new Error("production unavailable"));
    const { getCachedIRVEPointsResponse } = await import("./points-cache");
    for (let i = 0; i < 10; i++) {
      await expect(getCachedIRVEPointsResponse()).rejects.toThrow("production unavailable");
    }
    expect(loadIRVEDatasetMock).toHaveBeenCalledTimes(1);
  });
});

describe("IRVE points HTTP response", () => {
  it.each(["gzip", "br", "gzip, deflate, br, zstd", "identity"])(
    "leaves compression to Next.js for %s and preserves conditional requests",
    async (encoding) => {
      loadIRVEDatasetMock.mockResolvedValue({ stations: [], stationsByKey: new Map() });
      const { GET, HEAD } = await import("@/app/api/irve/points/route");
      const url = "https://example.org/api/irve/points/";
      const headers = new Headers({ "Accept-Encoding": encoding });
      const response = await GET(new Request(url, { headers }));
      expect(response.status).toBe(200);
      expect(response.headers.has("Content-Encoding")).toBe(false);
      expect(await response.json()).toMatchObject({ stations: [], total: 0 });
      const etag = response.headers.get("ETag");
      expect(etag).toBeTruthy();
      headers.set("If-None-Match", etag!);
      expect((await GET(new Request(url, { headers }))).status).toBe(304);
      expect((await HEAD(new Request(url, { method: "HEAD", headers }))).status).toBe(304);
      expect(loadIRVEDatasetMock).toHaveBeenCalledTimes(1);
    }
  );
});
