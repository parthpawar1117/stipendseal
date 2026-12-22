import { test } from "node:test";
import assert from "node:assert/strict";
import { advise, onlyBandFacts } from "./coach.ts";

test("pending batches get an invite nudge, never a guess", () => {
  const a = advise({ ready: false, joined: 3, needed: 2 }, "stipend");
  assert.match(a, /2 more/);
  assert.doesNotMatch(a, /top|bottom/i);
});

test("each band gets advice that fits it", () => {
  assert.match(advise({ ready: true, joined: 12, band: "top_10" }, "stipend"), /strong/i);
  assert.match(advise({ ready: true, joined: 12, band: "bottom_50" }, "stipend"), /negotiat|ask/i);
  assert.match(advise({ ready: true, joined: 12, band: "bottom_50" }, "cgpa"), /semester|grade|study/i);
});

test("advice never states a number beyond the band and head-count it was given", () => {
  for (const band of ["top_10", "top_25", "top_50", "bottom_50"]) {
    for (const metric of ["stipend", "cgpa", "ctc"] as const) {
      const text = advise({ ready: true, joined: 12, band }, metric);
      assert.ok(onlyBandFacts(text, { ready: true, joined: 12, band }), `${band}/${metric}: ${text}`);
    }
  }
});

test("the guard rejects text that invents a figure", () => {
  const s = { ready: true as const, joined: 12, band: "top_25" };
  assert.equal(onlyBandFacts("You're in the top 25% of 12 students.", s), true);
  assert.equal(onlyBandFacts("Most of your batch earns ₹30,000.", s), false);
  assert.equal(onlyBandFacts("The median CGPA is 8.1.", s), false);
});
