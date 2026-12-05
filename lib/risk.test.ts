import assert from "node:assert/strict"
import test from "node:test"

import { delayRisk } from "./risk.ts"
import { probability } from "./model.ts"
import { blobMatches, queryTokens } from "./search.ts"
import { haversine } from "./geo.ts"
import type { Model } from "./types.ts"

const mix = {
  openHigh: 1,
  openModerate: 0,
  openStandard: 0,
  complaints24m: 2,
  complaintsOpen: 1,
  permits24m: 4,
  nbOrDm24m: 1,
  buildingMedianDays: 100,
  areaMedianDays: 40,
  nearbyPermits12m: 20,
}

test("delay signal matches the documented example", () => {
  const result = delayRisk(mix)
  assert.equal(result.parts.violations, 12)
  assert.equal(result.parts.complaints, 6)
  assert.equal(result.parts.permits, 7.8)
  assert.equal(result.parts.drag, 10)
  assert.equal(result.parts.nearby, 7.5)
  assert.equal(result.total, 43)
  assert.equal(result.band, "Watch")
})

test("delay signal caps at 100 and treats a missing timeline as zero drag", () => {
  const result = delayRisk({
    ...mix,
    openHigh: 10,
    complaints24m: 100,
    complaintsOpen: 100,
    permits24m: 100,
    nbOrDm24m: 10,
    buildingMedianDays: null,
    nearbyPermits12m: 1000,
  })
  assert.equal(result.total, 85)
  assert.equal(result.parts.drag, 0)
  assert.equal(result.band, "High")
})

test("model probability matches the shared sigmoid case", () => {
  const model: Model = {
    outcome: "",
    outcomeDetail: "",
    intercept: 0.2,
    features: [{ key: "only", label: "Only", mean: 0, std: 1, coefficient: 0.5 }],
    metrics: null,
    productionEpochs: 1,
    productionLogLoss: 0,
    reading: "",
    seed: 7,
    holdoutFraction: 0.25,
  }
  assert.ok(Math.abs(probability({ only: 1 }, model) - 0.6681877722) < 1e-9)
})

test("address tokens use the same street abbreviations as the extract", () => {
  const blob = "123 W 42 ST WEST STREET BROOKLYN 11211 3063606 3012340056 WILLIAMSBURG"
  assert.equal(blobMatches(blob, queryTokens("123 west 42")), true)
  assert.equal(blobMatches(blob, queryTokens("123 main")), false)
  assert.equal(blobMatches(blob, queryTokens("3063606")), true)
})

test("a thousandth of a degree of latitude is about 111 meters", () => {
  const meters = haversine(40.7, -73.9, 40.701, -73.9)
  assert.ok(meters > 100 && meters < 120)
})
