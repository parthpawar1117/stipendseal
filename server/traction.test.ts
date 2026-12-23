import { test } from "node:test";
import assert from "node:assert/strict";
import { summarise } from "./traction.ts";

const CONTRACT = "z:4e92c2747115256e2e5dbfd04a544063269b41e7:stipendseal";
const TENANT = "did:t3n:" + "a".repeat(40);
const COACH = "did:t3n:" + "c".repeat(40);
const S1 = "did:t3n:" + "1".repeat(40);
const S2 = "did:t3n:" + "2".repeat(40);
const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 23, 6); // 23 Dec, 11:30 IST

let seq = 0;
const e = (o: Partial<Record<string, unknown>>) => ({
  seq_no: ++seq, hash: "h", timestamp_ms: T0, caller_type: "human", actor: S1, on_behalf_of: S1,
  org: "o", contract: CONTRACT, function: "submit", outcome: "success", ...o,
});

const log = [
  e({ custom: { seal_op: "submit", metric: "stipend", ready: "false" } }),
  e({ custom: { seal_op: "submit", metric: "cgpa", ready: "false" } }),
  e({ actor: S2, on_behalf_of: S2, timestamp_ms: T0 + DAY, custom: { seal_op: "submit", metric: "stipend", ready: "true" } }),
  e({ actor: S2, on_behalf_of: S2, timestamp_ms: T0 + DAY, function: "standing", custom: { seal_op: "standing", metric: "stipend", ready: "true" } }),
  e({ caller_type: "agent", actor: COACH, on_behalf_of: S2, timestamp_ms: T0 + DAY, function: "standing", custom: { seal_op: "standing", metric: "stipend", ready: "true" } }),
  e({ caller_type: "agent", actor: COACH, on_behalf_of: S2, function: "submit", outcome: "denied" }),
  e({ actor: TENANT, on_behalf_of: TENANT, custom: { seal_op: "submit", metric: "stipend", ready: "false" } }), // our own smoke test
  e({ contract: "tee:user/contracts", function: "user-upsert" }), // not our contract
];

const s = summarise(log as never, { contract: CONTRACT, tenantDid: TENANT, coachDid: COACH });

test("students are unique DIDs that sealed at least once, excluding our own test account", () => {
  assert.equal(s.students, 2);
});

test("seals are counted per metric", () => {
  assert.deepEqual(s.seals, { stipend: 2, cgpa: 1, ctc: 0 });
});

test("coach answers and refused calls are counted separately", () => {
  assert.equal(s.coachAnswers, 1);
  assert.equal(s.refused, 1);
});

test("unlocked counts answers that came back with a band", () => {
  assert.equal(s.unlockedAnswers, 3);
});

test("calls only counts this contract, never our own test account", () => {
  assert.equal(s.calls, 6);
});

test("daily series is by IST date, with new students on the day of their first seal", () => {
  assert.deepEqual(s.daily, [
    { day: "2026-12-23", calls: 3, newStudents: 1 },
    { day: "2026-12-24", calls: 3, newStudents: 1 },
  ]);
});

test("the summary never carries a DID", () => {
  assert.doesNotMatch(JSON.stringify(s), /did:t3n:/);
});

test("batches show the latest head-count per batch and metric, biggest first", () => {
  const b = (o: Record<string, unknown>) => e(o);
  const log2 = [
    b({ seq_no: 101, custom: { seal_op: "submit", group: "vu-all", metric: "cgpa", joined: "3", ready: "false" } }),
    b({ seq_no: 105, actor: S2, on_behalf_of: S2, custom: { seal_op: "submit", group: "vu-all", metric: "cgpa", joined: "4", ready: "false" } }),
    b({ seq_no: 103, custom: { seal_op: "submit", group: "vu-all", metric: "stipend", joined: "2", ready: "false" } }),
    b({ seq_no: 107, custom: { seal_op: "forget", group: "vu-all", metric: "stipend", joined: "1", ready: "false" } }),
    b({ seq_no: 109, custom: { seal_op: "forget", group: "gone", metric: "ctc", joined: "0", ready: "false" } }),
    b({ seq_no: 111, actor: TENANT, on_behalf_of: TENANT, custom: { seal_op: "submit", group: "smoke-test-1", metric: "cgpa", joined: "1", ready: "false" } }),
    b({ seq_no: 90, custom: { seal_op: "submit", metric: "ctc", ready: "false" } }), // 0.1.0 entry: no batch label
  ];
  const r = summarise(log2 as never, { contract: CONTRACT, tenantDid: TENANT, coachDid: COACH });
  assert.deepEqual(r.batches, [
    { batch: "vu-all", metric: "cgpa", joined: 4, needed: 1 },
    { batch: "vu-all", metric: "stipend", joined: 1, needed: 4 },
  ]);
});
