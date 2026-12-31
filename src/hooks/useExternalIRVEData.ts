"use client";

import { useCallback, useEffect, useState } from "react";
import { withBasePath } from "@/lib/base-path";
import type { IRVEMapStation } from "@/types/irve-runtime";

export function useExternalIRVEData() {
  const [stations, setStations] = useState<IRVEMapStation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (stations !== null) return;
    const controller = new AbortController();
    // React may run setup and cleanup together in development. Only start the
    // request once the subscription survives that first cleanup.
    queueMicrotask(async () => {
      if (controller.signal.aborted) return;
      try {
        const response = await fetch(withBasePath("/api/irve/external/"), { signal: controller.signal });
        const data = await response.json();
        if (!response.ok || data.error) throw new Error(data.error || `Erreur HTTP ${response.status}`);
        if (!controller.signal.aborted) { setStations(data.stations); setError(null); }
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Chargement impossible.");
      }
    });
    return () => controller.abort();
  }, [stations, attempt]);

  const retry = useCallback(() => { setError(null); setAttempt((value) => value + 1); }, []);
  const isLoading = stations === null && error === null;
  return { stations, error, isLoading, isRetrying: isLoading && attempt > 0, retry };
}
