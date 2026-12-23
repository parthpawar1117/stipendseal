// Batch codes are free text, so classmates type the same batch differently
// and never reach five. Known batches get one canonical code. The email
// check runs only in this browser; the email is never sent to our server.
export const VU_BATCH = "vugp-2024-sep";

export const slug = (s: string) =>
  s.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

const isVuCode = (code: string) => /^vu(gp)?(-|$|\d)/.test(code) || code.includes("vijaybhoomi");
const isVuEmail = (email?: string) => !!email && /@([a-z0-9-]+\.)*vijaybhoomi\./i.test(email.trim());

export function canonicalBatch(code: string, email?: string): string {
  const s = slug(code);
  return isVuCode(s) || isVuEmail(email) ? VU_BATCH : s;
}
