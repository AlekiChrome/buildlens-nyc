const SUFFIX: Record<string, string> = {
  STREET: "ST",
  STR: "ST",
  AVENUE: "AVE",
  AV: "AVE",
  BOULEVARD: "BLVD",
  PLACE: "PL",
  ROAD: "RD",
  DRIVE: "DR",
  LANE: "LN",
  COURT: "CT",
  TERRACE: "TER",
  PARKWAY: "PKWY",
  HIGHWAY: "HWY",
  EXPRESSWAY: "EXPY",
  PLAZA: "PLZ",
  SQUARE: "SQ",
}

const DIRECTION: Record<string, string> = {
  EAST: "E",
  WEST: "W",
  NORTH: "N",
  SOUTH: "S",
}

export function queryTokens(query: string) {
  return query
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => SUFFIX[token] || DIRECTION[token] || token)
}

export function tokenMatches(blob: string, token: string) {
  const words = blob.split(" ")
  if (words.includes(token)) return true
  if (/^\d+$/.test(token)) return false
  if (token.length < 3) return false
  return words.some((word) => word.startsWith(token))
}

export function blobMatches(blob: string, tokens: string[]) {
  return tokens.every((token) => tokenMatches(blob, token))
}
