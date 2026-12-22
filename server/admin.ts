// The tenant admin's session, used server-side only (gatekeeper, coach,
// traction). T3N_API_KEY comes from the environment and is never sent to a
// browser, logged or returned.
import {
  T3nClient,
  setEnvironment,
  loadWasmComponent,
  resolveTrustAnchor,
  eth_get_address,
  metamask_sign,
  createEthAuthInput,
  createOrgDataClientFromSession,
  getNodeUrl,
} from "@terminal3/t3n-sdk";

export type Admin = {
  t3n: T3nClient;
  tenantDid: string;
  orgDid: string;
  contractName: string;
  orgData: ReturnType<typeof createOrgDataClientFromSession>;
};

let cached: Promise<Admin> | null = null;

async function open(): Promise<Admin> {
  const key = process.env.T3N_API_KEY;
  const orgDid = process.env.ORG_DID;
  if (!key || !orgDid) throw new Error("server is missing T3N_API_KEY or ORG_DID");
  setEnvironment("testnet");
  const address = eth_get_address(key);
  const t3n = new T3nClient({
    trustAnchor: await resolveTrustAnchor("testnet"),
    wasmComponent: await loadWasmComponent(),
    handlers: { EthSign: metamask_sign(address, undefined, key) },
  });
  await t3n.handshake();
  const tenantDid = (await t3n.authenticate(createEthAuthInput(address))).value;
  return {
    t3n,
    tenantDid,
    orgDid,
    contractName: `z:${tenantDid.slice("did:t3n:".length)}:stipendseal`,
    orgData: createOrgDataClientFromSession(t3n, getNodeUrl()),
  };
}

/** One session per warm server instance; reopened once if it has expired. */
export async function withAdmin<T>(f: (a: Admin) => Promise<T>): Promise<T> {
  cached ??= open();
  try {
    return await f(await cached);
  } catch (e) {
    if (!/session|expired|handshake/i.test(String((e as Error)?.message))) throw e;
    cached = open();
    return f(await cached);
  }
}
