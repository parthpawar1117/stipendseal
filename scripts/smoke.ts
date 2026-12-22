// Live check of the registered contract as the tenant (a self call), and the
// credit cost of each call. Uses a throwaway batch and forgets it after.
import { getContractVersion, getNodeUrl } from "@terminal3/t3n-sdk";
import { adminSession } from "./t3.ts";

const GROUP = "smoke-test-1";
const { t3n, contractName, balance } = await adminSession();
const version = await getContractVersion(getNodeUrl(), contractName);
const call = (function_name: string, input: object) =>
  t3n.executeAndDecode({ contract_id: contractName, contract_version: version, function_name, input });

let before = Number(await balance());
const step = async (name: string, f: () => Promise<unknown>) => {
  let out: unknown;
  try {
    out = await f();
  } catch (e) {
    out = `refused: ${(e as Error).message}`;
  }
  const now = Number(await balance());
  console.log(`${name}:`, JSON.stringify(out), `(cost ~${(before - now).toFixed(1)} credits incl. balance read)`);
  before = now;
};

await step("submit", () => call("submit", { group: GROUP, metric: "cgpa", value: 87 }));
await step("standing", () => call("standing", { group: GROUP, metric: "cgpa" }));
await step("standing other metric (not submitted)", () => call("standing", { group: GROUP, metric: "stipend" }));
await step("bad value", () => call("submit", { group: GROUP, metric: "cgpa", value: 999 }));
await step("forget", () => call("forget", { group: GROUP, metric: "cgpa" }));
