# BuildLens NYC

BuildLens is a study tool for New York City construction filings. Search an address, BIN, or BBL in eight ZIP codes. The profile joins permits, DOB violations, and complaints, then shows two separate readings:

- A **delay signal**, a weighted index of open violations, complaints, permit load, BIS filing time, and nearby permits. The weights are capped and written down.
- A **model probability** that the building has an unresolved violation. Features do not include violation counts. Holdout metrics and coefficients are on the method page.

The signal and the model are correlations in this extract. They are not a finding that work is unsafe, and a contractor named on a permit is not treated as the cause of a violation.

## What the extract contains

| Source | Dataset | Role |
| --- | --- | --- |
| DOB NOW: Build – Approved Permits | `rbx6-tga4` | Permits issued since 2022. This is the permit file in the committed snapshot. |
| DOB Permit Issuance | `ipu4-2q9a` | BIS permits from 2019 through June 2020. The pipeline requests them. The committed snapshot has none: that service timed out, so there is no filing-to-issuance clock. |
| DOB Violations | `3h2n-5cm9` | BIS violations issued since 2021, joined onto the study buildings |
| DOB Safety Violations | `855j-jady` | Safety violations issued since 2021 |
| DOB Complaints Received | `eabe-havv` | Complaints entered since 2019 |

ZIP codes: 10001, 10013, 11101, 11201, 11211, 11222, 10454, 10301. Names such as Williamsburg are common names for those ZIPs. A building's neighborhood is the NTA on the permit.

The committed snapshot holds about 7,900 buildings, 68,000 DOB NOW permit rows, 58,000 joined violations, and 46,000 joined complaints. Permit, violation, and complaint dates in that copy run into December 2026. Rerun the pipeline to refresh it. Successful responses are cached, so a later run retries only what failed.

Records join on normalized BIN, then on a 10-digit borough-block-lot, then on house number plus a normalized street plus ZIP when that key matches one building. Personal owner names and permittee phone numbers are not requested.

Refresh the files with:

```bash
python3 pipeline/ingest.py
```

Successful Open Data responses are cached in `data/raw/`.

## Run the app

Node.js 20 or newer.

```bash
npm install
npm run dev
```

Open [http://localhost:4179](http://localhost:4179). If that does not connect, open [http://127.0.0.1:4179](http://127.0.0.1:4179). The committed snapshot is enough to browse the map, profiles, analytics, and method page. `npm test` runs the TypeScript checks and `pipeline/test_logic.py`. Python 3 is only needed for tests and for refreshing the extract.

The map uses [OpenFreeMap](https://openfreemap.org/) positron tiles. `public/maplibre-gl-worker.mjs` is the MapLibre GL worker from the installed package, served as a static file so the map can draw in the browser.

## API

Read-only JSON:

- `GET /api/v1/search?q=&borough=&band=&job=&limit=&offset=`
- `GET /api/v1/buildings/:bin`
- `GET /api/v1/buildings/:bin/nearby?radius=200`
- `GET /api/v1/analytics`
- `GET /api/v1/model`

`radius` is 100, 200, 400, or 800. `limit` is capped at 100.
