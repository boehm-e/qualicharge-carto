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

## Data Environment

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
