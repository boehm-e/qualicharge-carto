import {
  cacheOptions,
  DATA_GOUV_DATASET_SLUG,
  DYNAMIC_PARQUET_RESOURCE_ID,
  STATIC_PARQUET_RESOURCE_ID,
} from "./config";
import { withIRVESourceErrorLogging } from "./source-observability";

type DataGouvResource = {
  latest?: unknown;
  extras?: Record<string, unknown>;
};

function getDataGouvResourceUrl(resourceId: string) {
  return `https://www.data.gouv.fr/api/1/datasets/${DATA_GOUV_DATASET_SLUG}/resources/${resourceId}/`;
}

async function getDataGouvResource(resourceId: string) {
  const response = await fetch(getDataGouvResourceUrl(resourceId), cacheOptions);

  if (!response.ok) {
    throw new Error(`Unable to resolve data.gouv.fr resource ${resourceId}: HTTP ${response.status}`);
  }

  return (await response.json()) as DataGouvResource;
}

export async function getStaticParquetUrl() {
  const apiUrl = getDataGouvResourceUrl(STATIC_PARQUET_RESOURCE_ID);

  return withIRVESourceErrorLogging("static-metadata", apiUrl, async () => {
    const resource = await getDataGouvResource(STATIC_PARQUET_RESOURCE_ID);
    const parquetUrl = resource.extras?.["analysis:parsing:parquet_url"];
    if (typeof parquetUrl === "string" && parquetUrl.length > 0) {
      return parquetUrl;
    }

    throw new Error(
      `Unable to resolve data.gouv.fr parquet resource ${STATIC_PARQUET_RESOURCE_ID}: missing analysis:parsing:parquet_url`
    );
  });
}

export async function getDynamicCsvUrl() {
  const apiUrl = getDataGouvResourceUrl(DYNAMIC_PARQUET_RESOURCE_ID);

  return withIRVESourceErrorLogging("dynamic-metadata", apiUrl, async () => {
    const resource = await getDataGouvResource(DYNAMIC_PARQUET_RESOURCE_ID);
    if (typeof resource.latest === "string" && resource.latest.length > 0) {
      return resource.latest;
    }

    throw new Error(`Unable to resolve data.gouv.fr dynamic resource ${DYNAMIC_PARQUET_RESOURCE_ID}: missing latest URL`);
  });
}
