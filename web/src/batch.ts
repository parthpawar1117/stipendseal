// Batch codes are free text, so classmates type the same batch differently
// and never reach five. We launch at Vijaybhoomi University first, so every
// VU spelling (vu, vugp, gp, lat, bare years like 2024/2026) and any .edu.in
// email land in one batch. The email check runs only in this browser; the
// email is never sent to our server.
export const VU_BATCH = "vu-all"; // the contract needs 3-40 characters

export const slug = (s: string) =>
  s.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

const VU_WORD = /^(vu[a-z0-9]*|vijaybhoomi[a-z]*|gp|lat|university)$/;
const GENERIC = /^(\d{2,4}|sep|september|batch)$/;

function isVuCode(code: string): boolean {
  const tokens = code.split("-").filter(Boolean);
  if (tokens.length === 0) return false;
  if (tokens.some((t) => VU_WORD.test(t))) return true;
  return tokens.every((t) => GENERIC.test(t)); // "2024", "sep-2024"
}

const isCollegeEmail = (email?: string) => !!email && /@([a-z0-9-]+\.)+edu\.in$/i.test(email.trim());

export function canonicalBatch(code: string, email?: string): string {
  const s = slug(code);
  return isVuCode(s) || isCollegeEmail(email) ? VU_BATCH : s;
}
