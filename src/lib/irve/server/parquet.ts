import { readFile } from "node:fs/promises";

import type { AsyncBuffer } from "hyparquet";
import { asyncBufferFromUrl, parquetMetadataAsync, parquetReadObjects } from "hyparquet";
import { compressors } from "hyparquet-compressors";

import { cacheOptions } from "./config";
import { withIRVESourceErrorLogging } from "./source-observability";

async function asyncBufferFromLocalFile(path: string): Promise<AsyncBuffer> {
  const buffer = await readFile(path);

  return {
    byteLength: buffer.byteLength,
    slice(start, end) {
      return buffer.buffer.slice(buffer.byteOffset + start, buffer.byteOffset + (end ?? buffer.byteLength));
    },
  };
}

export async function readRemoteParquetBuffer(url: string): Promise<AsyncBuffer> {
  const remoteFile = await withIRVESourceErrorLogging("static-parquet", url, () =>
    asyncBufferFromUrl({ url, requestInit: cacheOptions })
  );

  return {
    byteLength: remoteFile.byteLength,
    slice(start, end) {
      return withIRVESourceErrorLogging("static-parquet", url, () => remoteFile.slice(start, end));
    },
  };
}

export async function readParquetRows<T>(file: AsyncBuffer) {
  return (await parquetReadObjects({ file, compressors })) as T[];
}

export async function readLocalParquetRows<T>(path: string) {
  return readParquetRows<T>(await asyncBufferFromLocalFile(path));
}

export async function readParquetRowBatch<T>(file: AsyncBuffer, rowStart: number, rowEnd: number) {
  return (await parquetReadObjects({ file, compressors, rowStart, rowEnd })) as T[];
}

export async function getParquetRowCount(file: AsyncBuffer) {
  const metadata = await parquetMetadataAsync(file);
  return Number(metadata.num_rows);
}
