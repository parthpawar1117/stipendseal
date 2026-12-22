// /api/* handlers shared by the dev server and Vercel functions.
export type Handler = (req: Request) => Promise<Response>;

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export const routes: Record<string, Handler> = {
  "/api/health": async () => json({ ok: true }),
};
