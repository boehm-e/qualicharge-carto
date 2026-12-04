import { afterEach, describe, expect, it, vi } from "vitest";

import { withIRVESourceErrorLogging } from "./source-observability";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("withIRVESourceErrorLogging", () => {
  it("logs the source, URL, duration and network error code before rethrowing", async () => {
    vi.spyOn(Date, "now").mockReturnValueOnce(1_000).mockReturnValueOnce(1_250);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const cause = Object.assign(new Error("connection timed out"), { code: "ETIMEDOUT" });
    const error = new TypeError("fetch failed", { cause });

    await expect(
      withIRVESourceErrorLogging("dynamic-metadata", "https://www.data.gouv.fr/example", async () => {
        throw error;
      })
    ).rejects.toBe(error);

    expect(consoleError).toHaveBeenCalledOnce();
    expect(JSON.parse(String(consoleError.mock.calls[0]?.[0]))).toEqual({
      event: "irve_source_load_failed",
      source: "dynamic-metadata",
      url: "https://www.data.gouv.fr/example",
      duration_ms: 250,
      error: "fetch failed",
      error_code: "ETIMEDOUT",
    });
  });

  it("does not log successful source requests", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(
      withIRVESourceErrorLogging("static-parquet", "https://example.test/static.parquet", async () => "ok")
    ).resolves.toBe("ok");
    expect(consoleError).not.toHaveBeenCalled();
  });
});
