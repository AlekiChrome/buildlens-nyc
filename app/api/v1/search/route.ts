import { publicBuilding, queryBuildings } from "@/lib/queries"
import { extractReady, getStore } from "@/lib/store"

export async function GET(request: Request) {
  if (!extractReady()) return Response.json({ error: "Study extract is not loaded." }, { status: 503 })
  const url = new URL(request.url)
  const limit = Number(url.searchParams.get("limit") || "25")
  const offset = Number(url.searchParams.get("offset") || "0")
  const pageSize = Number.isFinite(limit) ? Math.max(1, Math.min(100, limit)) : 25
  const safeOffset = Number.isFinite(offset) ? Math.max(0, Math.min(5000, offset)) : 0
  const page = Math.floor(safeOffset / pageSize) + 1
  const result = queryBuildings(getStore(), {
    q: url.searchParams.get("q") || "",
    borough: url.searchParams.get("borough") || "",
    band: url.searchParams.get("band") || "",
    job: url.searchParams.get("job") || "",
    sort: url.searchParams.get("sort") || "risk",
    page,
    pageSize,
  })
  return Response.json(
    {
      total: result.total,
      limit: pageSize,
      offset: (result.page - 1) * pageSize,
      buildings: result.items.map(publicBuilding),
    },
    { headers: { "cache-control": "public, max-age=300" } }
  )
}
