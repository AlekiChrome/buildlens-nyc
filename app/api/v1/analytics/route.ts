import { extractReady, getStore } from "@/lib/store"

export async function GET() {
  if (!extractReady()) return Response.json({ error: "Study extract is not loaded." }, { status: 503 })
  const store = getStore()
  return Response.json(
    { meta: store.meta, analytics: store.analytics },
    { headers: { "cache-control": "public, max-age=300" } }
  )
}
