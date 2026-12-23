import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalBatch, VU_BATCH } from "./batch.ts";

test("every VU spelling of the batch code lands in one batch", () => {
  for (const code of ["vu", "vu-aiml-2028", "vugp", "vugp-2024", "VU Sep 2024", "vijaybhoomi-2024", "vu-2024-sep"]) {
    assert.equal(canonicalBatch(code), VU_BATCH, code);
  }
});

test("a VU email moves any code into the VU batch", () => {
  assert.equal(canonicalBatch("my-batch", "a.student@vijaybhoomi.edu.in"), VU_BATCH);
  assert.equal(canonicalBatch("my-batch", "A.Student@VijayBhoomi.edu.in"), VU_BATCH);
});

test("other colleges keep their own code", () => {
  assert.equal(canonicalBatch("coep-comp-2027"), "coep-comp-2027");
  assert.equal(canonicalBatch("coep-comp-2027", "x@gmail.com"), "coep-comp-2027");
  assert.equal(canonicalBatch("vit-2026"), "vit-2026"); // contains 'v', not a VU code
});

test("codes are still slugged", () => {
  assert.equal(canonicalBatch("  IIT Bombay CSE  "), "iit-bombay-cse");
});
