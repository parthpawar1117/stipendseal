// The student's own Terminal 3 session, in the browser. Every contract call
// goes from this page to the enclave, encrypted; our server only relays
// ciphertext (/t3n) and never sees the value.
import {
  T3nClient,
  setEnvironment,
  loadWasmComponent,
  resolveTrustAnchor,
  createEmailOtpAuthInput,
  getContractVersion,
  fanOutGrant,
  formatTokens,
  type BoundGrant,
} from "@terminal3/t3n-sdk";
import { CONTRACT, COACH_DID, SESSION_HOLD, type Metric } from "./config.ts";

const BASE = location.origin + "/t3n";
let client: T3nClient | null = null;
let did: string | null = null;
let version: string | null = null;

export type Standing = { ready: false; joined: number; needed: number } | { ready: true; joined: number; band: string };

/** Starts email sign-in. `getCode` resolves when the student types the code. */
export async function signIn(email: string, getCode: () => Promise<string>): Promise<string> {
  setEnvironment("testnet");
  const [wasmComponent, trustAnchor] = await Promise.all([loadWasmComponent(), resolveTrustAnchor("testnet", { baseUrl: BASE })]);
  client = new T3nClient({ baseUrl: BASE, trustAnchor, wasmComponent });
  await client.handshake();
  const r = await client.authenticate(createEmailOtpAuthInput({ email, getOtpCode: getCode }));
  did = String(r.value);
  return did;
}

/**
 * A T3N profile is required before the org can add the student. We never ask
 * for a name, and we do not pass organisationDid: on our own account that
 * left the org a standing get-profile grant on email and name.
 */
export async function ensureProfile() {
  await client!.submitUserInput({
    profile: { first_name: "Student", last_name: "StipendSeal", country_of_residence: "IN" },
  } as never);
}

export async function balance(): Promise<number> {
  return Number(formatTokens((await client!.getBalance()).available));
}

/** Waits until the gatekeeper's credit lands (usually a few seconds). */
export async function waitForCredit(timeoutMs = 90_000): Promise<boolean> {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if ((await balance()) >= SESSION_HOLD) return true;
    await new Promise((r) => setTimeout(r, 3_000));
  }
  return false;
}

async function call(function_name: string, input: object) {
  version ??= await getContractVersion(BASE, CONTRACT);
  return client!.executeAndDecode({ contract_id: CONTRACT, contract_version: version, function_name, input }) as Promise<Record<string, unknown>>;
}

const strip = (r: Record<string, unknown>) => {
  const { custom: _custom, ...rest } = r;
  return rest as Standing;
};

export const submit = async (group: string, metric: Metric, value: number) => strip(await call("submit", { group, metric, value }));
export const standing = async (group: string, metric: Metric) => strip(await call("standing", { group, metric }));
export const forget = (group: string, metric: Metric) => call("forget", { group, metric });

/** Lets Batch Coach ask for this student's band, and nothing else. */
export async function grantCoach() {
  await client!.updateMemberDelegation(
    fanOutGrant<BoundGrant>({ grantee: COACH_DID, contract_id: CONTRACT, scopes: [], allowed_hosts: [] }, ["standing"]),
  );
}

export const currentDid = () => did;
export const signedIn = () => client !== null && did !== null;
