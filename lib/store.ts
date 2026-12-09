import { readFileSync, statSync } from "node:fs"
import path from "node:path"

import type {
  Analytics,
  Building,
  Complaint,
  EcbSummons,
  Meta,
  Model,
  Permit,
  Violation,
} from "@/lib/types"

export type Store = {
  meta: Meta
  model: Model
  analytics: Analytics
  buildings: Building[]
  byBin: Map<string, Building>
  permits: Record<string, Permit[]>
  violations: Record<string, Violation[]>
  complaints: Record<string, Complaint[]>
  /** Empty when the snapshot was built before ECB summonses were added. */
  ecb: Record<string, EcbSummons[]>
}

let cache: { mtime: number; store: Store } | null = null

function readJson<T>(name: string): T {
  const file = path.join(process.cwd(), "data", name)
  return JSON.parse(readFileSync(file, "utf8")) as T
}

function readOptionalJson<T>(name: string, fallback: T): T {
  try {
    return readJson<T>(name)
  } catch {
    return fallback
  }
}

export function extractReady() {
  try {
    statSync(path.join(process.cwd(), "data", "meta.json"))
    statSync(path.join(process.cwd(), "data", "buildings.json"))
    return true
  } catch {
    return false
  }
}

export function getStore(): Store {
  const stamp = statSync(path.join(process.cwd(), "data", "meta.json")).mtimeMs
  if (cache && cache.mtime === stamp) return cache.store
  const buildings = readJson<Building[]>("buildings.json")
  const store: Store = {
    meta: readJson<Meta>("meta.json"),
    model: readJson<Model>("model.json"),
    analytics: readJson<Analytics>("analytics.json"),
    buildings,
    byBin: new Map(buildings.map((building) => [building.bin, building])),
    permits: readJson<Record<string, Permit[]>>("permits.json"),
    violations: readJson<Record<string, Violation[]>>("violations.json"),
    complaints: readJson<Record<string, Complaint[]>>("complaints.json"),
    ecb: readOptionalJson<Record<string, EcbSummons[]>>("ecb.json", {}),
  }
  cache = { mtime: stamp, store }
  return store
}
