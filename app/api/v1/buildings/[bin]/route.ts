import { publicBuilding, windowCount } from "@/lib/queries"
import { extractReady, getStore } from "@/lib/store"

export async function GET(_request: Request, context: { params: Promise<{ bin: string }> }) {
  if (!extractReady()) return Response.json({ error: "Study extract is not loaded." }, { status: 503 })
  const { bin } = await context.params
  if (!/^\d{5,8}$/.test(bin)) return Response.json({ error: "BIN must be digits." }, { status: 400 })
  const store = getStore()
  const building = store.byBin.get(bin)
  if (!building) return Response.json({ error: "Building is not in the study extract." }, { status: 404 })
  const permits = store.permits[bin] || []
  return Response.json(
    {
      ...publicBuilding(building),
      buildingType: building.buildingType,
      riskInputs: building.riskInputs,
      factors: building.factors,
      comparison: building.comparison,
      match: building.match,
      permittedWindow: windowCount(permits, store.meta.asOf.permits),
      permits: permits.slice(0, 100),
      violations: (store.violations[bin] || []).slice(0, 100),
      complaints: (store.complaints[bin] || []).slice(0, 100),
      ecb: (store.ecb[bin] || []).slice(0, 100),
    },
    { headers: { "cache-control": "public, max-age=300" } }
  )
}
