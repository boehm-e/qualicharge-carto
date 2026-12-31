import "server-only";

import { getIRVESourceLoader } from "./sources";
import { isRecentDynamicStatus } from "@/lib/irve/dynamic-status";
import { consolidateStation, createMapStation, getDynamicSummary, getStationKey } from "./stations/consolidate";
import { getDynamicKey, loadDynamicRows } from "./stations/dynamic-rows";
import { isEfOnly, toStaticRow } from "./stations/static-row";
import { locatePdc } from "./french-territory";
import { loadApplicableTariffsSafely, toPublicTariff } from "./tariffs";
import type { QualichargeEVSEConsolidated, QualichargeEVSEPdc } from "@/types/irve";
import type { IRVEMapStation } from "@/types/irve-runtime";

function addPdcToStation(stationMap: Map<string, QualichargeEVSEPdc[]>, pdc: QualichargeEVSEPdc) {
  const stationKey = getStationKey(pdc.id_station_itinerance, pdc.id_pdc_itinerance);
  const stationPdcs = stationMap.get(stationKey);

  if (stationPdcs) {
    stationPdcs.push(pdc);
  } else {
    stationMap.set(stationKey, [pdc]);
  }
}

export async function loadIRVEDataset() {
  const now = new Date();
  const sourceLoader = getIRVESourceLoader();
  const [dynamicMap, applicableTariffs] = await Promise.all([
    loadDynamicRows(sourceLoader),
    loadApplicableTariffsSafely(now),
  ]);
  const stationMap = new Map<string, QualichargeEVSEPdc[]>();
  const excludedLocations = { invalid: 0, outside: 0 };

  for await (const row of sourceLoader.streamStaticRows()) {
    const staticRow = toStaticRow(row);
    if (isEfOnly(staticRow)) continue;
    const location = locatePdc(staticRow.coordonneesXY);
    if (location !== "inside") {
      excludedLocations[location]++;
      continue;
    }

    addPdcToStation(stationMap, {
      ...staticRow,
      dynamic: dynamicMap.get(getDynamicKey(staticRow.id_pdc_itinerance)),
      applicable_tariff: toPublicTariff(applicableTariffs.get(staticRow.id_pdc_itinerance)),
    });
  }

  const stations: IRVEMapStation[] = [];
  const stationsByKey = new Map<string, QualichargeEVSEConsolidated>();
  let nextId = 1;

  for (const [stationKey, stationPdcs] of stationMap) {
    // Use the same active PDCs for totals, connectors, power, tariffs and status.
    // A recent status on one PDC must not revive historical PDCs at the station.
    const activePdcs = stationPdcs.filter((pdc) => isRecentDynamicStatus(pdc.dynamic, now));
    if (activePdcs.length === 0) {
      continue;
    }

    const station = consolidateStation(activePdcs, now);
    if (!station) {
      continue;
    }

    stationsByKey.set(stationKey, station);

    const mapStation = createMapStation(stationKey, station, getDynamicSummary(station.pdcs, now), nextId);
    nextId += 1;
    if (mapStation) {
      stations.push(mapStation);
    }
  }

  if (excludedLocations.invalid || excludedLocations.outside) console.info("[IRVE] PDCs excluded by geography", excludedLocations);
  return { stations, stationsByKey, applicableTariffs };
}
