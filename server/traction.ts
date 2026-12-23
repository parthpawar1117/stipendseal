// GET /api/traction: the public dashboard, built from the org's T3N activity
// log. The log holds metadata only (who called which function, the outcome,
// and the contract's own labels: operation, metric, ready). We reduce it to
// counts here and never return a DID.
import { withAdmin } from "./admin.ts";
import { json } from "./http.ts";

type Entry = {
  timestamp_ms: number;
  caller_type: "agent" | "human" | "service";
  actor: string;
  on_behalf_of: string;
  contract: string;
  function: string;
  outcome: "success" | "denied" | "error";
  custom?: Record<string, string>;
};

export type Summary = {
  students: number;
  seals: { stipend: number; cgpa: number; ctc: number };
  coachAnswers: number;
  refused: number;
  unlockedAnswers: number;
  calls: number;
  daily: { day: string; calls: number; newStudents: number }[];
};

const IST_MS = 5.5 * 60 * 60 * 1000;
const istDay = (ms: number) => new Date(ms + IST_MS).toISOString().slice(0, 10);

export function summarise(entries: Entry[], o: { contract: string; tenantDid: string; coachDid: string }): Summary {
  const ours = entries.filter((x) => x.contract === o.contract && x.actor !== o.tenantDid && x.on_behalf_of !== o.tenantDid);
  const seals = { stipend: 0, cgpa: 0, ctc: 0 };
  const firstSeal = new Map<string, number>();
  const days = new Map<string, { calls: number; newStudents: number }>();
  let coachAnswers = 0, refused = 0, unlockedAnswers = 0;

  for (const x of ours) {
    const day = istDay(x.timestamp_ms);
    if (!days.has(day)) days.set(day, { calls: 0, newStudents: 0 });
    days.get(day)!.calls++;
    if (x.outcome === "denied") refused++;
    if (x.outcome !== "success") continue;
    if (x.actor === o.coachDid) coachAnswers++;
    if (x.custom?.ready === "true") unlockedAnswers++;
    if (x.custom?.seal_op === "submit") {
      const m = x.custom.metric as keyof typeof seals;
      if (m in seals) seals[m]++;
      const prev = firstSeal.get(x.on_behalf_of);
      if (prev === undefined || x.timestamp_ms < prev) firstSeal.set(x.on_behalf_of, x.timestamp_ms);
    }
  }
  for (const t of firstSeal.values()) {
    const day = istDay(t);
    if (!days.has(day)) days.set(day, { calls: 0, newStudents: 0 });
    days.get(day)!.newStudents++;
  }
  return {
    students: firstSeal.size,
    seals,
    coachAnswers,
    refused,
    unlockedAnswers,
    calls: ours.length,
    daily: [...days].sort(([a], [b]) => a.localeCompare(b)).map(([day, v]) => ({ day, ...v })),
  };
}

let cache: { at: number; body: unknown } | null = null;
const TTL = 60_000;
const MAX_PAGES = 50;

export async function traction(): Promise<Response> {
  if (cache && Date.now() - cache.at < TTL) return json(cache.body);
  const body = await withAdmin(async (a) => {
    const entries: Entry[] = [];
    let cursor: number | undefined;
    let pages = 0;
    do {
      const page = await a.t3n.getActivityLog({ limit: 1000, contract: "stipendseal", ...(cursor !== undefined && { before_seq: cursor }) });
      entries.push(...(page.entries as Entry[]));
      cursor = page.next_seq ?? undefined;
    } while (cursor !== undefined && ++pages < MAX_PAGES);
    const coachDid = process.env.AGENT_DID ?? "";
    return { ...summarise(entries, { contract: a.contractName, tenantDid: a.tenantDid, coachDid }), complete: cursor === undefined, updated: new Date().toISOString() };
  });
  cache = { at: Date.now(), body };
  return json(body);
}
