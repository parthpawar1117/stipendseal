// POST /api/join {did}: the gatekeeper. A student who signed in with email
// OTP and made a profile is added to the StipendSeal org and given starter
// credit, once. It only ever sees the student's DID: no email, no name, no
// value (those stay with Terminal 3 and in the enclave).
import { formatTokens, toBaseUnits } from "@terminal3/t3n-sdk";
import { withAdmin } from "./admin.ts";
import { json } from "./http.ts";

/** A session call needs 10,000 credits available (measured, see scripts/hold-test.ts), plus room for ~10 calls. */
export const STARTER = 11_000;
/** The admin's own session calls need the same 10,000 available. */
export const ADMIN_RESERVE = 10_500;

export const isDid = (s: unknown): s is string => typeof s === "string" && /^did:t3n:[0-9a-f]{40}$/.test(s);

export type Decision =
  | { action: "none"; reason: "already_member" }
  | { action: "fund"; amount: number }
  | { action: "wait"; reason: "out_of_credits" };

export function decide({ isMember, adminBalance }: { isMember: boolean; adminBalance: number }): Decision {
  if (isMember) return { action: "none", reason: "already_member" };
  if (adminBalance - STARTER < ADMIN_RESERVE) return { action: "wait", reason: "out_of_credits" };
  return { action: "fund", amount: STARTER };
}

export class RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(private max: number, private windowMs: number) {}
  allow(key: string, now = Date.now()): boolean {
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (recent.length >= this.max) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    return true;
  }
}

// A whole class on college Wi-Fi shares one IP, so the IP limit is loose;
// the per-DID limit stops one account hammering the gatekeeper.
const HOUR = 60 * 60 * 1000;
const byIp = new RateLimiter(60, HOUR);
const byDid = new RateLimiter(5, HOUR);

async function isMember(orgData: { listHumanMembers: Function }, orgDid: string, did: string) {
  let cursor: string | undefined;
  do {
    const page = await orgData.listHumanMembers({ orgDid, cursor, limit: 200 });
    if (page.members.some((m: { did: string }) => m.did === did)) return true;
    cursor = page.next_cursor;
  } while (cursor);
  return false;
}

export async function join(req: Request): Promise<Response> {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  if (!byIp.allow(ip)) return json({ error: "rate_limited" }, 429);
  const body = await req.json().catch(() => ({}));
  const did = (body as { did?: unknown }).did;
  if (!isDid(did)) return json({ error: "bad_did" }, 400);
  if (!byDid.allow(did)) return json({ error: "rate_limited" }, 429);

  return withAdmin(async (a) => {
    const member = await isMember(a.orgData, a.orgDid, did);
    const adminBalance = Number(formatTokens((await a.t3n.getBalance()).available));
    const d = decide({ isMember: member, adminBalance });
    if (d.action === "none") return json({ status: "member" });
    if (d.action === "wait") return json({ status: "waitlist", reason: d.reason }, 503);
    try {
      await a.t3n.addOrganisationMember(a.orgDid, did);
    } catch (e) {
      if (/does not exist|non-user/i.test(String((e as Error).message))) return json({ error: "no_profile" }, 409);
      throw e;
    }
    await a.t3n.fundAgent(did, toBaseUnits(d.amount), { note: "StipendSeal starter" });
    return json({ status: "funded", credits: d.amount });
  });
}
