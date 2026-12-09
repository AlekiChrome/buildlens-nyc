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
