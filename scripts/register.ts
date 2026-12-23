// Registers the StipendSeal contract once and creates its private map.
// Guarded by STIPENDSEAL_CONTRACT_ID in the env file: never registers twice
// unless --new-version <x.y.z> is given.
import { readFile } from "node:fs/promises";
import { adminSession, saveEnv, CONTRACT_TAIL, MAP_TAIL } from "./t3.ts";

const WASM_PATH = "../contract/target/wasm32-wasip2/release/stipendseal.wasm";
const flag = process.argv.indexOf("--new-version");
const version = flag > 0 ? process.argv[flag + 1] : "0.1.0";

const { tenant, contractName, balance } = await adminSession();
console.log("balance before:", await balance());

if (process.env.STIPENDSEAL_CONTRACT_ID && flag < 0) {
  console.log(`${contractName} already registered as id ${process.env.STIPENDSEAL_CONTRACT_ID}; pass --new-version to upgrade`);
  process.exit(0);
}

const { contract_id } = await tenant.contracts.register({ tail: CONTRACT_TAIL, version, wasm: await readFile(WASM_PATH) });
saveEnv("STIPENDSEAL_CONTRACT_ID", String(contract_id));
saveEnv("STIPENDSEAL_VERSION", version);
console.log(`registered ${contractName} v${version} as contract id ${contract_id}`);

// readers is required: the KV governor defaults to deny. On an upgrade the
// previous id keeps access too, so pages still holding the old version keep working.
const previous = flag > 0 && process.env.STIPENDSEAL_CONTRACT_ID ? Number(process.env.STIPENDSEAL_CONTRACT_ID) : undefined;
const ids = [...new Set([contract_id, ...(previous !== undefined && previous !== contract_id ? [previous] : [])])];
const acl = { writers: { only: ids }, readers: { only: ids } };
try {
  await tenant.maps.create({ tail: MAP_TAIL, visibility: "private", ...acl });
  console.log(`created private map ${MAP_TAIL}`);
} catch (err) {
  if (!/already.?exists/i.test(String((err as Error).message))) throw err;
  await tenant.maps.update(MAP_TAIL, acl);
  console.log(`map ${MAP_TAIL} now granted to contract id ${contract_id}`);
}
console.log("balance after:", await balance());
