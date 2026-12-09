export type RiskParts = {
  violations: number
  complaints: number
  permits: number
  drag: number
  nearby: number
}

export type RiskInputs = {
  openHigh: number
  openModerate: number
  openStandard: number
  complaints24m: number
  complaintsOpen: number
  permits24m: number
  nbOrDm24m: number
  buildingMedianDays: number | null
  areaMedianDays: number | null
  nearbyPermits12m: number | null
}

export type Factor = {
  key: string
  label: string
  contribution: number
}

export type SimilarBuilding = {
  bin: string
  address: string
  risk: number
  permits: number
}

export type Building = {
  bin: string
  bbl: string
  address: string
  house: string
  street: string
  borough: string
  zip: string
  nta: string
  communityBoard: string
  lat: number | null
  lng: number | null
  residential: boolean | null
  buildingType: string
  search: string
  permitRows: number
  jobs: number
  openViolations: number
  complaints: number
  complaintsOpen: number
  /** Missing in snapshots built before ECB summonses were added. */
  ecbOpen?: number
  ecbBalanceDue?: number
  lastIssued: string | null
  riskTotal: number
  riskBand: "Quiet" | "Watch" | "Elevated" | "High" | string
  riskParts: RiskParts
  riskInputs: RiskInputs
  probability: number | null
  factors: Factor[]
  features: Record<string, number>
  comparison: {
    areaName: string
    areaBuildings: number
    areaMedianRisk: number | null
    areaMedianDays: number | null
    areaOpenRate: number | null
    areaMedianComplaints: number | null
    similar: SimilarBuilding[]
  }
  match: {
    violations: { bin: number; bbl: number; address: number }
    complaints: { bin: number; bbl: number; address: number }
  }
}

export type Permit = {
  job: string
  jobType: string
  workType: string
  system: string
  summary: string
  status: string
  filingStatus: string
  permitType: string
  filed: string | null
  issued: string | null
  expires: string | null
  contractor: string
  days: number | null
}

export type Violation = {
  source: "bis" | "safety"
  number: string
  issued: string | null
  disposition: string | null
  status: string
  category: string
  type: string
  severity: string
  open: boolean
  summary: string
  match: "bin" | "bbl" | "address"
}

export type EcbSummons = {
  number: string
  issued: string | null
  hearing: string | null
  status: "Active" | "Resolved" | "Unspecified"
  open: boolean
  severityClass: string
  type: string
  hearingStatus: string
  certificationStatus: string
  penalty: number | null
  paid: number | null
  balanceDue: number | null
  infraction: string
  law: string
  summary: string
  dobViolation: string
  linkedViolation: boolean
  match: "bin" | "bbl" | "address"
}

export type Complaint = {
  number: string
  status: string
  entered: string | null
  category: string
  disposition: string | null
  dispositionCode: string
  inspected: string | null
  open: boolean
  match: "bin" | "bbl" | "address"
}

export type Meta = {
  generatedAt: string
  windowStart: string
  windowEnd: string
  windowReason: string
  zips: { zip: string; label: string }[]
  asOf: { permits: string | null; violations: string | null; complaints: string | null; ecb?: string | null }
  counts: {
    buildings: number
    permitRows: number
    violations: number
    complaints: number
    openViolations: number
    ecb?: number
    ecbOpen?: number
  }
  match: {
    violations: { bin: number; bbl: number; address: number; unmatched: number }
    complaints: { bin: number; bbl: number; address: number; unmatched: number }
  }
  quality: {
    negativeOrExtremeDurations: number
    permitsMissingIssuance: number
    coordinateSwaps: number
    duplicateViolationRows: number
    unexpectedResidential: string[]
  }
  examples: { bin: string; label: string; address: string }[]
  sources: { id: string; name: string; url: string; note: string }[]
  score: { nearbyMeters: number; caps: Record<string, number> }
  omitted: string
}

export type ModelFeature = {
  key: string
  label: string
  mean: number
  std: number
  coefficient: number
}

export type CalibrationBin = {
  from: number
  to: number
  count: number
  meanPredicted: number
  observedRate: number
}

export type Model = {
  outcome: string
  outcomeDetail: string
  intercept: number
  features: ModelFeature[]
  metrics: {
    auc: number | null
    brier: number
    logLoss: number
    baselineBrier: number
    neighborhoodBaselineBrier: number
    baseRate: number
    trainSize: number
    testSize: number
    trainPositiveRate: number
    testPositiveRate: number
    epochs: number
    trainLogLoss: number
    calibration: CalibrationBin[]
  } | null
  productionEpochs: number
  productionLogLoss: number
  reading: string
  seed: number
  holdoutFraction: number
}

export type Analytics = {
  permitsByMonth: ({ month: string } & Record<string, string | number>)[]
  years: { year: string; count: number }[]
  seasonality: { month: number; average: number }[]
  jobTypes: { code: string; count: number; medianDays: number | null; withDates: number }[]
  boroughs: {
    borough: string
    buildings: number
    permits: number
    openViolationRate: number
    medianDays: number | null
  }[]
  ntas: {
    nta: string
    borough: string
    buildings: number
    permits: number
    nb12: number
    a112: number
    openRate: number
    medianDays: number | null
  }[]
  contractors: {
    name: string
    permits: number
    buildings: number
    buildingsWithOpenViolation: number
    medianDays: number | null
  }[]
  violationMonths: { month: string; count: number }[]
  complaintMonths: { month: string; count: number }[]
  bisTypes: { label: string; open: number; closed: number }[]
  safetyTypes: { label: string; open: number; closed: number }[]
}

export type MapPoint = {
  bin: string
  lat: number
  lng: number
  risk: number
  address: string
  borough: string
  openViolations: number
}
