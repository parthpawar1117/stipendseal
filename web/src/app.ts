// StipendSeal page: pick a metric, type a number, sign in with email, seal
// it, see the batch band once 5 have joined, invite the rest.
import { METRICS, BANDS, MIN_ENTRIES, type Metric } from "./config.ts";
import * as t3 from "./t3.ts";
import { drawCard } from "./card.ts";
import { canonicalBatch } from "./batch.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const PENDING_KEY = "stipendseal:pending";

type Pending = { group: string; metric: Metric; value: number };
const state: { group: string; metric: Metric; mode: "seal" | "check"; last?: t3.Standing; codeResolve?: (c: string) => void } = {
  group: "",
  metric: "stipend",
  mode: "seal",
};

function show(step: string) {
  for (const s of document.querySelectorAll<HTMLElement>("[data-step]")) s.hidden = s.dataset.step !== step;
  $("app").dataset.at = step;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function say(id: string, text: string, tone: "" | "error" = "") {
  const el = $(id);
  el.textContent = text;
  el.dataset.tone = tone;
}

const inviteUrl = () => `${location.origin}/?b=${encodeURIComponent(state.group)}&m=${state.metric}`;
const inviteText = () =>
  `Kitna stipend milta hai sabko? 👀 Compare with our batch on StipendSeal: your number stays sealed in a hardware vault and is never tied to your name. Results unlock at ${MIN_ENTRIES}. ${inviteUrl()}`;

function readPending(): Pending | null {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY) ?? "null");
  } catch {
    return null;
  }
}
function writePending(p: Pending | null) {
  try {
    p ? localStorage.setItem(PENDING_KEY, JSON.stringify(p)) : localStorage.removeItem(PENDING_KEY);
  } catch {}
}

// ---------- step 1: metric + value ----------
function setMetric(m: Metric) {
  state.metric = m;
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-metric]")) b.setAttribute("aria-pressed", String(b.dataset.metric === m));
  const cfg = METRICS[m];
  const input = $<HTMLInputElement>("value");
  input.min = String(cfg.min);
  input.max = String(cfg.max);
  input.step = String(cfg.step);
  input.placeholder = cfg.hint;
  $("unit").textContent = cfg.unit;
  $("value-label").textContent = m === "stipend" ? "Your internship stipend" : `Your ${cfg.label}`;
  $("round-note").hidden = m !== "stipend";
}

function readValue(): number | null {
  const cfg = METRICS[state.metric];
  const v = Number($<HTMLInputElement>("value").value);
  if (!Number.isFinite(v) || v < cfg.min || v > cfg.max) return null;
  return cfg.toWire(v);
}

$("form-value").addEventListener("submit", (e) => {
  e.preventDefault();
  const group = canonicalBatch($<HTMLInputElement>("group").value);
  if (group.length < 3) return say("value-msg", "Batch code needs at least 3 letters or digits, like vu-aiml-2028.", "error");
  const value = readValue();
  if (value === null) return say("value-msg", `Enter a number between ${METRICS[state.metric].min} and ${METRICS[state.metric].max}.`, "error");
  state.group = group;
  state.mode = "seal";
  writePending({ group, metric: state.metric, value });
  say("value-msg", "");
  $("batch-name").textContent = group;
  if (t3.signedIn()) return seal();
  show("email");
  $<HTMLInputElement>("email").focus();
});

// ---------- step 2: email + code ----------
$("form-email").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $<HTMLInputElement>("email").value.trim();
  // A VU email joins the VU batch whatever code was typed (checked here, never sent).
  const p = readPending();
  if (p && canonicalBatch(p.group, email) !== p.group) {
    p.group = canonicalBatch(p.group, email);
    writePending(p);
    state.group = p.group;
    $("batch-name").textContent = p.group;
  }
  if (state.mode === "check") state.group = canonicalBatch(state.group, email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return say("email-msg", "That email doesn't look right.", "error");
  const btn = $<HTMLButtonElement>("email-btn");
  btn.disabled = true;
  say("email-msg", "Connecting to the Terminal 3 enclave…");
  try {
    const signing = t3.signIn(email, () => {
      show("code");
      $<HTMLInputElement>("code").focus();
      say("code-msg", `Code sent to ${email}. It expires in about a minute.`);
      return new Promise<string>((resolve) => (state.codeResolve = resolve));
    });
    await signing;
    await (state.mode === "check" ? checkBand() : seal());
  } catch (err) {
    show("email");
    say("email-msg", friendly(err), "error");
  } finally {
    btn.disabled = false;
  }
});

