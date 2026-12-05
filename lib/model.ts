import type { Model } from "@/lib/types"

export function probability(features: Record<string, number>, model: Model): number {
  let z = model.intercept
  for (const feature of model.features) {
    const value = features[feature.key] ?? 0
    const scale = feature.std || 1
    z += feature.coefficient * ((value - feature.mean) / scale)
  }
  const clipped = Math.max(-30, Math.min(30, z))
  return 1 / (1 + Math.exp(-clipped))
}
