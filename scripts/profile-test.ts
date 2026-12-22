// Does making a profile hand the org read access to the user's email?
// A throwaway key makes a profile with and without organisationDid; we print
// each user's delegation grants and whether the org can then add them.
import { T3nClient, loadWasmComponent, resolveTrustAnchor, eth_get_address, metamask_sign, createEthAuthInput } from "@terminal3/t3n-sdk";
import { adminSession } from "./t3.ts";
const admin = await adminSession();
const orgDid = process.env.ORG_DID!;
const [wasmComponent, trustAnchor] = await Promise.all([loadWasmComponent(), resolveTrustAnchor("testnet")]);
async function user() {
  const key = "0x" + Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("hex");
  const address = eth_get_address(key);
  const c = new T3nClient({ trustAnchor, wasmComponent, handlers: { EthSign: metamask_sign(address, undefined, key) } });
  await c.handshake();
  const did = (await c.authenticate(createEthAuthInput(address))).value;
  return { c, did };
}
const grants = async (c: T3nClient) => {
  try { return JSON.stringify(((await c.getMemberDelegation()) as { grants?: unknown[] }).grants?.map((g: any) => `${g.grantee.slice(8, 16)}…:${g.function}:${(g.scopes ?? []).map((s: any) => s.path).join("+")}`)); }
  catch (e) { return "getMemberDelegation refused: " + String((e as Error).message).slice(0, 120); }
};
for (const withOrg of [false, true]) {
  const u = await user();
  const profile = { first_name: "Student", last_name: "StipendSeal", country_of_residence: "IN" };
  try {
    await u.c.submitUserInput((withOrg ? { profile, organisationDid: orgDid.replace("did:t3n:", "") } : { profile }) as never);
    console.log(`\nprofile (${withOrg ? "with" : "without"} organisationDid): ok`);
  } catch (e) { console.log(`\nprofile (${withOrg ? "with" : "without"} org) refused:`, String((e as Error).message).slice(0, 160)); }
  console.log("grants before join:", await grants(u.c));
  try { await admin.t3n.addOrganisationMember(orgDid, u.did); console.log("added to org: ok"); }
  catch (e) { console.log("add refused:", String((e as Error).message).slice(0, 160)); }
  console.log("grants after join:", await grants(u.c));
  await admin.t3n.removeOrganisationMember(orgDid, u.did).catch(() => {});
}
console.log("\nadmin balance", await admin.balance());
