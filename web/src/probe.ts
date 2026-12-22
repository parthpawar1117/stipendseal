// Browser probe: load the SDK WASM, resolve the signed trust anchor and
// handshake with the enclave through the same-origin relay, using a
// throwaway key made in the page. Proves the browser path before the app.
import { T3nClient, setEnvironment, loadWasmComponent, resolveTrustAnchor, eth_get_address, metamask_sign, createEthAuthInput } from "@terminal3/t3n-sdk";

const log: string[] = [];
const mark = (s: string) => { log.push(s); document.getElementById("log")!.textContent = log.join("\n"); };
const w = window as unknown as { __probe: { done: boolean; ok?: boolean } };
w.__probe = { done: false };
try {
  const t0 = performance.now();
  const base = location.origin + "/t3n";
  setEnvironment("testnet");
  const wasmComponent = await loadWasmComponent();
  mark(`wasm loaded ${Math.round(performance.now() - t0)} ms`);
  const trustAnchor = await resolveTrustAnchor("testnet", { baseUrl: base });
  mark("trust anchor resolved");
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const key = "0x" + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  const address = eth_get_address(key);
  const t3n = new T3nClient({ baseUrl: base, trustAnchor, wasmComponent, handlers: { EthSign: metamask_sign(address, undefined, key) } });
  await t3n.handshake();
  mark("handshake ok");
  const did = await t3n.authenticate(createEthAuthInput(address));
  mark(`authenticated ${String(did.value).slice(0, 18)}…`);
  w.__probe.ok = true;
} catch (e) {
  mark("ERROR: " + String((e as Error)?.message ?? e).slice(0, 400));
  w.__probe.ok = false;
}
w.__probe.done = true;
