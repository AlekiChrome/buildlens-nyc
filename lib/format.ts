const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

export function formatDate(value: string | null | undefined) {
  if (!value) return "Not dated"
  const [year, month, day] = value.split("-").map(Number)
  if (!year || !month || !day) return value
  return `${MONTHS[month - 1]} ${day}, ${year}`
}

export function formatMonth(value: string) {
  const [year, month] = value.split("-").map(Number)
  if (!year || !month) return value
  return `${MONTHS[month - 1]} ${year}`
}

export function formatNumber(value: number) {
  return new Intl.NumberFormat("en-US").format(value)
}

export function formatDollars(value: number | null | undefined) {
  if (value == null) return "n/a"
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value)
}

export function formatPercent(value: number | null | undefined, digits = 0) {
  if (value == null || Number.isNaN(value)) return "n/a"
  return `${(value * 100).toFixed(digits)}%`
}

export function humanToken(value: string) {
  if (!value) return "Not listed"
  return value
    .toLowerCase()
    .replace(/(^|[\s-])(\w)/g, (_match, boundary: string, letter: string) => boundary + letter.toUpperCase())
}

export function bandTone(band: string) {
  if (band === "High") return "bg-[#8d3418] text-[#f6f1e6]"
  if (band === "Elevated") return "bg-[#d85a2a] text-[#1c1915]"
  if (band === "Watch") return "bg-[#e4c27a] text-[#1c1915]"
  return "bg-[#d5e4e1] text-[#143f3c]"
}

export function residentialLabel(value: boolean | null) {
  if (value === true) return "Residential"
  if (value === false) return "Not residential"
  return "Use not listed"
}

export const BOROUGHS = ["Manhattan", "Bronx", "Brooklyn", "Queens", "Staten Island"] as const

export const BANDS = ["Quiet", "Watch", "Elevated", "High"] as const

// Acronyms and codes that stay in capitals when DOB text is sentence-cased.
const KEEP_UPPER = new Set([
  "DOB", "NYC", "NY", "BC", "ECB", "OATH", "BIS", "ZR", "NB", "ALT", "DM", "LL", "TCO", "CO", "FDNY", "HPD",
  "DEP", "DOT", "NOV", "SWO", "PE", "RA", "HVAC", "ID", "MDL", "OSHA", "LLC", "INC", "CORP", "AKA", "PW",
  "SST", "SSM", "GC", "TPP", "CCD", "FISP", "UL", "ADA", "AOR", "CBO",
])

/**
 * DOB descriptions often arrive in all capitals. Turn mostly-capital text into sentence case,
 * keeping acronyms and anything with a digit (code sections, exposures, job numbers) as written.
 * Mixed-case text is returned unchanged.
 */
export function readableText(value: string | null | undefined) {
  if (!value) return ""
  const letters = value.replace(/[^A-Za-z]/g, "")
  if (letters.length < 4) return value
  const upper = letters.replace(/[^A-Z]/g, "").length
  if (upper / letters.length <= 0.7) return value
  const words = value.split(/(\s+)/).map((token) => {
    if (/^\s+$/.test(token) || /\d/.test(token)) return token
    const core = token.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, "").toUpperCase()
    if (KEEP_UPPER.has(core)) return token
    if (core === "I") return token
    return token.toLowerCase()
  })
  return words
    .join("")
    .replace(/(^[^A-Za-z]*|[.!?]\s+)([a-z])/g, (_match, lead: string, letter: string) => lead + letter.toUpperCase())
}

const HEARING_WORDS: Record<string, string> = {
  "IN VIOLATION": "in violation",
  DISMISSED: "dismissed",
  DEFAULT: "default, respondent did not appear",
  PENDING: "pending",
  "WRITTEN OFF": "written off",
  "CURED/IN-VIO": "cured, in violation",
  "ADMIT/IN-VIO": "admitted, in violation",
  "STIPULATION/IN-VIO": "stipulation, in violation",
}

/** OATH hearing status in plain words. Codes not listed here are shown as DOB writes them. */
export function hearingLabel(value: string | null | undefined) {
  const code = (value || "").trim().toUpperCase()
  if (!code) return ""
  if (HEARING_WORDS[code]) return HEARING_WORDS[code]
  if (code.endsWith("/IN-VIO")) return `${code.slice(0, -"/IN-VIO".length)}, in violation`
  return code
}
