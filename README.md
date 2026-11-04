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
/#lat=48.87545&lng=2.35469&z=16&station=FRELCP12954429&tab=tarification&mode=tarification&connector=ccs&operator=Electra
```

- `station`: station key; closing the panel removes it and `tab`.
- `tab`: `essentiel` (default), `connecteurs`, `acces`, `tarification`, or `details`.
- `mode`: `disponibilite` (default), `tarification`, or `capacite-totale`.
  The original `markers`, `pricing`, and `plugCount` values remain accepted as aliases.
- `priced=0`: also show stations without a price in pricing mode (default: priced stations only).
- Filters: `access=free|restricted`, repeated `power=ultraLevel2|ultraLevel1|veryFast`,
  repeated `connector=type2|ccs|chademo|ef`, `q` for station/PDC search, and repeated
  `operator` for operator/developer names. Values use standard URL encoding.

Default filters and the default tab are omitted. Invalid options fall back to defaults; unavailable or
filtered-out stations are closed once the dataset and search filters have loaded.

## Data Environment

### Local external IRVE layers

The filters provide three independently selectable quality/origin layers. QualiCharge
is enabled by default; the two external layers are opt-in. Selection is shared in the
URL with repeated `qualite=qualicharge|externe|incomplete` values (`qualite=aucune`
disables all layers).

Place these snapshots in `data/external-irve/` (ignored by Git), or set
`IRVE_EXTERNAL_DATA_DIR` to another server-side directory containing both files:

- `IRVE_hors_qualicharge.parquet`: conformant external records, amber markers.
- `IRVE_hors_qualicharge_non_integre.parquet`: non-conformant/potentially incomplete
  records, grey markers.

For local testing with the supplied downloads:

```bash
IRVE_EXTERNAL_DATA_DIR="$HOME/Downloads" npm run dev
```

The default QualiCharge dataset keeps its existing power and recent-status rules.
External layers include all powers and do not require a recent dynamic status;
their live availability is explicitly unknown. Existing access/operator/connector/
power/pricing filters still apply. Quality describes the supplied source category,
not a new automated compliance certification. Source text is preserved, including
any malformed labels already present in the files.

External PDCs use the exact same combined OCPI tariff index and selection rules as
QualiCharge, joined by `id_pdc_itinerance`. The free-text `tarification` column is
ignored. The index is reused from the shared primary cache, without extra calls to
Open Data. Its refresh also invalidates external pricing on the next request.

External data is requested only when an external layer is activated. The server
retains map summaries, compressed payload and row indexes, not all full station
details. Details are read from the snapshot on demand. File modifications and
changes in the displayed QualiCharge PDC membership invalidate the external cache
on its next request. Concurrent loads are deduplicated. Missing files produce a
retryable warning without preventing the QualiCharge map from loading.

PDC IDs already displayed by QualiCharge are excluded from the external layers;
the conformant file takes precedence over the non-conformant file for duplicate
PDC IDs. Unusable coordinates are omitted instead of placing markers arbitrarily.
Rows without usable station/PDC IDs receive stable internal keys per file row.
Station groups stay separate by quality so an external record is never silently
promoted to the QualiCharge category. Counts in the quality controls are totals
loaded per layer, before the other filters. Cluster ring colors show their mix of
station quality categories.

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
