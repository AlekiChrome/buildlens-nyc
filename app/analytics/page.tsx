import type { Metadata } from "next"

import { DurationChart, PermitTrend, SeasonChart, TimelineChart } from "@/components/charts"
import { MissingExtract } from "@/components/missing-extract"
import { SiteFooter } from "@/components/site-footer"
import { SiteHeader } from "@/components/site-header"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatNumber, formatPercent } from "@/lib/format"
import { jobLabel } from "@/lib/labels"
import { extractReady, getStore } from "@/lib/store"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Analytics · BuildLens NYC",
  description: "Permit volume, filing-to-issuance time, and violation patterns in the BuildLens study area.",
}

export default function AnalyticsPage() {
  if (!extractReady()) {
    return (
      <>
        <SiteHeader />
        <MissingExtract />
      </>
    )
  }
  const { meta, analytics, model } = getStore()
  const partialYear = meta.asOf.permits ? meta.asOf.permits.slice(0, 4) : ""

  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto max-w-7xl px-4 py-6">
        <p className="font-mono text-xs tracking-[0.16em] text-[#8d3418]">STUDY AREA</p>
        <h1 className="mt-2 font-heading text-4xl text-[#1c1915] sm:text-5xl">What the eight ZIP codes have been filing.</h1>
        <p className="mt-3 max-w-3xl text-[#5e574c]">
          Counts are permits joined to buildings in the eight ZIP codes, from {meta.windowStart} through{" "}
          {meta.asOf.permits || meta.windowEnd}. {meta.windowReason} This is not a citywide DOB dashboard.
          {partialYear ? ` ${partialYear} runs only through the newest permit in the file.` : ""}
        </p>

        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Metric label="Buildings" value={formatNumber(meta.counts.buildings)} />
          <Metric label="Permit rows" value={formatNumber(meta.counts.permitRows)} />
          <Metric label="Open violations" value={formatNumber(meta.counts.openViolations)} />
          <Metric label="Holdout AUC" value={model.metrics?.auc == null ? "n/a" : model.metrics.auc.toFixed(2)} />
        </div>

        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Permits issued by month and borough</CardTitle>
            <CardDescription>Every other month is drawn so the axis stays readable. The tooltip is the plotted month.</CardDescription>
          </CardHeader>
          <CardContent>
            <PermitTrend data={analytics.permitsByMonth} />
          </CardContent>
        </Card>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Median days from filing to issuance</CardTitle>
              <CardDescription>
                The chart uses BIS permits, the only rows with both a filing date and an issuance date. A median needs at least five of those. The list is volume. Most of it is DOB NOW work types, which are not on that clock.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {analytics.jobTypes.some((row) => row.medianDays != null) ? (
                <DurationChart data={analytics.jobTypes} />
              ) : (
                <p className="text-sm text-[#5e574c]">
                  No row in this snapshot has both a filing date and an issuance date, so there is no median to plot.
                  DOB NOW records the approval rather than the original BIS filing, and the BIS issuance request timed out.
                </p>
              )}
              <ul className="mt-3 space-y-1 text-sm text-[#5e574c]">
                {analytics.jobTypes.slice(0, 6).map((row) => (
                  <li key={row.code}>
                    {jobLabel(row.code)} · {formatNumber(row.count)} rows
                    {row.medianDays != null ? ` · ${row.medianDays} day median` : ""}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Season and year</CardTitle>
              <CardDescription>Seasonal bars are the average permit count for that calendar month across years in the extract.</CardDescription>
            </CardHeader>
            <CardContent>
              <SeasonChart data={analytics.seasonality} />
              <ul className="mt-3 flex flex-wrap gap-2 text-sm">
                {analytics.years.map((year) => (
                  <li key={year.year} className="rounded-full bg-[#ebe4d6] px-3 py-1">
                    {year.year}: {formatNumber(year.count)}
                    {year.year === partialYear ? " (partial)" : ""}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>

        <Card className="mt-4">
          <CardHeader>
            <CardTitle>Neighborhoods</CardTitle>
            <CardDescription>
              NTA names come from the permit file. Heavy work is a new building, a demolition, foundation, earthwork, or support of excavation in the last 12 months before{" "}
              {meta.asOf.permits || "the end of the extract"}. Open rate is the share of buildings in that NTA with an unresolved violation.
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <p className="mb-2 text-xs text-[#5e574c] sm:hidden">Scroll sideways for the rest of the columns.</p>
            <table className="w-full min-w-[44rem] text-left text-sm">
              <thead className="text-[#5e574c]">
                <tr>
                  <th className="py-2 font-medium">NTA</th>
                  <th className="py-2 font-medium">Borough</th>
                  <th className="py-2 font-medium">Buildings</th>
                  <th className="py-2 font-medium">Permits</th>
                  <th className="py-2 font-medium">Heavy work, 12 mo</th>
                  <th className="py-2 font-medium">A1, 12 mo</th>
                  <th className="py-2 font-medium">Open rate</th>
                  <th className="py-2 font-medium">Median days</th>
                </tr>
              </thead>
              <tbody>
                {analytics.ntas.slice(0, 15).map((row) => (
                  <tr key={row.nta} className="border-t border-[#e7e0d2]">
                    <td className="py-2 pr-3">{row.nta}</td>
                    <td className="py-2 pr-3">{row.borough}</td>
                    <td className="py-2 pr-3">{formatNumber(row.buildings)}</td>
                    <td className="py-2 pr-3">{formatNumber(row.permits)}</td>
                    <td className="py-2 pr-3">{formatNumber(row.nb12)}</td>
                    <td className="py-2 pr-3">{formatNumber(row.a112)}</td>
                    <td className="py-2 pr-3">{formatPercent(row.openRate)}</td>
                    <td className="py-2">{row.medianDays ?? "n/a"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Violations issued</CardTitle>
              <CardDescription>Joined BIS and safety rows by issue month. Open and closed are both counted.</CardDescription>
            </CardHeader>
            <CardContent>
              <TimelineChart data={analytics.violationMonths} color="#8d3418" label="Violations" />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Complaints entered</CardTitle>
              <CardDescription>
                The open-data complaint file often lags the live BIS record. This copy ends{" "}
                {meta.asOf.complaints || "without a dated complaint"}.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <TimelineChart data={analytics.complaintMonths} color="#0f6b64" label="Complaints" />
            </CardContent>
          </Card>
        </div>

        <Card className="mt-4">
          <CardHeader>
            <CardTitle>Contractors named on permits</CardTitle>
            <CardDescription>
              A firm is listed when it has at least eight permit rows. The open-violation column is the share of its
              buildings that also have an unresolved violation. That is not an attribution of fault. The violation may
              be unrelated to the permit, and the dataset does not say who did the work that was cited.
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <p className="mb-2 text-xs text-[#5e574c] sm:hidden">Scroll sideways for the rest of the columns.</p>
            {analytics.contractors.length === 0 ? (
              <p className="text-sm text-[#5e574c]">No contractor name clears the eight-permit threshold.</p>
            ) : (
              <table className="w-full min-w-[40rem] text-left text-sm">
                <thead className="text-[#5e574c]">
                  <tr>
                    <th className="py-2 font-medium">Business name on the permit</th>
                    <th className="py-2 font-medium">Permits</th>
                    <th className="py-2 font-medium">Buildings</th>
                    <th className="py-2 font-medium">Buildings with an open violation</th>
                    <th className="py-2 font-medium">Median days</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.contractors.map((row) => (
                    <tr key={row.name} className="border-t border-[#e7e0d2]">
                      <td className="py-2 pr-3">{row.name}</td>
                      <td className="py-2 pr-3">{formatNumber(row.permits)}</td>
                      <td className="py-2 pr-3">{formatNumber(row.buildings)}</td>
                      <td className="py-2 pr-3">
                        {formatNumber(row.buildingsWithOpenViolation)} of {formatNumber(row.buildings)}
                      </td>
                      <td className="py-2">{row.medianDays ?? "n/a"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </main>
      <SiteFooter meta={meta} />
    </>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-[#faf7f0] px-4 py-3 ring-1 ring-[#d9d1c3]">
      <p className="text-xs text-[#5e574c]">{label}</p>
      <p className="font-heading text-3xl text-[#1c1915]">{value}</p>
    </div>
  )
}
