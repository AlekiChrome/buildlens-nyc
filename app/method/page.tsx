import type { Metadata } from "next"

import { MissingExtract } from "@/components/missing-extract"
import { SiteFooter } from "@/components/site-footer"
import { SiteHeader } from "@/components/site-header"
import { formatNumber, formatPercent } from "@/lib/format"
import { CODE_SOURCES } from "@/lib/labels"
import { extractReady, getStore } from "@/lib/store"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Method · BuildLens NYC",
  description: "How BuildLens joins DOB records, scores delay risk, and evaluates the violation model.",
}

export default function MethodPage() {
  if (!extractReady()) {
    return (
      <>
        <SiteHeader />
        <MissingExtract />
      </>
    )
  }
  const { meta, model } = getStore()
  const features = [...model.features].sort(
    (a, b) => Math.abs(b.coefficient) - Math.abs(a.coefficient)
  )
  const metrics = model.metrics

  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto max-w-3xl px-4 py-8">
        <p className="font-mono text-xs tracking-[0.16em] text-[#8d3418]">METHOD</p>
        <h1 className="mt-2 font-heading text-4xl text-[#1c1915] sm:text-5xl">How a record becomes a score.</h1>
        <p className="mt-4 text-[#5e574c]">
          BuildLens is a study tool, not an enforcement record. Two numbers appear on a building. The delay
          signal is a documented weighted index of current conditions. The percentage is a logistic model for
          one outcome: whether the building has an unresolved DOB violation in this extract. Neither number
          proves that work is unsafe, that a contractor caused a violation, or that a permit will be late.
        </p>

        <h2 className="mt-10 font-heading text-3xl">Sources</h2>
        <ul className="mt-3 space-y-3 text-sm">
          {meta.sources.map((source) => (
            <li key={source.id}>
              <a href={source.url} className="font-medium text-[#0f6b64] hover:underline" target="_blank" rel="noreferrer">
                {source.name}
              </a>
              <span className="text-[#5e574c]"> · {source.id}. {source.note}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-[#5e574c]">
          Window starts {meta.windowStart}. {meta.windowReason} Permit rows in the snapshot:{" "}
          {formatNumber(meta.counts.permitRows)}. Buildings: {formatNumber(meta.counts.buildings)}.{" "}
          {meta.omitted}
        </p>
        <p className="mt-3 text-sm text-[#5e574c]">
          Study ZIP codes, with common names only:{" "}
          {meta.zips.map((zip) => `${zip.zip} (${zip.label})`).join("; ")}. The neighborhood on a profile is the
          permit&apos;s neighborhood tabulation area, which is the official geography in the file.
        </p>

        <h2 className="mt-10 font-heading text-3xl">Joining records</h2>
        <p className="mt-3 text-sm text-[#5e574c]">
          A building is one BIN from the permit file. Violations and complaints attach in this order: normalized
          BIN, then a 10-digit BBL built from borough, block, and lot, then house number plus a normalized street
          plus ZIP when that key matches exactly one building. Ambiguous address matches are dropped rather than
          guessed.
        </p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-[#5e574c]">
          <li>
            Violations joined on BIN {formatNumber(meta.match.violations.bin)}, on BBL{" "}
            {formatNumber(meta.match.violations.bbl)}, on address {formatNumber(meta.match.violations.address)}.
            Unmatched rows, mostly buildings outside the study, {formatNumber(meta.match.violations.unmatched)}.
          </li>
          <li>
            Complaints joined on BIN {formatNumber(meta.match.complaints.bin)}, on BBL{" "}
            {formatNumber(meta.match.complaints.bbl)}, on address {formatNumber(meta.match.complaints.address)}.
            Unmatched {formatNumber(meta.match.complaints.unmatched)}.
          </li>
          <li>
            When the same violation number is on both the BIS file and the safety file, the BIS copy is dropped
            ({formatNumber(meta.quality.duplicateViolationRows)} rows) so it is not scored twice.
          </li>
          <li>
            Filing-to-issuance days outside 0 to 10 years are discarded ({formatNumber(meta.quality.negativeOrExtremeDurations)}{" "}
            rows). Permits with no issuance date: {formatNumber(meta.quality.permitsMissingIssuance)}. DOB NOW rows are
            not part of that count. They have an issuance date and no filing date, and the score leaves them off the clock.
          </li>
        </ul>
        <p className="mt-3 text-sm text-[#5e574c]">
          Street matching folds avenue, street, place, and the other common suffixes, and folds east, west, north,
          and south to a single letter. Search uses that same normalization.
        </p>

        <h2 className="mt-10 font-heading text-3xl">Delay signal</h2>
        <p className="mt-3 text-sm text-[#5e574c]">
          Each part is capped. The caps sum to 100. Windows are the last months of each extract&apos;s own end
          date, because the complaint file and the permit file do not end on the same day. Permits as of{" "}
          {meta.asOf.permits || "n/a"}. Violations as of {meta.asOf.violations || "n/a"}. Complaints as of{" "}
          {meta.asOf.complaints || "n/a"}.
        </p>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-[#5e574c]">
          <li>Open violations, up to 34. High keywords score 12, moderate 7, other open violations 4.</li>
          <li>Complaints, up to 18. Each complaint in the last 24 months scores 1.5, and each still-open complaint scores 3.</li>
          <li>Permit load, up to 18. Each permit row in 24 months scores 1.2. Each new-building or demolition row in that window scores an extra 3.</li>
          <li>Issuance drag, up to 15. Only BIS rows have a filing date and an issuance date. DOB NOW rows are left out of this clock. Points rise with how far the building&apos;s median sits above the area median, reaching the cap at 90 days over. Faster than the area scores zero. The area median is the NTA when it has at least 20 dated BIS permits, otherwise the borough, otherwise the study.</li>
          <li>Nearby activity, up to 15. Other buildings&apos; permits within 200 meters in the last 12 months. Forty of those permits reach the cap. A building with no coordinates scores zero and the profile says so.</li>
        </ol>
        <p className="mt-3 text-sm text-[#5e574c]">
          ECB / OATH summonses are shown on each profile but are not part of the signal or the model yet. They
          stay display-only until a refresh shows whether they add information the open-violation count does not.
        </p>
        <p className="mt-3 text-sm text-[#5e574c]">
          High keywords are unsafe, collapse, structural, facade, stop work, immediately hazardous, imminent,
          deflect, and stability. Moderate keywords are work without a permit, elevator, boiler, occupancy,
          egress, and sprinkler. This is a reading aid. It is not the class DOB assigns.
        </p>
        <p className="mt-3 text-sm text-[#5e574c]">
          Bands: 0–24 Quiet, 25–49 Watch, 50–74 Elevated, 75–100 High.
        </p>

        <h2 className="mt-10 font-heading text-3xl">The model</h2>
        <p className="mt-3 text-sm text-[#5e574c]">{model.outcome}</p>
        <p className="mt-3 text-sm text-[#5e574c]">{model.outcomeDetail}</p>
        <p className="mt-3 text-sm text-[#5e574c]">{model.reading}</p>
        {metrics ? (
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-[#5e574c]">
            <li>Holdout AUC {metrics.auc ?? "n/a"} on {formatNumber(metrics.testSize)} buildings. Training size {formatNumber(metrics.trainSize)}.</li>
            <li>Brier score {metrics.brier}. A constant prediction at the training base rate ({formatPercent(metrics.baseRate, 1)}) scores {metrics.baselineBrier}. Predicting each building&apos;s neighborhood rate scores {metrics.neighborhoodBaselineBrier}.</li>
            <li>Seed {model.seed}. Holdout fraction {model.holdoutFraction}. L2 logistic regression on standardized features.</li>
          </ul>
        ) : (
          <p className="mt-3 text-sm text-[#5e574c]">The extract was too small for a holdout, so no test metrics are reported.</p>
        )}
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-[#5e574c]">
              <tr>
                <th className="py-2 font-medium">Feature</th>
                <th className="py-2 font-medium">Coefficient</th>
              </tr>
            </thead>
            <tbody>
              {features.map((feature) => (
                <tr key={feature.key} className="border-t border-[#e7e0d2]">
                  <td className="py-2 pr-3">{feature.label}</td>
                  <td className="py-2 font-mono">{feature.coefficient.toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-[#5e574c]">
          Coefficients are for a one-standard-deviation change, intercept {model.intercept.toFixed(3)}. Manhattan is the borough reference.
          {features.some((feature) => feature.coefficient === 0 && feature.std === 1)
            ? " A zero coefficient with a standard deviation of 1 means that column did not vary in this extract, so it could not move the probability."
            : ""}
        </p>
        {metrics && metrics.calibration.length > 0 ? (
          <>
            <h3 className="mt-6 font-heading text-xl">Holdout calibration</h3>
            <table className="mt-2 w-full text-left text-sm">
              <thead className="text-[#5e574c]">
                <tr>
                  <th className="py-2 font-medium">Predicted bin</th>
                  <th className="py-2 font-medium">Buildings</th>
                  <th className="py-2 font-medium">Mean predicted</th>
                  <th className="py-2 font-medium">Observed</th>
                </tr>
              </thead>
              <tbody>
                {metrics.calibration.map((bin) => (
                  <tr key={`${bin.from}-${bin.to}`} className="border-t border-[#e7e0d2]">
                    <td className="py-2">{formatPercent(bin.from)}–{formatPercent(bin.to)}</td>
                    <td className="py-2">{bin.count}</td>
                    <td className="py-2">{formatPercent(bin.meanPredicted)}</td>
                    <td className="py-2">{formatPercent(bin.observedRate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : null}

        <h2 className="mt-10 font-heading text-3xl">Complaint codes</h2>
        <p className="mt-3 text-sm text-[#5e574c]">
          Category text is from {CODE_SOURCES.categorySource}. Disposition text is from {CODE_SOURCES.dispositionSource}.
          A trailing footnote mark in those PDFs was dropped. Codes the lists do not contain stay as codes.
        </p>

        <h2 className="mt-10 font-heading text-3xl">What this does not do</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-[#5e574c]">
          <li>BIS and DOB NOW measure different clocks. Drag uses only BIS filing-to-issuance. DOB NOW rows contribute permit load, nearby activity, and demolition or new-building text, not that clock.</li>
          <li>It does not cover the whole city. An address outside the eight ZIP codes will not resolve.</li>
          <li>It does not know when construction finished. Expiration is the date printed on the permit.</li>
          <li>It does not treat a complaint as proof. Anyone can file one through 311.</li>
          <li>It does not rank contractors by blame. The table is co-occurrence in the public file.</li>
          <li>The API is read-only. <code>GET /api/v1/search</code>, <code>GET /api/v1/buildings/:bin</code>, <code>GET /api/v1/buildings/:bin/nearby</code>, <code>GET /api/v1/analytics</code>, and <code>GET /api/v1/model</code>.</li>
        </ul>
      </main>
      <SiteFooter meta={meta} />
    </>
  )
}
