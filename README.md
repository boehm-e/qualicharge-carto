Qualicharge dataviz is a Next.js application for exploring consolidated IRVE charging-station data on a map.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

The map data is served by the Next.js API route at `/api/irve/points`. The first request warms an in-memory server cache by fetching and consolidating the configured static and dynamic sources; later requests reuse that cached payload while the backend refreshes it periodically. This endpoint returns compact map features only, and full station details are loaded on demand through `/api/irve/stations/[stationKey]`.

## Shareable map URLs

The URL fragment preserves the map position, display mode, open station and its tab,
and all active filters. Copy the URL to reopen the same view, including after a reload.
Changes replace the current history entry; navigating to another fragment (including
Back/Forward) restores its state. Existing links containing only `lat`, `lng` and `z`
remain supported.

For example:

```text
/#lat=44.11216&lng=4.85176&z=16&station=FRTSLP1759&tab=connecteurs&mode=disponibilite&power=ultraLevel1
```

- `station`: station key; closing the panel removes it and `tab`.
- `tab`: `essentiel` (default), `connecteurs`, `acces`, `tarification`, or `details`.
- `mode`: `disponibilite` (default) or `tarification`.
  The original `markers` and `pricing` values remain accepted as aliases.
  Links using the removed `capacite-totale` / `plugCount` mode open availability instead.
- `priced=0`: also show stations without a price in pricing mode (default: priced stations only).
- Repeat `power=ultraLevel2|ultraLevel1|veryFast|slow|unknown` to select one or more bands of maximum station power.
  `unknown` includes stations without a positive maximum power.
  Legacy filters (`access`, `connector`, `q`, `operator`, `qualite`) are ignored.

Default filters and the default tab are omitted. Invalid options fall back to defaults; unavailable or
filtered-out stations are closed once both datasets have loaded.

## Data Environment

### French territorial coverage

