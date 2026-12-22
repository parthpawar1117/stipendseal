// Live end-to-end check of Batch Coach with the tenant playing the student:
// seal a value in a throwaway batch, grant the coach `standing` only, ask
// the running server's /api/coach, confirm the coach cannot submit, then
// forget the value. Usage: tsx coach-live.ts [server-url]
import { fanOutGrant, getContractVersion, getNodeUrl, invoke, type BoundGrant } from "@terminal3/t3n-sdk";
import { adminSession } from "./t3.ts";

const SERVER = process.argv[2] ?? "http://localhost:5173";
const GROUP = "coach-test-1";
const { t3n, tenantDid, contractName, balance } = await adminSession();
const version = await getContractVersion(getNodeUrl(), contractName);
const agentDid = process.env.AGENT_DID!;
const call = (function_name: string, input: object) =>
  t3n.executeAndDecode({ contract_id: contractName, contract_version: version, function_name, input });

console.log("balance:", await balance());
console.log("submit:", JSON.stringify(await call("submit", { group: GROUP, metric: "stipend", value: 25_000 })));
await t3n.updateMemberDelegation(
  fanOutGrant<BoundGrant>({ grantee: agentDid, contract_id: contractName, scopes: [], allowed_hosts: [] }, ["standing"]),
);
console.log("granted coach → standing only");
const r = await fetch(`${SERVER}/api/coach`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ did: tenantDid, group: GROUP, metric: "stipend" }),
});
console.log("coach:", r.status, await r.text());
try {
  await invoke({
    baseUrl: getNodeUrl(),
    apiKey: process.env.AGENT_API_KEY!,
    request: { contract_id: contractName, contract_version: version, function_name: "submit", pii_did: tenantDid, input: { group: GROUP, metric: "stipend", value: 1 } },
  });
  console.log("UNEXPECTED: coach could submit");
} catch (e) {
  console.log("coach submit refused, as expected:", (e as { status?: number }).status);
}
console.log("forget:", JSON.stringify(await call("forget", { group: GROUP, metric: "stipend" })));
console.log("balance:", await balance());
