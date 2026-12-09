# BuildLens NYC

BuildLens is a study tool for New York City construction filings. Search an address, BIN, or BBL in eight ZIP codes. The profile joins permits, DOB violations, and complaints, then shows two separate readings:

- A **delay signal**, a weighted index of open violations, complaints, permit load, BIS filing time, and nearby permits. The weights are capped and written down.
- A **model probability** that the building has an unresolved violation. Features do not include violation counts. Holdout metrics and coefficients are on the method page.

The signal and the model are correlations in this extract. They are not a finding that work is unsafe, and a contractor named on a permit is not treated as the cause of a violation.

## Screens

Lo-fi wireframes of the four pages. They show layout and content, not final styling. Blue numbered notes explain what each part does. Click a drawing for the full size.

**Explore** (`/`): search, filters, a ranked list, and the map side by side.

<a href="docs/wireframes/explore.svg"><img src="docs/wireframes/explore.svg" alt="Explore page wireframe" width="600"></a>

**Building profile** (`/building/:bin`): the delay signal and the model reading, how the building compares with its neighborhood, then the full record.

<a href="docs/wireframes/building.svg"><img src="docs/wireframes/building.svg" alt="Building profile wireframe" width="600"></a>

**Analytics** (`/analytics`): the study area as a whole.

<a href="docs/wireframes/analytics.svg"><img src="docs/wireframes/analytics.svg" alt="Analytics page wireframe" width="600"></a>

**Method** (`/method`): how a record becomes a score, written out.

<a href="docs/wireframes/method.svg"><img src="docs/wireframes/method.svg" alt="Method page wireframe" width="600"></a>

The drawings come from `docs/wireframes/generate.py`. To change one, edit the script and run `python3 docs/wireframes/generate.py docs/wireframes`.

## What the extract contains

| Source | Dataset | Role |
| --- | --- | --- |
| DOB NOW: Build – Approved Permits | `rbx6-tga4` | Permits issued since 2022. This is the permit file in the committed snapshot. |
| DOB Permit Issuance | `ipu4-2q9a` | BIS permits from 2019 through June 2020, requested so the filing-to-issuance clock can be compared. If that service times out, the snapshot ships without them and `data/meta.json` says so. |
| DOB Violations | `3h2n-5cm9` | BIS violations issued since 2021, joined onto the study buildings |
| DOB Safety Violations | `855j-jady` | Safety violations issued since 2021 |
| DOB Complaints Received | `eabe-havv` | Complaints entered since 2019 |
| DOB ECB Violations | `6bgk-3dad` | Summonses DOB issues that OATH (formerly ECB) decides: issued since 2021, plus older ones still active. Shown on profiles with balance due and hearing status. Not part of the delay signal or the model. |

ZIP codes: 10001, 10013, 11101, 11201, 11211, 11222, 10454, 10301. Names such as Williamsburg are common names for those ZIPs. A building's neighborhood is the NTA on the permit.

A recent snapshot held about 7,900 buildings, 68,000 DOB NOW permit rows, 58,000 joined violations, and 46,000 joined complaints. Current counts and "as of" dates are in `data/meta.json`, and the site header shows the newest permit date.

Records join on normalized BIN, then on a 10-digit borough-block-lot, then on house number plus a normalized street plus ZIP when that key matches one building. Personal owner names and permittee phone numbers are not requested.

## Keeping the data fresh

A GitHub Action, `.github/workflows/refresh-data.yml`, refreshes the extract every night at about 4:17 AM New York time:

1. Runs `pipeline/ingest.py` with `REFRESH=1`, so every request goes back to NYC Open Data.
2. Runs `npm test`.
3. Runs `pipeline/check_snapshot.py`, which compares the new `data/meta.json` with the last published one. If a source's row count drops by more than 25% or an "as of" date moves backwards, the run fails and the live data stays as it was.
4. Commits `data/*.json` if anything changed. The hosting platform redeploys from that commit.

To refresh on demand, open **Actions → Refresh data → Run workflow** on GitHub. After a refresh, run `git pull` to bring the new data to your machine.

The workflow reads an NYC Open Data app token from the repository secret `SODA_APP_TOKEN`. Requests without a token are throttled much harder. Create one under Developer Settings on your data.cityofnewyork.us profile (an App Token, not an API key).

To refresh locally instead:

```bash
REFRESH=1 SODA_APP_TOKEN=your-token python3 pipeline/ingest.py
```

Both variables are optional. Without `REFRESH`, successful responses cached in `data/raw/` are reused, so a rerun only retries what failed.

## Run the app

Node.js 20 or newer.

```bash
npm install
npm run dev
```

Open [http://localhost:4179](http://localhost:4179). The committed snapshot is enough to browse the map, profiles, analytics, and method page. `npm test` runs the TypeScript checks and `pipeline/test_logic.py`. Python 3 is only needed for tests and for refreshing the extract.

If the terminal says `Ready` but the page will not load, and no `Compiling /` line appears when you open it, something on your machine is blocking local connections. A VPN is the usual cause: disconnect it, or allow local network access in its settings. Then try [http://127.0.0.1:4179](http://127.0.0.1:4179).

The map uses [OpenFreeMap](https://openfreemap.org/) positron tiles. `public/maplibre-gl-worker.mjs` is the MapLibre GL worker from the installed package, served as a static file so the map can draw in the browser.

## Deploy

The app deploys to Vercel with default Next.js settings and no environment variables. Import the GitHub repository and deploy. Every push to `main`, including the nightly data commits, redeploys the site.

`lib/store.ts` reads `data/*.json` at runtime, so `next.config.ts` lists those files under `outputFileTracingIncludes`. Without that, the server routes would deploy without their data.

## API

Read-only JSON:

- `GET /api/v1/search?q=&borough=&band=&job=&limit=&offset=`
- `GET /api/v1/buildings/:bin`
- `GET /api/v1/buildings/:bin/nearby?radius=200`
- `GET /api/v1/analytics`
- `GET /api/v1/model`

`radius` is 100, 200, 400, or 800. `limit` is capped at 100.
