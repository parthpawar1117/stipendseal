// Measures what a brand-new user needs before their first session call:
// a throwaway key signs in and tries submit at 0 credits, then after a small
// top-up. Measured 23 Dec 2026: required=10000000000 (10,000 credits
// available) before any session call, and a key-only user is not a T3N user
// until it has a profile, so it cannot join the org or be funded.
import {
  T3nClient, loadWasmComponent, resolveTrustAnchor, eth_get_address, metamask_sign, createEthAuthInput,
  getContractVersion, getNodeUrl, toBaseUnits, formatTokens,
} from "@terminal3/t3n-sdk";
import { adminSession } from "./t3.ts";

const TOPUP = Number(process.argv[2] ?? 600);
const admin = await adminSession();
const orgDid = process.env.ORG_DID!;
const version = await getContractVersion(getNodeUrl(), admin.contractName);

const bytes = crypto.getRandomValues(new Uint8Array(32));
const key = "0x" + Buffer.from(bytes).toString("hex");
const address = eth_get_address(key);
const user = new T3nClient({
  trustAnchor: await resolveTrustAnchor("testnet"),
  wasmComponent: await loadWasmComponent(),
  handlers: { EthSign: metamask_sign(address, undefined, key) },
});
await user.handshake();
const did = (await user.authenticate(createEthAuthInput(address))).value;
console.log("throwaway user", did.slice(0, 20) + "…");

const submit = () =>
  user.executeAndDecode({ contract_id: admin.contractName, contract_version: version, function_name: "submit", input: { group: "hold-test", metric: "cgpa", value: 80 } });
const attempt = async (label: string) => {
  try {
    console.log(label, "ok:", JSON.stringify(await submit()));
    return true;
  } catch (e) {
    console.log(label, "refused:", String((e as Error).message).slice(0, 220));
    return false;
  }
};

await attempt("at 0 credits:");
try {
  await admin.t3n.addOrganisationMember(orgDid, did);
  console.log("added to org");
} catch (e) {
  console.log("addOrganisationMember refused:", String((e as Error).message).slice(0, 220));
}
try {
  await admin.t3n.fundAgent(did, toBaseUnits(TOPUP), { note: "hold test" });
  console.log(`funded ${TOPUP} credits; user balance now`, formatTokens((await user.getBalance()).available));
} catch (e) {
  console.log("fund refused:", String((e as Error).message).slice(0, 220));
}
if (await attempt(`after ${TOPUP}:`)) {
  await user.executeAndDecode({ contract_id: admin.contractName, contract_version: version, function_name: "forget", input: { group: "hold-test", metric: "cgpa" } });
  console.log("forgot; user balance left", formatTokens((await user.getBalance()).available));
}
console.log("admin balance", await admin.balance());
