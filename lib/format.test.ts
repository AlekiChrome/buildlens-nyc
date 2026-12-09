import assert from "node:assert/strict"
import test from "node:test"

import { hearingLabel, readableText } from "./format.ts"

test("readableText sentence-cases capitals and keeps codes", () => {
  assert.equal(
    readableText("SIDEWALK SHED INSTALLED AT EXPOS 1 & 4 CONTRARY TO CODE. MULTIPLE BEAMS PLACED WITHIN 18IN OF THE CURB (3307.6.4.4. 8)."),
    "Sidewalk shed installed at expos 1 & 4 contrary to code. Multiple beams placed within 18IN of the curb (3307.6.4.4. 8)."
  )
  assert.equal(
    readableText("FAILURE TO MAINTAIN BLDG WALL(S) PER BC 28-302.1 AS REQUIRED BY DOB"),
    "Failure to maintain bldg wall(s) per BC 28-302.1 as required by DOB"
  )
  assert.equal(readableText("UPON INSPECTION I OBSERVED WORK"), "Upon inspection I observed work")
  assert.equal(readableText("28-105.12.2 WORK DOES NOT CONFORM"), "28-105.12.2 Work does not conform")
})

test("readableText leaves mixed case and short text alone", () => {
  assert.equal(readableText("Installation of new plumbing fixtures"), "Installation of new plumbing fixtures")
  assert.equal(readableText("2P7"), "2P7")
  assert.equal(readableText(""), "")
  assert.equal(readableText(null), "")
})

test("hearingLabel spells out OATH codes", () => {
  assert.equal(hearingLabel("CURED/IN-VIO"), "cured, in violation")
  assert.equal(hearingLabel("DEFAULT"), "default, respondent did not appear")
  assert.equal(hearingLabel("POP/IN-VIO"), "POP, in violation")
  assert.equal(hearingLabel(""), "")
})
