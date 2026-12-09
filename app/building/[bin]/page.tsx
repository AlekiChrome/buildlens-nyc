import Link from "next/link"
import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { MapView } from "@/components/map-view"
import { MissingExtract } from "@/components/missing-extract"
import { SiteFooter } from "@/components/site-footer"
import { ShowMore } from "@/components/show-more"
import { SiteHeader } from "@/components/site-header"
import { Badge } from "@/components/ui/badge"
import {
  bandTone,
  formatDate,
  formatDollars,
  formatPercent,
  hearingLabel,
  humanToken,
  readableText,
  residentialLabel,
} from "@/lib/format"
import { complaintCategory, dispositionText, jobLabel, workLabel } from "@/lib/labels"
import { cleanRadius, nearbyBuildings, RADIUS_CHOICES, windowCount } from "@/lib/queries"
import { extractReady, getStore } from "@/lib/store"
import type { Building, Complaint, EcbSummons, Permit, Violation } from "@/lib/types"

export const dynamic = "force-dynamic"

type Params = { bin: string }
type Search = { radius?: string | string[] }

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  if (!extractReady()) return { title: "BuildLens NYC" }
  const { bin } = await params
  const building = getStore().byBin.get(bin)
  if (!building) return { title: "Building not in the extract · BuildLens NYC" }
  return {
    title: `${building.address} · BuildLens NYC`,
    description: `Permits, violations, and delay signal for ${building.address}, BIN ${building.bin}.`,
  }
}

