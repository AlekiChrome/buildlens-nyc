import { extractReady, getStore } from "@/lib/store"

export async function GET() {
  if (!extractReady()) return Response.json({ error: "Study extract is not loaded." }, { status: 503 })
  return Response.json(getStore().model, { headers: { "cache-control": "public, max-age=300" } })
}
