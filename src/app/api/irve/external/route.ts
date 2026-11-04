import { getExternalDataset } from "@/lib/irve/server/external-irve";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { stations, counts, gzip } = await getExternalDataset();
    const headers = { "Cache-Control": "no-store", "Vary": "Accept-Encoding", "Content-Type": "application/json; charset=utf-8" };
    if (request.headers.get("accept-encoding")?.includes("gzip")) {
      return new Response(new Uint8Array(gzip), { headers: { ...headers, "Content-Encoding": "gzip" } });
    }
    return Response.json({ stations, total: stations.length, counts }, { headers });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Impossible de charger les données externes." }, { status: 503 });
  }
}