export default async function BuildingPage({
  params,
  searchParams,
}: {
  params: Promise<Params>
  searchParams: Promise<Search>
}) {
  if (!extractReady()) {
    return (
      <>
        <SiteHeader />
        <MissingExtract />
      </>
    )
  }
  const { bin } = await params
  if (!/^\d{5,8}$/.test(bin)) notFound()
  const store = getStore()
  const building = store.byBin.get(bin)
  if (!building) notFound()
  const radiusParam = (await searchParams).radius
  const radius = cleanRadius(Array.isArray(radiusParam) ? radiusParam[0] : radiusParam)
  const permits = store.permits[bin] || []
  const violations = store.violations[bin] || []
  const complaints = store.complaints[bin] || []
  const neighbors = nearbyBuildings(store, bin, radius)
  const windowed = windowCount(permits, store.meta.asOf.permits)
  const points = [
    ...(building.lat != null && building.lng != null
      ? [
          {
            bin: building.bin,
            lat: building.lat,
            lng: building.lng,
            risk: building.riskTotal,
            address: building.address,
            borough: building.borough,
            openViolations: building.openViolations,
          },
        ]
      : []),
    ...neighbors
      .filter((item) => item.building.lat != null && item.building.lng != null)
      .map((item) => ({
        bin: item.building.bin,
        lat: item.building.lat as number,
        lng: item.building.lng as number,
        risk: item.building.riskTotal,
        address: item.building.address,
        borough: item.building.borough,
        openViolations: item.building.openViolations,
      })),
  ]
  const openViolations = violations.filter((item) => item.open)
  const closedViolations = violations.filter((item) => !item.open)
  const ecb = store.ecb[bin] || []
  const ecbInSnapshot = store.meta.counts.ecb !== undefined
  const openEcb = ecb.filter((item) => item.open)
  const resolvedEcb = ecb.filter((item) => !item.open)
  const ecbBalance = openEcb.reduce((sum, item) => sum + Math.max(item.balanceDue ?? 0, 0), 0)
  const openComplaints = complaints.filter((item) => item.open).length
  const jumpLinks = [
    { href: "#signal", label: "Signal" },
    { href: "#violations", label: `Violations · ${violations.length}` },
    { href: "#ecb", label: ecbInSnapshot ? `ECB · ${ecb.length}` : "ECB" },
    { href: "#complaints", label: `Complaints · ${complaints.length}` },
    { href: "#permits", label: `Permits · ${permits.length}` },
    { href: "#nearby", label: "Nearby" },
  ]

  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto max-w-7xl px-4 py-6">
        <p className="text-sm text-[#5e574c]">
          <Link href="/" className="text-[#0f6b64] hover:underline">
            Explore
          </Link>
          <span> / {building.borough}</span>
        </p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-heading text-4xl leading-tight text-[#1c1915] sm:text-5xl">{building.address}</h1>
            <p className="mt-2 text-[#5e574c]">
              {building.borough}
              {building.zip ? ` ${building.zip}` : ""} · {building.nta}
              {building.communityBoard ? ` · ${building.communityBoard}` : ""}
              {building.residential != null ? ` · ${residentialLabel(building.residential)}` : ""}
              {building.buildingType ? ` · ${building.buildingType}` : ""}
            </p>
            <p className="mt-1 font-mono text-sm text-[#5e574c]">
              BIN {building.bin}
              {building.bbl ? ` · BBL ${building.bbl}` : ""}
            </p>
          </div>
          <Badge className={`${bandTone(building.riskBand)} h-7 px-3 text-sm`}>{building.riskBand} signal</Badge>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Glance
            href="#violations"
            label="Open violations"
            value={String(building.openViolations)}
            detail={`${building.riskInputs.openHigh} high severity`}
            alert={building.openViolations > 0}
          />
          <Glance
            href="#ecb"
            label="Open ECB summonses"
            value={ecbInSnapshot ? String(openEcb.length) : "n/a"}
            detail={ecbInSnapshot ? `${formatDollars(ecbBalance)} balance due` : "After the next data refresh"}
            alert={openEcb.length > 0}
          />
          <Glance
            href="#complaints"
            label="Open complaints"
            value={String(openComplaints)}
            detail={`of ${complaints.length} in the extract`}
            alert={false}
          />
          <Glance
            href="#permits"
            label="Permits in their window"
            value={String(windowed.inside)}
            detail={`of ${windowed.dated} dated permits`}
            alert={false}
          />
        </div>

        <nav
          aria-label="On this page"
          className="sticky top-0 z-20 -mx-4 mt-6 border-b border-[#d9d1c3] bg-background/95 px-4 py-2 backdrop-blur"
        >
          <ul className="flex gap-1 overflow-x-auto text-sm">
            {jumpLinks.map((link) => (
              <li key={link.href}>
                <a href={link.href} className="block whitespace-nowrap rounded-full px-3 py-1 text-[#1c1915] hover:bg-white">
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div id="signal" className="mt-6 grid scroll-mt-16 gap-4 lg:grid-cols-2">
          <section className="rounded-2xl bg-[#faf7f0] p-5 ring-1 ring-[#d9d1c3]">
            <h2 className="font-heading text-2xl">Delay signal</h2>
            <p className="mt-1 text-sm text-[#5e574c]">
              A weighted index of five observed conditions. It is not a prediction that work will be late,
              and it is not a finding that the work is unsafe.
            </p>
            <div className="mt-4 flex items-end gap-3">
              <p className="font-heading text-6xl leading-none">{building.riskTotal}</p>
              <p className="pb-1 text-sm text-[#5e574c]">of 100 · {building.riskBand}</p>
            </div>
            <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-[#e7e0d2]" aria-hidden>
              <Bar value={building.riskParts.violations} className="bg-[#8d3418]" />
              <Bar value={building.riskParts.complaints} className="bg-[#d85a2a]" />
              <Bar value={building.riskParts.permits} className="bg-[#a9782a]" />
              <Bar value={building.riskParts.drag} className="bg-[#1e2a32]" />
              <Bar value={building.riskParts.nearby} className="bg-[#0f6b64]" />
            </div>
            <ul className="mt-4 space-y-2 text-sm">
              <Part
                color="bg-[#8d3418]"
                label="Open violations"
                points={building.riskParts.violations}
                detail={`${building.riskInputs.openHigh} high, ${building.riskInputs.openModerate} moderate, ${building.riskInputs.openStandard} standard`}
              />
              <Part
                color="bg-[#d85a2a]"
                label="Complaints"
                points={building.riskParts.complaints}
                detail={`${building.riskInputs.complaints24m} in the last 24 months of the complaint extract, ${building.riskInputs.complaintsOpen} still open`}
              />
              <Part
                color="bg-[#a9782a]"
                label="Permit load"
                points={building.riskParts.permits}
                detail={`${building.riskInputs.permits24m} permit rows in 24 months, ${building.riskInputs.nbOrDm24m} new building, demolition, foundation, or excavation`}
              />
              <Part
                color="bg-[#1e2a32]"
                label="Issuance drag"
                points={building.riskParts.drag}
                detail={
                  building.riskInputs.buildingMedianDays == null
                    ? "Needs two BIS permits with both a filing date and an issuance date. DOB NOW rows are not on this clock."
                    : `${Math.round(building.riskInputs.buildingMedianDays)} days median here, ${building.riskInputs.areaMedianDays == null ? "no area median" : `${Math.round(building.riskInputs.areaMedianDays)} in the area`}`
                }
              />
              <Part
                color="bg-[#0f6b64]"
                label="Nearby activity"
                points={building.riskParts.nearby}
                detail={
                  building.riskInputs.nearbyPermits12m == null
                    ? "No coordinates, so nearby permits are left out of the score"
                    : `${building.riskInputs.nearbyPermits12m} permits at other buildings within ${store.meta.score.nearbyMeters}m, last 12 months`
                }
              />
            </ul>
          </section>

          <section className="rounded-2xl bg-[#faf7f0] p-5 ring-1 ring-[#d9d1c3]">
            <h2 className="font-heading text-2xl">Unresolved-violation model</h2>
            <p className="mt-1 text-sm text-[#5e574c]">{store.model.outcome}</p>
            <p className="mt-4 font-heading text-6xl leading-none">
              {building.probability == null ? "n/a" : formatPercent(building.probability)}
            </p>
            <p className="mt-2 text-sm text-[#5e574c]">
              Neighborhood base rate {formatPercent(building.comparison.areaOpenRate)}. Holdout AUC{" "}
              {store.model.metrics?.auc ?? "n/a"}. The model is a correlation across the study area. It does
              not show that work at this address is unsafe.
            </p>
            <h3 className="mt-4 text-sm font-medium">Largest feature contributions</h3>
            <ul className="mt-2 space-y-2 text-sm">
              {building.factors.map((factor) => (
                <li key={factor.key} className="flex items-baseline justify-between gap-3">
                  <span>{factor.label}</span>
                  <span className={factor.contribution >= 0 ? "font-mono text-[#8d3418]" : "font-mono text-[#0f6b64]"}>
                    {factor.contribution >= 0 ? "+" : ""}
                    {factor.contribution.toFixed(2)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-[#5e574c]">
              Positive numbers pull this estimate up relative to a typical study-area building. Violation
              counts are the outcome, not an input.
            </p>
          </section>
        </div>

        <section className="mt-4 rounded-2xl bg-[#faf7f0] p-5 ring-1 ring-[#d9d1c3]">
          <h2 className="font-heading text-2xl">Against {building.comparison.areaName}</h2>
          <p className="mt-1 text-sm text-[#5e574c]">
            {building.comparison.areaBuildings} buildings in this NTA are in the extract.
          </p>
          <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
            <Compare
              label="Delay signal"
              here={String(building.riskTotal)}
              area={num(building.comparison.areaMedianRisk)}
            />
            <Compare
              label="Median days, filing to issuance"
              here={
                building.riskInputs.buildingMedianDays == null
                  ? "Not enough dated permits"
                  : String(Math.round(building.riskInputs.buildingMedianDays))
              }
              area={building.comparison.areaMedianDays == null ? "n/a" : String(Math.round(building.comparison.areaMedianDays))}
            />
            <Compare
              label="Complaints in the extract"
              here={String(building.complaints)}
              area={num(building.comparison.areaMedianComplaints)}
            />
            <Compare
              label="Share with an open violation"
              here={building.openViolations > 0 ? "Yes" : "No"}
              area={formatPercent(building.comparison.areaOpenRate)}
            />
          </dl>
          {building.comparison.similar.length > 0 ? (
            <div className="mt-4">
              <h3 className="text-sm font-medium">Similar files in the same NTA</h3>
              <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                {building.comparison.similar.map((item) => (
                  <li key={item.bin}>
                    <Link href={`/building/${item.bin}`} className="block rounded-lg px-3 py-2 ring-1 ring-[#e7e0d2] hover:ring-[#0f6b64]">
                      <span className="block font-medium">{item.address}</span>
                      <span className="text-sm text-[#5e574c]">
                        Signal {item.risk} · {item.permits} permits
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="mt-4 text-sm text-[#5e574c]">
            {windowed.dated === 0
              ? "No permit in this file has both an issuance date and an expiration date."
              : `${windowed.inside} of ${windowed.dated} dated permits are still inside the expiration printed on the permit, as of ${formatDate(store.meta.asOf.permits)}. That is the permitted window, not proof that work is underway.`}
          </p>
        </section>

        <section id="violations" className="mt-10 scroll-mt-16">
          <h2 className="font-heading text-3xl">Violations</h2>
          <p className="mt-1 max-w-3xl text-sm text-[#5e574c]">{matchSentence("violations", building.match.violations)}</p>
          <p className="mt-1 max-w-3xl text-sm text-[#5e574c]">
            Severity is a keyword reading of the DOB text, documented on the method page. It is not DOB&apos;s
            own class. {store.meta.asOf.violations ? `Newest violation in the joined extract: ${formatDate(store.meta.asOf.violations)}.` : ""}
          </p>
          <ViolationGroup title="Open" items={openViolations} initial={5} empty="No open violation joined to this building." />
          <ViolationGroup title="Closed or unspecified" items={closedViolations.slice(0, 12)} initial={3} empty="No closed violations in the extract." />
          {closedViolations.length > 12 ? (
            <p className="mt-2 text-sm text-[#5e574c]">Showing 12 of {closedViolations.length} closed or unspecified rows.</p>
          ) : null}
        </section>

        <section id="ecb" className="mt-10 scroll-mt-16">
          <h2 className="font-heading text-3xl">ECB / OATH summonses</h2>
          <p className="mt-1 max-w-3xl text-sm text-[#5e574c]">
            Summonses DOB issued that OATH (formerly the Environmental Control Board) hears and decides. Issued
            since 2021, plus older ones still active. They are shown here only and are not part of the delay
            signal or the model. Joined on BIN, then borough-block-lot.
            {store.meta.asOf.ecb ? ` Newest summons in this copy: ${formatDate(store.meta.asOf.ecb)}.` : ""}
          </p>
          {!ecbInSnapshot ? (
            <p className="mt-3 text-sm text-[#5e574c]">
              This snapshot was built before ECB summonses were added. They appear after the next data refresh.
            </p>
          ) : (
            <>
              <div className="mt-4 flex flex-wrap gap-3">
                <div className="rounded-xl bg-[#faf7f0] px-4 py-3 ring-1 ring-[#d9d1c3]">
                  <p className="text-xs text-[#5e574c]">Open summonses</p>
                  <p className="font-heading text-2xl">{openEcb.length}</p>
                </div>
                <div className="rounded-xl bg-[#faf7f0] px-4 py-3 ring-1 ring-[#d9d1c3]">
                  <p className="text-xs text-[#5e574c]">Balance due on open summonses</p>
                  <p className="font-heading text-2xl">{formatDollars(ecbBalance)}</p>
                </div>
              </div>
              <EcbGroup title="Open" items={openEcb} initial={5} empty="No open ECB summons joined to this building." />
              <EcbGroup title="Resolved" items={resolvedEcb.slice(0, 12)} initial={3} empty="No resolved ECB summonses since 2021 in the extract." />
              {resolvedEcb.length > 12 ? (
                <p className="mt-2 text-sm text-[#5e574c]">Showing 12 of {resolvedEcb.length} resolved summonses.</p>
              ) : null}
            </>
          )}
        </section>

        <section id="complaints" className="mt-10 scroll-mt-16">
          <h2 className="font-heading text-3xl">Complaints and inspections</h2>
          <p className="mt-1 max-w-3xl text-sm text-[#5e574c]">
            {matchSentence("complaints", building.match.complaints)} A complaint is an allegation. The
            disposition says what DOB recorded after it, when a code is present.
            {store.meta.asOf.complaints ? ` Complaint records in this copy run through ${formatDate(store.meta.asOf.complaints)}.` : ""}
          </p>
          {complaints.length === 0 ? (
            <p className="mt-3 text-sm text-[#5e574c]">No complaints in the extract joined to this building.</p>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-xl ring-1 ring-[#d9d1c3]">
              <table className="w-full min-w-[44rem] text-left text-sm">
                <thead className="bg-[#faf7f0] text-[#5e574c]">
                  <tr>
                    <th className="px-3 py-2 font-medium">Entered</th>
                    <th className="px-3 py-2 font-medium">Category</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Inspected</th>
                    <th className="px-3 py-2 font-medium">Disposition</th>
                  </tr>
                </thead>
                <tbody>
                  <ShowMore as="rows" colSpan={5} initial={8} noun="complaints" one="complaint">
                    {complaints.slice(0, 25).map((complaint) => (
                      <ComplaintRow key={complaint.number || `${complaint.entered}-${complaint.category}`} complaint={complaint} />
                    ))}
                  </ShowMore>
                </tbody>
              </table>
            </div>
          )}
          {complaints.length > 25 ? (
            <p className="mt-2 text-sm text-[#5e574c]">Showing 25 of {complaints.length}.</p>
          ) : null}
        </section>

        <section id="permits" className="mt-10 scroll-mt-16">
          <h2 className="font-heading text-3xl">Permit timeline</h2>
          <p className="mt-1 text-sm text-[#5e574c]">
          {permits.length} permit rows, {building.jobs} distinct job numbers. BIS days run from filing to
          issuance. DOB NOW rows show approval status and work type, not that filing clock. Renewals stay in
          the list because both systems record them as their own rows.
          </p>
          {permits.length === 0 ? (
            <p className="mt-3 text-sm text-[#5e574c]">No permits in the extract.</p>
          ) : (
            <ol className="mt-4 space-y-3 border-l border-[#d9d1c3] pl-4">
              <ShowMore initial={8} noun="permits" one="permit">
                {permits.slice(0, 40).map((permit, index) => (
                  <PermitItem key={`${permit.job}-${permit.workType}-${permit.issued}-${index}`} permit={permit} />
                ))}
              </ShowMore>
            </ol>
          )}
          {permits.length > 40 ? (
            <p className="mt-3 text-sm text-[#5e574c]">Showing the 40 most recent of {permits.length}.</p>
          ) : null}
        </section>

        <section id="nearby" className="mt-10 scroll-mt-16">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-heading text-3xl">Nearby construction</h2>
              <p className="mt-1 text-sm text-[#5e574c]">
                Other study-area buildings within {radius} meters. The delay signal itself always uses{" "}
                {store.meta.score.nearbyMeters} meters.
              </p>
            </div>
            <div className="flex gap-1">
              {RADIUS_CHOICES.map((choice) => (
                <Link
                  key={choice}
                  href={`/building/${building.bin}?radius=${choice}`}
                  className={`rounded-full px-3 py-1 text-sm ring-1 ${choice === radius ? "bg-[#1e2a32] text-[#f6f1e6] ring-[#1e2a32]" : "bg-[#faf7f0] ring-[#d9d1c3]"}`}
                  aria-current={choice === radius ? "true" : undefined}
                >
                  {choice}m
                </Link>
              ))}
            </div>
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="h-80">
              <MapView points={points} focusBin={building.bin} />
            </div>
            <ol className="max-h-80 space-y-2 overflow-auto text-sm">
              {building.lat == null ? (
                <li className="text-[#5e574c]">This permit file has no usable coordinates, so nearby buildings cannot be listed.</li>
              ) : neighbors.length === 0 ? (
                <li className="text-[#5e574c]">No other study-area building within {radius} meters.</li>
              ) : (
                neighbors.map((item) => (
                  <li key={item.building.bin}>
                    <Link href={`/building/${item.building.bin}`} className="block rounded-lg px-2 py-1.5 hover:bg-[#faf7f0]">
                      <span className="font-medium">{item.building.address}</span>
                      <span className="mt-0.5 block text-[#5e574c]">
                        {Math.round(item.meters)}m · signal {item.building.riskTotal} · {item.recent}{" "}
                        {item.recent === 1 ? "permit" : "permits"} in the last 12 months
                      </span>
                    </Link>
                  </li>
                ))
              )}
            </ol>
          </div>
        </section>
      </main>
      <SiteFooter meta={store.meta} />
    </>
  )
}

function Glance({
  href,
  label,
  value,
  detail,
  alert,
}: {
  href: string
  label: string
  value: string
  detail: string
  alert: boolean
}) {
  return (
    <a href={href} className="block rounded-xl bg-[#faf7f0] px-4 py-3 ring-1 ring-[#d9d1c3] hover:bg-white">
      <span className="block text-xs text-[#5e574c]">{label}</span>
      <span className={`block font-heading text-3xl leading-tight ${alert ? "text-[#8d3418]" : "text-[#1c1915]"}`}>{value}</span>
      <span className="block text-xs text-[#5e574c]">{detail}</span>
    </a>
  )
}

function Bar({ value, className }: { value: number; className: string }) {
  return <span className={className} style={{ width: `${value}%` }} />
}

function Part({ color, label, points, detail }: { color: string; label: string; points: number; detail: string }) {
  return (
    <li className="grid grid-cols-[auto_1fr_auto] gap-x-2 gap-y-0.5">
      <span className={`mt-1 size-2.5 rounded-full ${color}`} />
      <span className="font-medium">{label}</span>
      <span className="font-mono">{points} pts</span>
      <span className="col-start-2 text-[#5e574c]">{detail}</span>
    </li>
  )
}

function Compare({ label, here, area }: { label: string; here: string; area: string }) {
  return (
    <div className="rounded-xl bg-[#faf7f0] px-3 py-2 ring-1 ring-[#e7e0d2]">
      <dt className="font-medium">{label}</dt>
      <dd className="mt-1 text-[#5e574c]">This building: {here}</dd>
      <dd className="text-[#5e574c]">Neighborhood: {area}</dd>
    </div>
  )
}

function num(value: number | null) {
  if (value == null) return "n/a"
  return String(Math.round(value * 10) / 10)
}

function matchSentence(label: string, counts: Building["match"]["violations"]) {
  const total = counts.bin + counts.bbl + counts.address
  if (!total) return `No ${label} in the extract joined to this building.`
  const parts = [
    counts.bin ? `${counts.bin} on BIN` : "",
    counts.bbl ? `${counts.bbl} on borough, block, and lot` : "",
    counts.address ? `${counts.address} on house number, normalized street, and ZIP` : "",
  ].filter(Boolean)
  return `${total} ${label} joined: ${parts.join("; ")}.`
}

function PermitItem({ permit }: { permit: Permit }) {
  return (
    <li className="relative">
      <span className="absolute -left-[1.3rem] top-1.5 size-2.5 rounded-full bg-[#d85a2a] ring-2 ring-[#f3efe4]" />
      <p className="font-medium">
        {formatDate(permit.issued || permit.filed)} · {permit.system === "DOB NOW" ? permit.workType || "DOB NOW" : jobLabel(permit.jobType)}
        {permit.system ? ` · ${permit.system}` : ""}
      </p>
      <p className="text-sm text-[#5e574c]">
        {workLabel(permit.workType)} · {humanToken(permit.status)}
        {permit.filingStatus ? ` · ${humanToken(permit.filingStatus)}` : ""}
        {permit.days != null ? ` · ${permit.days} days to issue` : ""}
      </p>
      <p className="text-sm text-[#5e574c]">
        {permit.contractor || "Contractor name not listed"}
        {permit.expires ? ` · expires ${formatDate(permit.expires)}` : ""}
        {permit.job ? ` · job ${permit.job}` : ""}
      </p>
      {permit.summary ? <p className="text-sm">{readableText(permit.summary)}</p> : null}
    </li>
  )
}

function ViolationGroup({ title, items, initial, empty }: { title: string; items: Violation[]; initial: number; empty: string }) {
  return (
    <div className="mt-4">
      <h3 className="text-sm font-medium">
        {title} · {items.length}
      </h3>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-[#5e574c]">{empty}</p>
      ) : (
        <ul className="mt-2 space-y-2">
          <ShowMore initial={initial} noun="violations" one="violation">
          {items.slice(0, 20).map((item, index) => (
            <li key={`${item.number}-${index}`} className="rounded-xl bg-[#faf7f0] px-3 py-2 text-sm ring-1 ring-[#e7e0d2]">
              <p className="font-medium">
                {formatDate(item.issued)} · {item.source === "safety" ? "Safety violation" : "BIS violation"} · {item.severity}
              </p>
              <p className="text-[#5e574c]">
                {item.type || item.category || "Type not listed"} · {item.status}
                {item.number ? ` · ${item.number}` : ""}
              </p>
              {item.summary ? <p className="mt-1">{readableText(item.summary)}</p> : null}
            </li>
          ))}
          </ShowMore>
        </ul>
      )}
      {items.length > 20 ? <p className="mt-2 text-sm text-[#5e574c]">The 20 most recent of {items.length} are listed.</p> : null}
    </div>
  )
}

function EcbGroup({ title, items, initial, empty }: { title: string; items: EcbSummons[]; initial: number; empty: string }) {
  const today = new Date().toISOString().slice(0, 10)
  return (
    <div className="mt-4">
      <h3 className="text-sm font-medium">
        {title} · {items.length}
      </h3>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-[#5e574c]">{empty}</p>
      ) : (
        <ul className="mt-2 space-y-2">
          <ShowMore initial={initial} noun="summonses" one="summons">
          {items.slice(0, 20).map((item, index) => (
            <li key={`${item.number}-${index}`} className="rounded-xl bg-[#faf7f0] px-3 py-2 text-sm ring-1 ring-[#e7e0d2]">
              <p className="font-medium">
                {formatDate(item.issued)} · {item.severityClass || "Class not listed"}
                {item.type && item.type !== "Unknown" ? ` · ${item.type}` : ""}
              </p>
              <p className="text-[#5e574c]">
                {item.status}
                {item.hearingStatus ? ` · Hearing ${hearingLabel(item.hearingStatus)}` : ""}
                {item.open && item.hearing
                  ? item.hearing < today
                    ? ` · Hearing was ${formatDate(item.hearing)}`
                    : ` · Hearing on ${formatDate(item.hearing)}`
                  : ""}
                {item.number ? ` · ${item.number}` : ""}
              </p>
              <p className="text-[#5e574c]">
                Penalty {formatDollars(item.penalty)} · Paid {formatDollars(item.paid)} · Balance due {formatDollars(item.balanceDue)}
              </p>
              {item.infraction || item.law ? (
                <p className="text-[#5e574c]">
                  {item.infraction ? `Infraction ${item.infraction}` : ""}
                  {item.infraction && item.law ? " · " : ""}
                  {readableText(item.law)}
                </p>
              ) : null}
              {item.summary ? <p className="mt-1">{readableText(item.summary)}</p> : null}
              {item.dobViolation ? (
                <p className="mt-1 text-xs text-[#5e574c]">
                  Also issued as DOB violation {item.dobViolation}
                  {item.linkedViolation ? ", listed under Violations." : "."}
                </p>
              ) : null}
            </li>
          ))}
          </ShowMore>
        </ul>
      )}
      {items.length > 20 ? <p className="mt-2 text-sm text-[#5e574c]">The 20 most recent of {items.length} are listed.</p> : null}
    </div>
  )
}

function ComplaintRow({ complaint }: { complaint: Complaint }) {
  const category = complaintCategory(complaint.category)
  const disposition = dispositionText(complaint.dispositionCode)
  return (
    <tr className="border-t border-[#e7e0d2] align-top">
      <td className="px-3 py-2 whitespace-nowrap">{formatDate(complaint.entered)}</td>
      <td className="px-3 py-2">
        <span className="font-mono text-xs">{complaint.category || "n/a"}</span>
        {category ? <span className="mt-0.5 block">{category}</span> : null}
      </td>
      <td className="px-3 py-2">{humanToken(complaint.status)}</td>
      <td className="px-3 py-2 whitespace-nowrap">{formatDate(complaint.inspected)}</td>
      <td className="px-3 py-2">
        <span className="font-mono text-xs">{complaint.dispositionCode || "None"}</span>
        {disposition ? <span className="mt-0.5 block">{disposition}</span> : null}
        {complaint.disposition ? <span className="mt-0.5 block text-[#5e574c]">{formatDate(complaint.disposition)}</span> : null}
      </td>
    </tr>
  )
}
