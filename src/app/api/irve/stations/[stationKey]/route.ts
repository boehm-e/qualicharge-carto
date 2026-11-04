import { getCachedIRVEStation } from "@/lib/irve/server/points-cache";
import { jsonReplacer } from "@/lib/json";
import { getExternalStation } from "@/lib/irve/server/external-irve";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: RouteContext<"/api/irve/stations/[stationKey]">) {
  const { stationKey } = await context.params;
  // Next.js already decodes route params. Some non-conformant IDs contain '%'.
  const key = stationKey;
  let station;
  if (key.startsWith("external:")) {
    try { station = await getExternalStation(key); }
    catch (error) {
      return Response.json({ error: error instanceof Error ? error.message : "Données externes indisponibles." }, { status: 503 });
    }
  } else {
    station = await getCachedIRVEStation(key);
  }

  if (!station) {
    return Response.json({ error: "Station not found" }, { status: 404 });
  }

  return new Response(JSON.stringify(station, jsonReplacer), {
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}
