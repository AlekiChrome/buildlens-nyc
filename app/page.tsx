import Link from "next/link"
import type { Metadata } from "next"
import { ChevronDown } from "lucide-react"
import type { ReactNode } from "react"

import { MapView } from "@/components/map-view"
import { ResultsSwitch } from "@/components/results-switch"
import { MissingExtract } from "@/components/missing-extract"
import { SiteFooter } from "@/components/site-footer"
import { SiteHeader } from "@/components/site-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { BANDS, BOROUGHS, bandTone, formatDate, formatDollars, formatNumber } from "@/lib/format"
import { JOB_TYPES } from "@/lib/labels"
import { cleanQuery, queryBuildings, readSearchParams } from "@/lib/queries"
import { extractReady, getStore } from "@/lib/store"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "BuildLens NYC",
  description:
    "Construction permits, DOB violations, and a transparent delay signal for a study area of New York City.",
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  if (!extractReady()) {
    return (
      <>
        <SiteHeader />
        <MissingExtract />
      </>
    )
  }
  const store = getStore()
  const raw = await searchParams
  const filters = cleanQuery(readSearchParams(raw))
  const activeFilters = [
    filters.borough,
    filters.band,
    filters.job,
    filters.sort && filters.sort !== "risk" ? filters.sort : "",
  ].filter(Boolean).length
  const result = queryBuildings(store, filters)
  const current: Record<string, string> = {}
  if (filters.q) current.q = filters.q
  if (filters.borough) current.borough = filters.borough
  if (filters.band) current.band = filters.band
  if (filters.job) current.job = filters.job
  if (filters.sort && filters.sort !== "risk") current.sort = filters.sort
  const start = result.total === 0 ? 0 : (result.page - 1) * (filters.pageSize || 20) + 1
  const end = Math.min(result.total, result.page * (filters.pageSize || 20))
  const mapPoints =
    result.points.length <= 2500
      ? result.points
      : result.points.filter((_, index) => index % Math.ceil(result.points.length / 2500) === 0).slice(0, 2500)

  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto max-w-7xl px-4 py-6">
        <div className="max-w-3xl">
          <p className="font-mono text-xs tracking-[0.16em] text-[#8d3418]">
            DOB STUDY EXTRACT · through {formatDate(store.meta.asOf.permits)}
          </p>
          <h1 className="mt-2 font-heading text-4xl leading-tight text-[#1c1915] sm:text-5xl">
            Filings, violations, and a delay signal you can open up.
          </h1>
          <p className="mt-3 max-w-2xl text-[#5e574c]">
            Search an address, BIN, or BBL in the study area. BuildLens joins DOB NOW and BIS permits
            to violations and complaints, then shows how that building compares with its neighborhood.
          </p>
        </div>

        <ul className="mt-4 flex flex-wrap gap-2">
          {store.meta.examples.map((example) => (
            <li key={example.bin}>
              <Link
                href={`/building/${example.bin}`}
                className="inline-flex items-center gap-2 rounded-full bg-[#faf7f0] px-3 py-1.5 text-sm ring-1 ring-[#d9d1c3] hover:ring-[#0f6b64]"
              >
                <span className="text-[#5e574c]">{example.label}</span>
                <span className="font-medium text-[#1c1915]">{example.address}</span>
              </Link>
            </li>
          ))}
        </ul>

        <form action="/" className="mt-6 grid gap-3 rounded-2xl bg-[#faf7f0] p-3 ring-1 ring-[#d9d1c3] md:grid-cols-[1.4fr_repeat(4,minmax(0,0.7fr))_auto] md:items-end">
          <label className="sr-only" htmlFor="q">
            Address, BIN, or BBL
          </label>
          <Input
            id="q"
            name="q"
            defaultValue={filters.q}
            placeholder="123 Main Street, BIN, or BBL"
            className="h-10 bg-white"
          />
          <input
            id="filters-toggle"
            type="checkbox"
            className="peer sr-only md:hidden"
            defaultChecked={activeFilters > 0}
          />
          <label
            htmlFor="filters-toggle"
            className="flex h-10 cursor-pointer items-center justify-between rounded-lg border border-[#d9d1c3] bg-white px-3 text-sm font-medium text-[#1c1915] peer-focus-visible:ring-2 peer-focus-visible:ring-[#0f6b64] md:hidden"
          >
            <span>
              Filters{activeFilters > 0 ? ` · ${activeFilters} on` : ""}
            </span>
            <ChevronDown aria-hidden="true" className="size-4" />
          </label>
          <div className="grid gap-3 max-md:hidden max-md:peer-checked:grid md:contents">
          <FilterSelect name="borough" label="Borough" defaultValue={filters.borough || ""}>
            <option value="">All boroughs</option>
            {BOROUGHS.map((borough) => (
              <option key={borough}>{borough}</option>
            ))}
          </FilterSelect>
          <FilterSelect name="band" label="Signal" defaultValue={filters.band || ""}>
            <option value="">Any signal</option>
            {BANDS.map((band) => (
              <option key={band}>{band}</option>
            ))}
          </FilterSelect>
          <FilterSelect name="job" label="Job type" defaultValue={filters.job || ""}>
            <option value="">Any job</option>
            {Object.entries(JOB_TYPES).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
            {["General Construction", "Plumbing", "Structural", "Foundation", "Full Demolition", "Sidewalk Shed", "Mechanical Systems"].map((label) => (
              <option key={label} value={label}>
                {label}
              </option>
            ))}
          </FilterSelect>
          <FilterSelect name="sort" label="Sort" defaultValue={filters.sort || "risk"}>
            <option value="risk">Delay signal</option>
            <option value="probability">Model probability</option>
            <option value="recent">Latest permit</option>
            <option value="address">Address</option>
          </FilterSelect>
          </div>
          <Button type="submit" className="h-10">
            Search
          </Button>
        </form>

        <p className="mt-3 text-sm text-[#5e574c]">
          The study covers {formatNumber(store.meta.counts.buildings)} buildings in{" "}
          {store.meta.zips.map((zip) => zip.zip).join(", ")}. ZIP names such as Williamsburg are common
          names, not official boundaries. Neighborhoods on a profile use the permit&apos;s NTA.
        </p>

        <ResultsSwitch
          list={
            <>
                <div className="mb-3 flex items-baseline justify-between gap-3">
                  <h2 className="font-heading text-2xl">Buildings</h2>
                  <p className="text-sm text-[#5e574c]">
                    {result.total === 0 ? "No matches" : `${formatNumber(start)}–${formatNumber(end)} of ${formatNumber(result.total)}`}
                  </p>
                </div>
                {result.items.length === 0 ? (
                  <div className="rounded-xl bg-[#faf7f0] p-5 text-sm text-[#5e574c] ring-1 ring-[#d9d1c3]">
                    Nothing in this extract matches. Try a house number and street, a BIN, or a 10-digit BBL.
                    Coverage is the eight study ZIP codes, not every address in the city.
                  </div>
                ) : (
                  <ol className="divide-y divide-[#e7e0d2] overflow-hidden rounded-xl bg-[#faf7f0] ring-1 ring-[#d9d1c3]">
                    {result.items.map((building) => (
                      <li key={building.bin}>
                        <Link href={`/building/${building.bin}`} className="flex items-start justify-between gap-3 px-3 py-3 hover:bg-[#f3efe4]">
                          <span>
                            <span className="block font-medium text-[#1c1915]">{building.address}</span>
                            <span className="mt-0.5 block text-sm text-[#5e574c]">
                              {building.borough} · {building.nta}
                            </span>
                            <span className="mt-1 flex flex-wrap gap-x-2 font-mono text-xs text-[#5e574c]">
                              <span className="whitespace-nowrap">BIN {building.bin}</span>
                              {building.bbl ? <span className="whitespace-nowrap">BBL {building.bbl}</span> : null}
                            </span>
                          </span>
                          <span className="shrink-0 text-right">
                            <Badge className={bandTone(building.riskBand)}>{building.riskTotal}</Badge>
                            <span className="mt-1 block whitespace-nowrap text-xs text-[#5e574c]">
                              {formatNumber(building.openViolations)} open {building.openViolations === 1 ? "violation" : "violations"}
                            </span>
                            {building.ecbOpen ? (
                              <span className="block whitespace-nowrap text-xs font-medium text-[#8d3418]">
                                {building.ecbOpen} open ECB
                                {building.ecbBalanceDue ? ` · ${formatDollars(building.ecbBalanceDue)} due` : ""}
                              </span>
                            ) : null}
                            <span className="block whitespace-nowrap text-xs text-[#5e574c]">
                              {formatNumber(building.permitRows)} {building.permitRows === 1 ? "permit" : "permits"}
                            </span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ol>
                )}
                {result.pages > 1 ? (
                  <div className="mt-3 flex items-center justify-between text-sm">
                    <PageLink current={current} page={result.page - 1} disabled={result.page <= 1}>
                      Previous
                    </PageLink>
                    <span className="text-[#5e574c]">
                      Page {result.page} of {result.pages}
                    </span>
                    <PageLink current={current} page={result.page + 1} disabled={result.page >= result.pages}>
                      Next
                    </PageLink>
                  </div>
                ) : null}
                <p className="mt-3 text-xs text-[#5e574c]">
                  Latest permit in view {formatDate(store.meta.asOf.permits)}. The list and the map are the same
                  filter.
                </p>
            </>
          }
          map={
            <>
                <div className="h-[70vh] min-h-[420px] lg:h-[calc(100vh-6.5rem)] lg:min-h-0">
                  <MapView points={mapPoints} />
                </div>
                {result.points.length > mapPoints.length ? (
                  <p className="mt-2 text-xs text-[#5e574c]">
                    Map draws {formatNumber(mapPoints.length)} of {formatNumber(result.points.length)} located buildings so the page stays usable. The count above is the full filter.
                  </p>
                ) : null}
            </>
          }
        />
      </main>
      <SiteFooter meta={store.meta} />
    </>
  )
}

function FilterSelect({
  name,
  label,
  defaultValue,
  children,
}: {
  name: string
  label: string
  defaultValue: string
  children: ReactNode
}) {
  return (
    <label className="block text-xs text-[#5e574c]">
      {label}
      <span className="relative mt-1 block">
        <select
          name={name}
          defaultValue={defaultValue}
          className="h-10 w-full appearance-none rounded-lg border border-[#d9d1c3] bg-white pr-10 pl-2 text-sm text-[#1c1915]"
        >
          {children}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-[#1c1915]"
        />
      </span>
    </label>
  )
}

function PageLink({
  current,
  page,
  disabled,
  children,
}: {
  current: Record<string, string>
  page: number
  disabled: boolean
  children: ReactNode
}) {
  if (disabled) return <span className="text-[#b3aa9c]">{children}</span>
  const params = new URLSearchParams(current)
  if (page > 1) params.set("page", String(page))
  else params.delete("page")
  const href = params.size ? `/?${params}` : "/"
  return (
    <Link href={href} className="font-medium text-[#0f6b64] hover:underline">
      {children}
    </Link>
  )
}
