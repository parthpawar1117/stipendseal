// Same-origin relay for /t3n/* to the Terminal 3 node, which sends no CORS
// headers for our origin. It only forwards: it reads nothing and keeps
// nothing. Contract calls are encrypted end to end between the browser and
// the enclave, so the relay sees ciphertext only.
//
// The one cookie passed through is GCLB, the load balancer's affinity
// cookie: the encrypted session lives on one node, and without GCLB requests
// land on different nodes and fail with "Session not found" (pattern from
// github.com/lavinialencar/tenho-direito, Apache-2.0).
export const T3N_NODE = process.env.T3N_NODE ?? "https://cn-api.sg.testnet.t3n.terminal3.io";

const DROP_REQUEST = new Set([
  "host", "origin", "referer", "cookie", "content-length", "connection",
  "x-forwarded-for", "x-forwarded-proto", "x-forwarded-host", "x-real-ip", "x-vercel-id",
  "x-vercel-forwarded-for", "x-vercel-ip-country", "x-vercel-ip-city", "forwarded",
]);
const DROP_RESPONSE = /^(content-encoding|content-length|transfer-encoding|access-control-|set-cookie|connection)/i;
const AFFINITY = /(?:^|;\s*)GCLB=([^;]+)/;

export async function relay(req: Request, prefix = "/t3n"): Promise<Response> {
  const url = new URL(req.url);
  const target = T3N_NODE + url.pathname.slice(prefix.length) + url.search;
  const headers = new Headers();
  for (const [k, v] of req.headers) if (!DROP_REQUEST.has(k.toLowerCase())) headers.set(k, v);
  const gclb = (req.headers.get("cookie") ?? "").match(AFFINITY);
  if (gclb) headers.set("cookie", `GCLB=${gclb[1]}`);
  const hasBody = !["GET", "HEAD"].includes(req.method);
  const upstream = await fetch(target, {
    method: req.method,
    headers,
    body: hasBody ? await req.arrayBuffer() : undefined,
    redirect: "manual",
  });
  const out = new Headers();
  for (const [k, v] of upstream.headers) if (!DROP_RESPONSE.test(k)) out.set(k, v);
  for (const c of upstream.headers.getSetCookie?.() ?? []) {
    const m = c.match(/^GCLB=([^;]+)/);
    if (m) out.append("set-cookie", `GCLB=${m[1]}; Path=${prefix}; HttpOnly; Secure; SameSite=Strict`);
  }
  out.set("cache-control", "no-store");
  return new Response(upstream.body, { status: upstream.status, headers: out });
}
