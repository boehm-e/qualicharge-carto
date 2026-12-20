import { getCachedIRVEPointsResponse, getIRVEPointsRefreshIntervalSeconds } from "@/lib/irve/server/points-cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getCacheAgeSeconds(loadedAt: number) {
  return Math.max(0, Math.floor((Date.now() - loadedAt) / 1000));
}

function getSharedMaxAgeSeconds(loadedAt: number) {
  return Math.max(0, getIRVEPointsRefreshIntervalSeconds() - getCacheAgeSeconds(loadedAt));
}

function matchesETag(ifNoneMatch: string | null, etag: string) {
  return ifNoneMatch?.split(",").some((value) => value.trim() === etag || value.trim() === "*") ?? false;
}

async function getIRVEPointsResponseContext(request: Request) {
  const cached = await getCachedIRVEPointsResponse();
  const cacheAgeSeconds = getCacheAgeSeconds(cached.loadedAt);
  const sharedMaxAgeSeconds = getSharedMaxAgeSeconds(cached.loadedAt);
  const headers = {
    "Cache-Control": `public, max-age=0, s-maxage=${sharedMaxAgeSeconds}, must-revalidate`,
    "CDN-Cache-Control": `public, max-age=${sharedMaxAgeSeconds}, must-revalidate`,
    "Content-Type": "application/json; charset=utf-8",
    ETag: cached.etag,
    "Last-Modified": new Date(cached.loadedAt).toUTCString(),
    Vary: "Accept-Encoding",
    "X-IRVE-Cache-Age": String(cacheAgeSeconds),
    "X-IRVE-Cache-TTL": String(sharedMaxAgeSeconds),
    "X-IRVE-Station-Count": String(cached.total),
  };
  // Next.js strips Content-Encoding from route responses and compresses the JSON itself.
  return {
    body: cached.body,
    headers,
    isNotModified: matchesETag(request.headers.get("if-none-match"), cached.etag),
  };
}

export async function HEAD(request: Request) {
  try {
    const context = await getIRVEPointsResponseContext(request);

    return new Response(null, {
      status: context.isNotModified ? 304 : 200,
      headers: context.headers,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load IRVE data";

    return Response.json({ error: message }, { status: 500 });
  }
}

export async function GET(request: Request) {
  try {
    const context = await getIRVEPointsResponseContext(request);

    if (context.isNotModified) {
      return new Response(null, {
        status: 304,
        headers: context.headers,
      });
    }

    return new Response(context.body, {
      headers: context.headers,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load IRVE data";

    return Response.json({ error: message }, { status: 500 });
  }
}
