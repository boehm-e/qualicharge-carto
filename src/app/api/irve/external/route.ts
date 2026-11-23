import { gzipSync } from "node:zlib";
import { getExternalDataset } from "@/lib/irve/server/external-irve";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Dataset = NonNullable<Awaited<ReturnType<typeof getExternalDataset>>>;

function body(dataset: Dataset, gzip: boolean) {
  return gzip ? dataset.gzip : Buffer.from(JSON.stringify({
    stations: dataset.stations, total: dataset.stations.length, counts: dataset.counts,
  }));
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Impossible de charger les données externes.";
}

export async function GET(request: Request) {
  try {
    const dataset = await getExternalDataset(false);
    const gzip = request.headers.get("accept-encoding")?.includes("gzip") ?? false;
    const headers = {
      "Cache-Control": "no-store, no-transform", Vary: "Accept-Encoding", "Content-Type": "application/json; charset=utf-8",
      ...(gzip ? { "Content-Encoding": "gzip" } : {}),
    };
    if (dataset) return new Response(new Uint8Array(body(dataset, gzip)), { headers });

    // Leading JSON whitespace keeps a cold request active at the router. In gzip
    // mode each pulse is a complete member, followed by the cached gzip member.
    const pulse = gzip ? gzipSync(" ") : Buffer.from(" ");
    let timer: ReturnType<typeof setInterval>;
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(pulse);
        timer = setInterval(() => controller.enqueue(pulse), 10_000);
        void getExternalDataset().then(ready => {
          if (!cancelled && ready) controller.enqueue(body(ready, gzip));
        }).catch(error => {
          if (cancelled) return;
          const message = JSON.stringify({ error: errorMessage(error) });
          controller.enqueue(gzip ? gzipSync(message) : Buffer.from(message));
        }).finally(() => {
          clearInterval(timer);
          if (!cancelled) controller.close();
        });
      },
      cancel() {
        cancelled = true;
        clearInterval(timer);
      },
    });
    return new Response(stream, { headers });
  } catch (error) {
    return Response.json({ error: errorMessage(error) }, { status: 503 });
  }
}
