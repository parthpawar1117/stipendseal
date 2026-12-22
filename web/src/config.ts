// Public identifiers of the StipendSeal deployment on T3N testnet. None of
// these is a secret: DIDs and contract names are public by design.
export const TENANT_DID = "did:t3n:4e92c2747115256e2e5dbfd04a544063269b41e7";
export const ORG_DID = "did:t3n:300d588f760dc5f7be0875f0cbe4711d2f831125";
export const COACH_DID = "did:t3n:4625fc308021011fc6797889c0bde981e478a6d5";
export const CONTRACT = `z:${TENANT_DID.slice("did:t3n:".length)}:stipendseal`;
export const MIN_ENTRIES = 5;
/** A session call needs this much available (see scripts/hold-test.ts). */
export const SESSION_HOLD = 10_000;

export type Metric = "stipend" | "cgpa" | "ctc";

export const METRICS: Record<Metric, { label: string; unit: string; hint: string; min: number; max: number; step: number; toWire: (v: number) => number }> = {
  stipend: { label: "Internship stipend", unit: "₹ / month", hint: "e.g. 25000", min: 0, max: 500_000, step: 500, toWire: (v) => Math.round(v) },
  cgpa: { label: "CGPA", unit: "out of 10", hint: "e.g. 8.4", min: 0, max: 10, step: 0.01, toWire: (v) => Math.round(v * 10) },
  ctc: { label: "Placement CTC", unit: "LPA", hint: "e.g. 12.5", min: 0, max: 100, step: 0.1, toWire: (v) => Math.round(v * 10) },
};

export const BANDS: Record<string, { title: string; line: string }> = {
  top_10: { title: "Top 10%", line: "Fewer than 1 in 10 of your batch is above you." },
  top_25: { title: "Top 25%", line: "You're in the top quarter of your batch." },
  top_50: { title: "Top half", line: "You're above the middle of your batch." },
  bottom_50: { title: "Bottom half", line: "Half or more of your batch is above you. Worth a conversation?" },
};