$("form-code").addEventListener("submit", (e) => {
  e.preventDefault();
  const code = $<HTMLInputElement>("code").value.replace(/\D/g, "");
  if (code.length !== 6) return say("code-msg", "The code has 6 digits.", "error");
  say("code-msg", "Checking…");
  state.codeResolve?.(code);
});

// ---------- returning student: show my band without retyping the number ----------
$("check-band").addEventListener("click", () => {
  const group = canonicalBatch($<HTMLInputElement>("group").value);
  if (group.length < 3) return say("value-msg", "Type your batch code first, like vu-aiml-2028.", "error");
  state.group = group;
  state.mode = "check";
  say("value-msg", "");
  if (t3.signedIn()) return void checkBand();
  show("email");
  say("email-msg", `Sign in with the same email you used to seal your ${METRICS[state.metric].label.toLowerCase()}.`);
  $<HTMLInputElement>("email").focus();
});

async function checkBand() {
  show("sealing");
  say("seal-msg", "Asking the enclave for your band…");
  try {
    // A student who never sealed was never funded, so a session call would fail on credit.
    if ((await t3.balance()) < 10_000) throw new Error("seal your own value for this batch first");
    result(await t3.standing(state.group, state.metric));
  } catch (err) {
    show("value");
    const m = String((err as Error)?.message ?? err);
    say("value-msg", /seal your own value/i.test(m)
      ? `No ${METRICS[state.metric].label.toLowerCase()} sealed by this email in ${state.group} yet. Type your number above and seal it.`
      : friendly(err), "error");
  }
}

// ---------- step 3: join, wait for credit, seal ----------
async function seal() {
  const p = readPending();
  if (!p) return show("value");
  show("sealing");
  const tick = (n: number, text: string) => {
    for (const li of document.querySelectorAll<HTMLElement>("#seal-steps li")) {
      const i = Number(li.dataset.i);
      li.dataset.state = i < n ? "done" : i === n ? "now" : "todo";
    }
    say("seal-msg", text);
  };
  try {
    tick(0, "Signed in. Creating your anonymous Terminal 3 profile…");
    if ((await t3.balance()) < 10_000) {
      await t3.ensureProfile().catch(() => {}); // already made on an earlier visit
      tick(1, "Asking the gatekeeper for starter credit…");
      const r = await fetch("/api/join", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ did: t3.currentDid() }) });
      if (r.status === 503) return waitlist();
      if (!r.ok) throw new Error(`join ${r.status} ${((await r.json().catch(() => ({}))) as { error?: string }).error ?? ""}`.trim());
      tick(2, "Credit on its way. Usually a few seconds…");
      if (!(await t3.waitForCredit())) return waitlist();
    }
    tick(3, "Sealing your number inside the enclave…");
    const s = await t3.submit(p.group, p.metric, p.value);
    writePending(null);
    state.group = p.group;
    state.metric = p.metric;
    tick(4, "Sealed.");
    result(s);
  } catch (err) {
    show("value");
    say("value-msg", friendly(err), "error");
  }
}

function waitlist() {
  show("waitlist");
  $("wait-batch").textContent = readPending()?.group ?? state.group;
}

$("wait-retry").addEventListener("click", () => seal());

