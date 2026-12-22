// POST /api/coach {did, group, metric}: Batch Coach, an org-owned T3N agent.
// The student granted it exactly one function, `standing`, on the
// StipendSeal contract. It calls that with its own key (billed to the
// agent, logged in the org's activity log), gets back a band and a
// head-count, and turns them into advice. It never receives a value, and
// a deterministic guard drops any advice that states a figure it was not given.
import { getContractVersion, getNodeUrl, invoke, setEnvironment } from "@terminal3/t3n-sdk";
import { isDid } from "./join.ts";
import { json } from "./http.ts";

type Standing = { ready: false; joined: number; needed: number } | { ready: true; joined: number; band: string };
type Metric = "stipend" | "cgpa" | "ctc";
const METRICS: Metric[] = ["stipend", "cgpa", "ctc"];

const BAND_PCT: Record<string, number | null> = { top_10: 10, top_25: 25, top_50: null, bottom_50: null };
const BAND_WORDS: Record<string, string> = { top_10: "top 10%", top_25: "top 25%", top_50: "top half", bottom_50: "bottom half" };

const ADVICE: Record<Metric, Record<string, string>> = {
  stipend: {
    top_10: "That's a strong offer for your batch. Keep the bar high when you compare the next one.",
    top_25: "You're well paid for your batch. If a renewal or PPO comes up, you're negotiating from strength.",
    top_50: "You're above the middle. Ask about a raise at conversion time, and compare the learning too.",
    bottom_50: "Half or more of your batch earns more. It's fair to ask for a review or negotiate your next offer.",
  },
  cgpa: {
    top_10: "Strong grades for your batch. Use them: research roles and competitive internships fit you.",
    top_25: "You're ahead of most of your batch. One focused semester could move you higher.",
    top_50: "Solid, above the middle. Pick the one course that pulls you down and plan for it this semester.",
    bottom_50: "There's room to climb. Study with a group from your batch and target one grade at a time this semester.",
  },
  ctc: {
    top_10: "One of the best packages in your batch. Compare growth and role, not only the number.",
    top_25: "A strong package for your batch. You can be choosy about the role.",
    top_50: "Above the middle. Weigh the role and the learning against small CTC differences.",
    bottom_50: "Half or more of your batch got more. Keep interviewing if you can, and ask what the hike looks like after a year.",
  },
};

export function advise(s: Standing, metric: Metric): string {
  if (!s.ready) return `Your batch needs ${s.needed} more before anyone's band unlocks. Share the invite in your batch group.`;
  const words = BAND_WORDS[s.band] ?? "your band";
  return `You're in the ${words} of ${s.joined} students. ${ADVICE[metric][s.band] ?? ""}`.trim();
}

/** True only if every number in `text` is the head-count, the count needed, or the band's own percentage. */
export function onlyBandFacts(text: string, s: Standing): boolean {
  const allowed = new Set<number>([s.joined]);
  if (!s.ready) allowed.add(s.needed);
  else if (BAND_PCT[s.band] != null) allowed.add(BAND_PCT[s.band]!);
  const numbers = text.match(/\d+(?:[.,]\d+)*/g) ?? [];
  return numbers.every((n) => allowed.has(Number(n.replace(/,/g, ""))));
}

export async function coach(req: Request): Promise<Response> {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const body = (await req.json().catch(() => ({}))) as { did?: unknown; group?: unknown; metric?: unknown };
  const { did, group, metric } = body;
  if (!isDid(did) || typeof group !== "string" || !/^[a-z0-9][a-z0-9-]{2,39}$/.test(group) || !METRICS.includes(metric as Metric)) {
    return json({ error: "bad_input" }, 400);
  }
  const apiKey = process.env.AGENT_API_KEY;
  const tenantDid = process.env.TENANT_DID;
  if (!apiKey || !tenantDid) return json({ error: "coach_offline" }, 503);
  setEnvironment("testnet");
  const contractName = `z:${tenantDid.slice("did:t3n:".length)}:stipendseal`;
  // invoke() drops refusal bodies; keep only the node's reason code (e.g.
  // insufficient_credit, function_not_delegated) so the page can say why.
  let reason = "";
  const readReason = async (url: string, init: RequestInit) => {
    const r = await fetch(url, init);
    if (!r.ok) reason = String(((await r.clone().json().catch(() => ({}))) as { reason?: string }).reason ?? "");
    return r;
  };
  try {
    const raw = (await invoke({
      baseUrl: getNodeUrl(),
      apiKey,
      fetch: readReason as never,
      request: {
        contract_id: contractName,
        contract_version: await getContractVersion(getNodeUrl(), contractName),
        function_name: "standing",
        pii_did: did,
        input: { group, metric },
      },
    })) as Record<string, unknown>;
    const { custom: _c, ...standing } = raw;
    const s = standing as Standing;
    let advice = advise(s, metric as Metric);
    if (!onlyBandFacts(advice, s)) advice = "Your band is above. Share the invite so your batch can compare too.";
    return json({ standing: s, advice });
  } catch (e) {
    if (reason === "insufficient_credit") return json({ error: "coach_out_of_credit" }, 503);
    if ((e as { status?: number }).status === 403) return json({ error: reason || "not_granted" }, 403);
    return json({ error: "coach_failed" }, 502);
  }
}
