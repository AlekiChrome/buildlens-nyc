import { cleanRadius, nearbyBuildings, publicBuilding } from "@/lib/queries"
import { extractReady, getStore } from "@/lib/store"

export async function GET(request: Request, context: { params: Promise<{ bin: string }> }) {
  if (!extractReady()) return Response.json({ error: "Study extract is not loaded." }, { status: 503 })
  const { bin } = await context.params
  if (!/^\d{5,8}$/.test(bin)) return Response.json({ error: "BIN must be digits." }, { status: 400 })
  const store = getStore()
  if (!store.byBin.has(bin)) return Response.json({ error: "Building is not in the study extract." }, { status: 404 })
  const radius = cleanRadius(new URL(request.url).searchParams.get("radius") || "200")
  const neighbors = nearbyBuildings(store, bin, radius).map((item) => ({
    meters: Math.round(item.meters),
    recentPermits12m: item.recent,
    ...publicBuilding(item.building),
  }))
  return Response.json(
    { bin, radius, neighbors },
    { headers: { "cache-control": "public, max-age=300" } }
  )
}
