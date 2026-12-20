import { getExternalDataset } from "@/lib/irve/server/external-irve";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Impossible de charger les données externes.";
}

export async function GET() {
  try {
    const dataset = await getExternalDataset(false);
    // Next.js handles HTTP compression for both streamed and cached JSON.
    const headers = {
      "Cache-Control": "no-store",
      Vary: "Accept-Encoding",
      "Content-Type": "application/json; charset=utf-8",
    };
    if (dataset) return new Response(dataset.body, { headers });

    // Leading JSON whitespace keeps a cold request active at the router.
    const pulse = Buffer.from(" ");
    let timer: ReturnType<typeof setInterval>;
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(pulse);
        timer = setInterval(() => controller.enqueue(pulse), 10_000);
        void getExternalDataset().then(ready => {
          if (!cancelled && ready) controller.enqueue(ready.body);
        }).catch(error => {
          if (cancelled) return;
          const message = JSON.stringify({ error: errorMessage(error) });
          controller.enqueue(Buffer.from(message));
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
