// Vercel entry: one Node function serves /api/* and the /t3n/* relay, so the
// admin session in server/admin.ts is shared by warm requests. The routes in
// deploy/build.mjs send the original path as ?__path= in case the platform
// hands us the rewritten URL.
import type { IncomingMessage, ServerResponse } from "node:http";
import { relay } from "./proxy.ts";
import { routes } from "./routes.ts";

export default async function handler(inc: IncomingMessage, res: ServerResponse) {
  try {
    const url = new URL(inc.url ?? "/", `https://${inc.headers.host ?? "localhost"}`);
    const original = url.searchParams.get("__path");
    url.searchParams.delete("__path");
    if (original && !/^\/(api|t3n)\//.test(url.pathname)) url.pathname = original;

    const headers = new Headers();
    for (const [k, v] of Object.entries(inc.headers)) if (typeof v === "string") headers.set(k, v);
    const chunks: Buffer[] = [];
    for await (const c of inc) chunks.push(c as Buffer);
    const body = chunks.length && !["GET", "HEAD"].includes(inc.method!) ? Buffer.concat(chunks) : undefined;
    const req = new Request(url, { method: inc.method, headers, body });

    const out = url.pathname.startsWith("/t3n/")
      ? await relay(req)
      : routes[url.pathname]
        ? await routes[url.pathname](req)
        : new Response(JSON.stringify({ error: "not_found" }), { status: 404, headers: { "content-type": "application/json" } });

    const outHeaders: Record<string, string | string[]> = {};
    for (const [k, v] of out.headers) if (k !== "set-cookie") outHeaders[k] = v;
    const cookies = out.headers.getSetCookie();
    if (cookies.length) outHeaders["set-cookie"] = cookies;
    res.writeHead(out.status, outHeaders);
    res.end(Buffer.from(await out.arrayBuffer()));
  } catch (e) {
    console.error("handler error", (e as Error)?.message);
    res.writeHead(500, { "content-type": "application/json" }).end('{"error":"server"}');
  }
}