Both QualiCharge and external PDCs are filtered **on the Next.js server, before station
grouping** using the [data.gouv.fr administrative polygons](https://www.data.gouv.fr/datasets/contours-administratifs)
(2026, 50 m generalization). Metropolitan France, Corsica, the DROM, COM,
New Caledonia, TAAF and Clipperton are included. Invalid coordinates and coordinates
outside these polygons are excluded from map results, clusters, counters and station details.
Other selection rules (including recent QualiCharge statuses) still apply.

The compressed 1.1 MB reference file is bundled in `data/geography`, loaded and indexed
once per server module, and never sent to the browser. No extra network request is required
when the map loads or the station cache refreshes. Holes in polygons are excluded and no
geographic buffer is applied. Simplified coastlines and inaccurate source
coordinates can still reject valid coastal/border locations: this is a location filter,
not a correction of the source coordinates.

External payloads expose the rejected PDC count as `counts.incomplete.outsideTerritory`;
primary refreshes log rejected locations. See [source and license](data/geography/README.md).

### Connector coverage

Both sources exclude PDCs declaring only EF sockets before station aggregation.
This keeps EF-only stations off the map and excludes these PDCs from totals,
availability and prices. Mixed PDCs count once and show only their other sockets.
PDCs without connector information are retained.

### External IRVE layer

QualiCharge and the external layer are always enabled.
Both requests start together and markers appear after both layers finish loading.
The external layer shows additional PDCs from the French national IRVE static consolidation (PAN).
Their live availability is unknown.

The Next.js server streams the deduplicated national static CSV from the French
Point d’accès national (PAN) on first use. It excludes the QualiCharge publisher and dataset, deleted
rows and records without a publisher or usable PDC ID. Rows are cached in
compressed blocks in each server process. On demand after 24 hours, a single
background refresh replaces the previous snapshot once complete. A cold start
keeps one streaming request open while importing, then sends the dataset. A failed
refresh keeps the last complete map and can retry after one minute.

External PDCs use the exact same combined OCPI tariff index and selection rules as
QualiCharge, joined by `id_pdc_itinerance`. The free-text `tarification` column is
ignored. The index is reused from the shared primary cache, without extra calls to
Open Data. Its refresh also invalidates external pricing on the next request.

The server retains map summaries, serialized JSON and row indexes. Next.js handles HTTP
compression. Details are read from the snapshot on demand. PAN updates and
changes to the QualiCharge cache invalidate the external cache
on its next request. Concurrent loads are deduplicated. Upstream failures produce a
retryable warning without preventing the QualiCharge map from loading.

PDC IDs already displayed by QualiCharge are excluded. Unusable coordinates are omitted instead of placing markers arbitrarily.
Rows without usable station/PDC IDs receive stable internal keys per file row.
Station groups stay separate by quality so an external record is never silently
promoted to the QualiCharge category. Only the station panel identifies data
quality. All markers use solid outlines. Blue clusters display the station count.

### Primary sources

The IRVE static and dynamic source is selected with:

- `IRVE_DATA_SOURCE`: `opendata` or `datagouv`. Defaults to `opendata`.

When `IRVE_DATA_SOURCE=opendata` or `TARIFF_SOURCE_MODE` is `opendata` or `combined`, the backend requires:

- `OPENDATA_BASE_URL`: opendata service root URL, without the `/d` dataset path.
- `OPENDATA_USERNAME`: HTTP Basic authentication username.
- `OPENDATA_PASSWORD`: HTTP Basic authentication password.

`IRVE_DATA_SOURCE=datagouv` uses the public data.gouv.fr resource metadata. Open Data credentials are still required if tariffs use Open Data.

The backend also accepts these optional environment variables:

- `TARIFF_SOURCE_MODE`: tariff loading strategy. Defaults to `combined`: combines local Parquet tariffs with `/d/tariffs.csv`, using the same Open Data URL and HTTP Basic credentials as static/dynamic data. Identical OCPI identities, versions and validity periods are merged with all their PDC associations; Open Data content takes precedence. Different versions retain the existing validity/version selection rules. Use `opendata` for production tariffs alone, `local-files` for local files alone, or `consolidated` for the legacy single parquet URL.
- `TARIFF_PARQUET_DIR`: local tariff parquet root directory. Defaults to `data/tariffs`.
  Each direct child folder is parsed as one provider and must contain `qualicharge_tariff.parquet` and `qualicharge_tariffpdc.parquet`, for example `data/tariffs/tesla/qualicharge_tariff.parquet`.
- `TARIFFS_PARQUET_URL`: legacy consolidated tariff parquet URL used when `TARIFF_SOURCE_MODE=consolidated`. Defaults to `http://localhost:8020/d/tariffs.parquet`.
- `IRVE_REFRESH_INTERVAL_SECONDS`: server cache refresh interval for static data, statuses and tariffs, in seconds. Defaults to `300` (5 minutes) when unset, empty or not a positive integer.
- `TARIFF_MARKER_SESSION_DURATION_MINUTES`: session duration used to evaluate tariff restrictions for map markers. Defaults to `30`.
- `TARIFF_MARKER_SESSION_KWH`: session energy used to evaluate tariff restrictions for map markers. Defaults to `51`.

## Map Embedding

Set `NEXT_PUBLIC_HOST_WEBSITE_URL` to display a floating link back to the website that embeds the map, for example:

```bash
NEXT_PUBLIC_HOST_WEBSITE_URL=https://www.qualicharge.beta.gouv.fr/cartographie/
```

When this variable is not set, the link is hidden. Because this value is exposed to the browser by Next.js, set it before building the app.

## Production

Build and start the server with:

```bash
npm run build
npm run start
```

This app now requires a Node.js Next server for the API route and cache; it is not a static export.

The first map/station request loads all sources. Each running server process then refreshes
the shared dataset in the background every 5 minutes by default; browser requests reuse
that cache. Concurrent loads are deduplicated and refresh attempts, including retries after
failure, are spaced by at least the configured interval. In `opendata` or `combined` mode, tariff loading errors keep the
previous complete dataset; an initial failure returns an error until a later attempt succeeds.
The cache is in memory: restarts trigger a new initial load, and each server instance has its
own refresh cycle. This interval controls dataviz downloads, not upstream database updates.