// ---------- step 4: result ----------
function result(s: t3.Standing) {
  state.last = s;
  show("result");
  const cfg = METRICS[state.metric];
  $("r-batch").textContent = state.group;
  $("r-metric").textContent = cfg.label;
  $("r-joined").textContent = String(s.joined);
  const ring = $("ring");
  const pct = Math.min(1, s.joined / MIN_ENTRIES);
  ring.style.setProperty("--p", String(pct));
  if (s.ready) {
    const b = BANDS[s.band] ?? { title: s.band, line: "" };
    $("r-title").textContent = b.title;
    $("r-line").textContent = `${b.line} Based on ${s.joined} students in ${state.group}.`;
    $("r-state").dataset.ready = "true";
    $("share-card").hidden = false;
  } else {
    $("r-title").textContent = `${s.joined} of ${MIN_ENTRIES} joined`;
    $("r-line").textContent = `${s.needed} more from ${state.group} and everyone's band unlocks. Nobody sees anything before that.`;
    $("r-state").dataset.ready = "false";
    $("share-card").hidden = true;
  }
  $<HTMLAnchorElement>("wa").href = `https://wa.me/?text=${encodeURIComponent(inviteText())}`;
}

$("refresh").addEventListener("click", async () => {
  const btn = $<HTMLButtonElement>("refresh");
  btn.disabled = true;
  try {
    result(await t3.standing(state.group, state.metric));
  } catch (err) {
    say("r-msg", friendly(err), "error");
  } finally {
    btn.disabled = false;
  }
});

$("copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(inviteText());
    say("r-msg", "Invite copied. Paste it in your batch group.");
  } catch {
    say("r-msg", inviteUrl());
  }
});

$("share-card").addEventListener("click", async () => {
  const s = state.last;
  if (!s?.ready) return;
  const blob = await drawCard({ band: BANDS[s.band]?.title ?? s.band, metric: METRICS[state.metric].label, group: state.group, joined: s.joined });
  const file = new File([blob], "stipendseal.png", { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], text: inviteText() }).catch(() => {});
  } else {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "stipendseal.png";
    a.click();
  }
});

$("another").addEventListener("click", () => {
  $<HTMLInputElement>("value").value = "";
  show("value");
});

$("forget").addEventListener("click", async () => {
  try {
    await t3.forget(state.group, state.metric);
    say("r-msg", `Deleted your ${METRICS[state.metric].label.toLowerCase()} from ${state.group}.`);
  } catch (err) {
    say("r-msg", friendly(err), "error");
  }
});

function friendly(err: unknown): string {
  const m = String((err as Error)?.message ?? err);
  if (/InsufficientCredit/i.test(m)) return "Your starter credit hasn't landed yet. Try again in a minute.";
  if (/otp|code/i.test(m) && /invalid|wrong|expired/i.test(m)) return "That code didn't work or expired. Use the newest email only, then start again to get a new one. (" + m.slice(0, 80) + ")";
  if (/rate.?limit|too many|\b429\b/i.test(m)) return "Too many tries. Wait a few minutes and try again. (" + m.slice(0, 80) + ")";
  if (/out of range/i.test(m)) return "That number is outside the allowed range.";
  return "Something went wrong. Please try again. (" + m.slice(0, 120) + ")";
}

// ---------- boot ----------
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-metric]")) b.addEventListener("click", () => setMetric(b.dataset.metric as Metric));
const params = new URLSearchParams(location.search);
const pre = params.get("b");
if (pre) {
  $<HTMLInputElement>("group").value = canonicalBatch(pre);
  $("invited").hidden = false;
  $("invited-batch").textContent = canonicalBatch(pre);
}
const m = params.get("m") as Metric | null;
setMetric(m && m in METRICS ? m : "stipend");
const pending = readPending();
if (pending) {
  $<HTMLInputElement>("group").value = pending.group;
  setMetric(pending.metric);
}
fetch("/api/stats").then((r) => (r.ok ? r.json() : null)).then((s) => {
  if (s?.students) {
    $("count").textContent = `${s.students} students sealed so far`;
    $("count").hidden = false;
  }
}).catch(() => {});
show("value");
