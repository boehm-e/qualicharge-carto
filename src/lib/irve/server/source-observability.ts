export type IRVESource = "dynamic-metadata" | "dynamic-csv" | "static-metadata" | "static-parquet";

type ErrorWithCode = {
  code?: unknown;
  cause?: unknown;
};

function getErrorCode(error: unknown) {
  if (!error || typeof error !== "object") {
    return undefined;
  }

  const directCode = (error as ErrorWithCode).code;
  if (typeof directCode === "string") {
    return directCode;
  }

  const cause = (error as ErrorWithCode).cause;
  if (cause && typeof cause === "object") {
    const causeCode = (cause as ErrorWithCode).code;
    if (typeof causeCode === "string") {
      return causeCode;
    }
  }

  return undefined;
}

export async function withIRVESourceErrorLogging<T>(
  source: IRVESource,
  url: string,
  operation: () => T | Promise<T>
) {
  const startedAt = Date.now();

  try {
    return await operation();
  } catch (error) {
    const errorCode = getErrorCode(error);
    const event = {
      event: "irve_source_load_failed",
      source,
      url,
      duration_ms: Math.max(0, Date.now() - startedAt),
      error: error instanceof Error ? error.message : String(error),
      ...(errorCode ? { error_code: errorCode } : {}),
    };

    console.error(JSON.stringify(event));
    throw error;
  }
}
