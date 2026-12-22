// Local dev server: static files from web/public, /t3n/* relayed to the
// Terminal 3 node, /api/* to the same handlers Vercel runs.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { relay } from "./proxy.ts";
import { routes } from "./routes.ts";

const PORT = Number(process.env.PORT ?? 5173);
const ROOT = join(import.meta.dirname, "..", "web", "public");
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
  ".wasm": "application/wasm", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json",
};

createServer(async (inc, res) => {
  try {
    const url = new URL(inc.url ?? "/", `http://${inc.headers.host}`);
    const headers = new Headers();
    for (const [k, v] of Object.entries(inc.headers)) if (typeof v === "string") headers.set(k, v);
    const chunks: Buffer[] = [];
    for await (const c of inc) chunks.push(c as Buffer);
    const body = chunks.length && !["GET", "HEAD"].includes(inc.method!) ? Buffer.concat(chunks) : undefined;
    const req = new Request(url, { method: inc.method, headers, body });

    let out: Response;
    if (url.pathname.startsWith("/t3n/")) out = await relay(req);
    else if (routes[url.pathname]) out = await routes[url.pathname](req);
    else {
      const path = normalize(join(ROOT, url.pathname === "/" ? "index.html" : url.pathname));
      if (!path.startsWith(ROOT)) throw new Error("bad path");
      const file = await readFile(path).catch(() => null);
      out = file
        ? new Response(file, { headers: { "content-type": TYPES[extname(path)] ?? "application/octet-stream" } })
        : new Response("not found", { status: 404 });
    }
    res.writeHead(out.status, Object.fromEntries(out.headers));
    res.end(Buffer.from(await out.arrayBuffer()));
  } catch (e) {
    console.error(e);
    res.writeHead(500).end("error");
  }
}).listen(PORT, () => console.log(`StipendSeal dev on http://localhost:${PORT}`));
