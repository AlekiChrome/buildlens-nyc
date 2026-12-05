import codes from "@/data/codes.json"

const categories = codes.categories as Record<string, string>
const dispositions = codes.dispositions as Record<string, string>

/** Names taken from the permit dataset's own column descriptions. */
export const JOB_TYPES: Record<string, string> = {
  NB: "New building",
  A1: "Alteration type 1",
  A2: "Alteration type 2",
  A3: "Alteration type 3",
  DM: "Demolition",
  SG: "Sign",
}

/** The permit column description names these four. Other codes stay as published. */
export const WORK_TYPES: Record<string, string> = {
  PL: "Plumbing",
  BL: "Boiler",
  MH: "Mechanical",
  OT: "Other construction equipment",
}

export function jobLabel(code: string) {
  if (!code) return "Job type not listed"
  return JOB_TYPES[code] ? `${JOB_TYPES[code]} (${code})` : code
}

export function workLabel(code: string) {
  if (!code) return "Work type not listed"
  return WORK_TYPES[code] ? `${WORK_TYPES[code]} (${code})` : code
}

export function complaintCategory(code: string) {
  if (!code) return ""
  return categories[code] || categories[code.replace(/^0+/, "")] || ""
}

export function dispositionText(code: string) {
  if (!code) return ""
  return dispositions[code] || ""
}

export const CODE_SOURCES = {
  categorySource: codes.categorySource,
  categoryUrl: codes.categoryUrl,
  dispositionSource: codes.dispositionSource,
  dispositionUrl: codes.dispositionUrl,
}
