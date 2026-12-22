// Shared admin session for StipendSeal scripts. Reads T3N_API_KEY and saved
// IDs from the git-ignored env file passed with --env-file; never prints a key.
import { appendFileSync } from "node:fs";
import {
  T3nClient,
  TenantClient,
  setEnvironment,
  getNodeUrl,
  loadWasmComponent,
  resolveTrustAnchor,
  eth_get_address,
  metamask_sign,
  createEthAuthInput,
  formatTokens,
} from "@terminal3/t3n-sdk";

export const ENV_FILE = process.env.STIPENDSEAL_ENV_FILE ?? "../../my-t3n-app/.env";
export const CONTRACT_TAIL = "stipendseal";
export const MAP_TAIL = "stipendseal";

export function saveEnv(key: string, value: string) {
  appendFileSync(ENV_FILE, `\n${key}=${value}`);
  process.env[key] = value;
}

export async function adminSession() {
  const key = process.env.T3N_API_KEY;
  if (!key) throw new Error(`T3N_API_KEY missing: run with --env-file=${ENV_FILE}`);
  setEnvironment("testnet");
  const wasmComponent = await loadWasmComponent();
  const address = eth_get_address(key);
  const t3n = new T3nClient({
    trustAnchor: await resolveTrustAnchor("testnet"),
    wasmComponent,
    handlers: { EthSign: metamask_sign(address, undefined, key) },
  });
  await t3n.handshake();
  const tenantDid = (await t3n.authenticate(createEthAuthInput(address))).value;
  const tenant = new TenantClient({ t3n, baseUrl: getNodeUrl(), tenantDid });
  const contractName = `z:${tenantDid.slice("did:t3n:".length)}:${CONTRACT_TAIL}`;
  const balance = async () => formatTokens((await t3n.getBalance()).available);
  return { t3n, tenant, tenantDid, contractName, balance };
}
