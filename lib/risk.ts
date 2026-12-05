import type { RiskInputs, RiskParts } from "@/lib/types"

export type RiskResult = {
  total: number
  band: "Quiet" | "Watch" | "Elevated" | "High"
  parts: RiskParts
}

function clamp(value: number, low: number, high: number) {
  return Math.max(low, Math.min(high, value))
}

function round1(value: number) {
  return Math.floor(value * 10 + 0.5) / 10
}

function roundHalfUp(value: number) {
  return Math.floor(value + 0.5)
}

export function riskBand(total: number): RiskResult["band"] {
  if (total >= 75) return "High"
  if (total >= 50) return "Elevated"
  if (total >= 25) return "Watch"
  return "Quiet"
}

/** Same weights as pipeline/ingest.py. Caps are 34 + 18 + 18 + 15 + 15. */
export function delayRisk(inputs: RiskInputs): RiskResult {
  const violations = round1(
    clamp(inputs.openHigh * 12 + inputs.openModerate * 7 + inputs.openStandard * 4, 0, 34)
  )
  const complaints = round1(clamp(inputs.complaints24m * 1.5 + inputs.complaintsOpen * 3, 0, 18))
  const permits = round1(clamp(inputs.permits24m * 1.2 + inputs.nbOrDm24m * 3, 0, 18))
  let drag = 0
  if (inputs.buildingMedianDays != null && inputs.areaMedianDays != null) {
    const delta = inputs.buildingMedianDays - inputs.areaMedianDays
    drag = delta <= 0 ? 0 : round1(clamp((delta / 90) * 15, 0, 15))
  }
  const nearby =
    inputs.nearbyPermits12m == null ? 0 : round1(clamp((inputs.nearbyPermits12m / 40) * 15, 0, 15))
  const total = clamp(roundHalfUp(violations + complaints + permits + drag + nearby), 0, 100)
  return {
    total,
    band: riskBand(total),
    parts: { violations, complaints, permits, drag, nearby },
  }
}
