import { streamOpenDataCsv } from "../sources/opendata";
import { indexConsolidatedTariffs } from "./load-consolidated";
import type { IndexedTariff } from "./types";

export async function loadOpenDataTariffs() {
  const tariffs: IndexedTariff[] = [];
  for await (const row of streamOpenDataCsv("tariffs")) {
    tariffs.push(...indexConsolidatedTariffs([row]));
  }
  return tariffs;
}
