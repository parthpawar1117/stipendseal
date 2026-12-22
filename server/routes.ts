// /api/* handlers shared by the dev server and Vercel functions.
import { json } from "./http.ts";
import { join } from "./join.ts";

export type Handler = (req: Request) => Promise<Response>;

export const routes: Record<string, Handler> = {
  "/api/health": async () => json({ ok: true }),
  "/api/join": join,
};
