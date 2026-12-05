import { haversine } from "@/lib/geo"
import { blobMatches, queryTokens } from "@/lib/search"
import type { Store } from "@/lib/store"
import type { Building, MapPoint, Permit } from "@/lib/types"

export type BuildingQuery = {
  q?: string
  borough?: string
  band?: string
  job?: string
  sort?: string
  page?: number
  pageSize?: number
}

export type BuildingQueryResult = {
  total: number
  page: number
  pages: number
  items: Building[]
  points: MapPoint[]
  tokens: string[]
}

const JOBS = new Set([
  "NB",
  "A1",
  "A2",
  "A3",
  "DM",
  "SG",
  "General Construction",
  "Plumbing",
  "Structural",
  "Full Demolition",
  "Foundation",
  "Sidewalk Shed",
  "Mechanical Systems",
])
const BANDS = new Set(["Quiet", "Watch", "Elevated", "High"])
const SORTS = new Set(["risk", "recent", "address", "probability"])

export function cleanQuery(input: BuildingQuery): Required<Pick<BuildingQuery, "page" | "pageSize" | "sort">> & BuildingQuery {
  const page = Math.max(1, Math.min(500, input.page || 1))
  const pageSize = Math.max(1, Math.min(100, input.pageSize || 20))
  const sort = SORTS.has(input.sort || "") ? input.sort || "risk" : "risk"
  const jobInput = (input.job || "").trim()
  const job = [...JOBS].find((code) => code.toLowerCase() === jobInput.toLowerCase()) || ""
  return {
    q: (input.q || "").trim().slice(0, 120),
    borough: input.borough || "",
    band: BANDS.has(input.band || "") ? input.band : "",
    job,
    sort,
    page,
    pageSize,
  }
}

function rank(building: Building, tokens: string[], digits: string) {
  let score = 0
  if (digits && building.bin === digits) score += 1000
  if (digits && building.bbl === digits) score += 1000
  const house = tokens.find((token) => /^\d+$/.test(token) && token.length < 7)
  if (house && building.house.replace(/\D/g, "").startsWith(house)) score += 40
  score += building.riskTotal / 100
  return score
}

export function queryBuildings(store: Store, raw: BuildingQuery): BuildingQueryResult {
  const query = cleanQuery(raw)
  const tokens = query.q ? queryTokens(query.q) : []
  const digits = (query.q || "").replace(/\D/g, "")
  let rows = store.buildings
  if (query.borough) rows = rows.filter((building) => building.borough === query.borough)
  if (query.band) rows = rows.filter((building) => building.riskBand === query.band)
  if (query.job) {
    rows = rows.filter((building) =>
      (store.permits[building.bin] || []).some(
        (permit) => permit.jobType === query.job || permit.workType === query.job
      )
    )
  }
  if (tokens.length) {
    rows = rows.filter(
      (building) =>
        building.bin === digits || building.bbl === digits || blobMatches(building.search, tokens)
    )
  }
  const sorted = [...rows].sort((a, b) => {
    if (tokens.length) {
      const delta = rank(b, tokens, digits) - rank(a, tokens, digits)
      if (delta) return delta
    }
    if (query.sort === "address") return a.address.localeCompare(b.address)
    if (query.sort === "recent") return (b.lastIssued || "").localeCompare(a.lastIssued || "")
    if (query.sort === "probability") return (b.probability || 0) - (a.probability || 0)
    return b.riskTotal - a.riskTotal || b.openViolations - a.openViolations
  })
  const pages = Math.max(1, Math.ceil(sorted.length / query.pageSize))
  const page = Math.min(query.page, pages)
  const start = (page - 1) * query.pageSize
  return {
    total: sorted.length,
    page,
    pages,
    items: sorted.slice(start, start + query.pageSize),
    points: sorted
      .filter((building) => building.lat != null && building.lng != null)
      .map((building) => ({
        bin: building.bin,
        lat: building.lat as number,
        lng: building.lng as number,
        risk: building.riskTotal,
        address: building.address,
        borough: building.borough,
        openViolations: building.openViolations,
      })),
    tokens,
  }
}

export function nearbyBuildings(store: Store, bin: string, radius: number) {
  const origin = store.byBin.get(bin)
  if (!origin || origin.lat == null || origin.lng == null) return []
  const asOf = store.meta.asOf.permits
  const cutoff = shiftMonths(asOf, -12)
  return store.buildings
    .filter((building) => building.bin !== bin && building.lat != null && building.lng != null)
    .map((building) => {
      const meters = haversine(origin.lat as number, origin.lng as number, building.lat as number, building.lng as number)
      const recent = (store.permits[building.bin] || []).filter((permit) => {
        const issued = permit.issued || permit.filed
        return issued && cutoff && issued >= cutoff && (!asOf || issued <= asOf)
      }).length
      return { building, meters, recent }
    })
    .filter((item) => item.meters <= radius)
    .sort((a, b) => a.meters - b.meters)
    .slice(0, 40)
}

function shiftMonths(iso: string | null, months: number) {
  if (!iso) return null
  const [year, month, day] = iso.split("-").map(Number)
  if (!year || !month || !day) return null
  const date = new Date(Date.UTC(year, month - 1 + months, 1))
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
  const clamped = Math.min(day, last)
  const y = date.getUTCFullYear()
  const m = String(date.getUTCMonth() + 1).padStart(2, "0")
  const d = String(clamped).padStart(2, "0")
  return `${y}-${m}-${d}`
}

export function windowCount(permits: Permit[], asOf: string | null) {
  if (!asOf) return { inside: 0, dated: 0 }
  let inside = 0
  let dated = 0
  for (const permit of permits) {
    if (!permit.expires || !permit.issued) continue
    dated += 1
    const status = permit.status || ""
    if (permit.expires >= asOf && (status.includes("ISSUED") || status === "")) inside += 1
  }
  return { inside, dated }
}

export function publicBuilding(building: Building) {
  return {
    bin: building.bin,
    bbl: building.bbl,
    address: building.address,
    borough: building.borough,
    zip: building.zip,
    nta: building.nta,
    communityBoard: building.communityBoard,
    lat: building.lat,
    lng: building.lng,
    residential: building.residential,
    permitRows: building.permitRows,
    jobs: building.jobs,
    openViolations: building.openViolations,
    complaints: building.complaints,
    complaintsOpen: building.complaintsOpen,
    lastIssued: building.lastIssued,
    riskTotal: building.riskTotal,
    riskBand: building.riskBand,
    riskParts: building.riskParts,
    probability: building.probability,
  }
}

export function readSearchParams(input: Record<string, string | string[] | undefined>): BuildingQuery {
  const one = (key: string) => {
    const value = input[key]
    return Array.isArray(value) ? value[0] : value
  }
  return {
    q: one("q"),
    borough: one("borough"),
    band: one("band"),
    job: one("job"),
    sort: one("sort"),
    page: Number(one("page") || "1"),
  }
}

export const RADIUS_CHOICES = [100, 200, 400, 800] as const

export function cleanRadius(value: string | undefined) {
  const radius = Number(value || "200")
  return (RADIUS_CHOICES as readonly number[]).includes(radius) ? radius : 200
}
