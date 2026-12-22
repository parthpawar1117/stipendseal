import { test } from "node:test";
import assert from "node:assert/strict";
import { decide, isDid, STARTER, ADMIN_RESERVE, RateLimiter } from "./join.ts";

const DID = "did:t3n:" + "ab".repeat(20);

test("accepts only did:t3n with 40 lowercase hex", () => {
  assert.equal(isDid(DID), true);
  for (const bad of ["", "did:t3n:", "did:t3n:" + "AB".repeat(20), "did:t3n:" + "ab".repeat(19), "did:eth:" + "ab".repeat(20), DID + " "]) {
    assert.equal(isDid(bad), false, bad);
  }
});

test("a student already in the org is never funded twice", () => {
  assert.deepEqual(decide({ isMember: true, adminBalance: 1e9 }), { action: "none", reason: "already_member" });
});

test("a new student is added and funded while the admin keeps its own reserve", () => {
  assert.deepEqual(decide({ isMember: false, adminBalance: STARTER + ADMIN_RESERVE }), { action: "fund", amount: STARTER });
});

test("when funding would eat the admin reserve, the student waits", () => {
  assert.deepEqual(decide({ isMember: false, adminBalance: STARTER + ADMIN_RESERVE - 1 }), { action: "wait", reason: "out_of_credits" });
});

test("the starter covers the 10,000 session hold plus room for calls", () => {
  assert.ok(STARTER >= 10_500);
  assert.ok(ADMIN_RESERVE >= 10_000);
});

test("rate limiter allows a few joins per IP per hour, then refuses", () => {
  const rl = new RateLimiter(3, 3_600_000);
  const t = 1_000;
  assert.equal(rl.allow("1.2.3.4", t), true);
  assert.equal(rl.allow("1.2.3.4", t + 1), true);
  assert.equal(rl.allow("1.2.3.4", t + 2), true);
  assert.equal(rl.allow("1.2.3.4", t + 3), false);
  assert.equal(rl.allow("5.6.7.8", t + 3), true);
  assert.equal(rl.allow("1.2.3.4", t + 3_600_001), true);
});
