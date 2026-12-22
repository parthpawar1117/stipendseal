// GET /api/stats: public head-counts for the landing page and traction page.
// Counts only: org members (students who joined) and agents. No DIDs, no values.
import { withAdmin } from "./admin.ts";
import { json } from "./http.ts";

let cache: { at: number; body: unknown } | null = null;
const TTL = 60_000;

export async function stats(): Promise<Response> {
  if (cache && Date.now() - cache.at < TTL) return json(cache.body);
  const body = await withAdmin(async (a) => {
    let students = 0;
    let cursor: string | undefined;
    do {
      const page = await a.orgData.listHumanMembers({ orgDid: a.orgDid, cursor, limit: 200 });
      students += page.members.filter((m: { did: string }) => m.did !== a.tenantDid).length;
      cursor = page.next_cursor;
    } while (cursor);
    return { students, updated: new Date().toISOString() };
  });
  cache = { at: Date.now(), body };
  return json(body);
}
