# StipendSeal

> Third-year hostel corridor, offer letters just landed. Everyone asks "kitna mila?", nobody answers, and you still don't know if ₹25,000 a month is good for your batch.

StipendSeal lets a batch compare **internship stipend, CGPA or placement CTC** without anyone revealing theirs. Each student seals their number inside a [Terminal 3](https://terminal3.io) hardware enclave (a TEE). Nothing comes out until 5 classmates have joined. After that, each student gets back only a coarse band: top 10%, top 25%, top half or bottom half.

`T3N testnet` · `Rust → wasm32-wasip2 contract` · `TypeScript, @terminal3/t3n-sdk 5.50.0` · `39 tests` · built for the [Terminal 3 Build+Scale Agent Micro Grant](https://dorahacks.io/hackathon/t3-build-scale-grant/detail)

---

## Who it's for

**Indian college students in internship and placement season.** In India the "highest package" and "average package" figures come from colleges. Reporting has repeatedly shown these numbers are skewed by a few outliers or simply unverified ([CareerIndia on a viral ₹9 crore offer](https://www.careerindia.com/news/iit-kharagpur-9-crore-package-decoding-viral-hudson-river-trading-offer-011-69709.html), [Analytics India Magazine](https://analyticsindiamag.com/ai-trends/indian-college-placements-are-a-joke)).

The only honest benchmark is your own batch: same college, same year, same roles. That is exactly the group nobody tells their number to. Askers are afraid of looking nosy. Answerers are afraid of looking either boastful or underpaid.

We added **CGPA** for the same reason. Students want to know where they stand before deciding on research, higher studies or placement prep. A posted rank list is public shaming, and a "grades poll" in a WhatsApp group gets three votes.

## Why now

1. **Terminal 3's T3N network** (testnet, 2026) runs developer contracts as WebAssembly components inside a TEE. That lets an app *compute over* many users' private values without the app's own server holding them.
2. **Students can sign in with email OTP** and receive a random DID instead of handing over a name.
3. **Agents get per-function delegations from each user.**

Before these three existed together, "anonymous salary comparison" meant trusting a website's database and its promise. Glassdoor and AmbitionBox are examples: they store your salary next to your account.

## Evidence, stated plainly

**What we do not have yet:**
- Early users only: on launch night (2026-12-24) 6 students from one college sealed 8 numbers. No batch has reached 5 yet, so no band has been shown. Live counts: [stipendseal.vercel.app/stats.html](https://stipendseal.vercel.app/stats.html).
- The git history starts on 2026-12-23.

**What we have instead:**
- **Live app:** [stipendseal.vercel.app](https://stipendseal.vercel.app) · **live traction dashboard:** [/stats.html](https://stipendseal.vercel.app/stats.html).
- The contract is live on T3N testnet as `z:4e92c2747115256e2e5dbfd04a544063269b41e7:stipendseal`, version 0.2.0 (**contract id 1402**; 0.1.0 was id 1381).
- Unit tests for every privacy rule.
- Live scripts that run the real contract and a real agent against testnet, including tests where we try to break our own rules.

Each part re-runs from the repo with one command.

## Results

### Privacy rules are tested, not promised

39 tests in total: 16 run against the contract logic and 23 against the server and app.

| Claim | Test |
|---|---|
| Nothing about a batch is revealed until 5 people have joined | `nothing_is_revealed_until_five_have_joined`, plus `bands_follow_how_many_are_strictly_above_you` across batch sizes 1–20 ([contract/tests/logic.rs](contract/tests/logic.rs)) |
| The answer never contains a value | `the_answer_never_contains_a_value` uses batch `[91000, 47000, 33000, 25000, 18000, 12000]` and asserts that no figure from it appears in the output ([contract/tests/logic.rs](contract/tests/logic.rs)) |
| Error messages never echo your number | `errors_never_repeat_the_value_that_was_sent`: JSON parse errors drop serde's message ([contract/src/logic.rs](contract/src/logic.rs)) |
| Stipends are rounded before storage | `accepts_a_stipend_and_rounds_it_to_the_nearest_thousand`: 12,499 → 12,000, 12,500 → 13,000 |
| One batch can't read another batch | `a_batch_range_holds_its_own_entries_and_nothing_else`: the key range for `{group}/{metric}/` excludes look-alike groups |
| Only you can submit or delete your own entry; a delegate can't | `only_the_student_can_submit_or_forget_never_an_agent`; `self_only` refuses any delegated caller ([contract/src/logic.rs](contract/src/logic.rs)) |
| Batch Coach can't state a number it wasn't given | A deterministic guard checks every figure in the advice against the band and head-count the contract returned. It rejects "₹30,000" and "median CGPA 8.1" ([server/coach.test.ts](server/coach.test.ts)) |
| The gatekeeper never funds someone twice and never drains the admin | [server/join.test.ts](server/join.test.ts) |
| The traction dashboard counts students, seals and each batch's progress to 5 from activity-log labels only | [server/traction.test.ts](server/traction.test.ts) |
| Every spelling of one college's batch lands in one batch (`vu`, `vugp`, `2024`, `sep-2024`, any `@….edu.in` email → `vu-all`), while other colleges stay separate | [web/src/batch.test.ts](web/src/batch.test.ts) |

Run them:

```bash
cd contract && cargo test   # 16 passed
npm test                    # 23 passed
```

### Live runs on testnet, including our own break tests

All runs were on 2026-12-23 against the deployed contract, using [scripts/smoke.ts](scripts/smoke.ts) and [scripts/coach-live.ts](scripts/coach-live.ts).

| What we did | What T3N returned |
|---|---|
| Sealed a stipend as the first member of a batch | `{"ready":false,"joined":1,"needed":4}`. No band was given. |
| Asked for my standing on a metric I hadn't sealed | `"seal your own value for this batch first"` |
| Sealed an out-of-range CGPA | `"out of range for cgpa"` (the value itself is not echoed) |
| Asked Batch Coach (agent `invoke` with the student's grant) for advice | `200`: `{"ready":false,"joined":1,"needed":4}` → "Your batch needs 4 more before anyone's band unlocks…" |
| **Break test:** used Batch Coach's own agent key to `submit` a value on a student's behalf | **403 refused.** The student had granted the coach `standing` only. |
| Deleted my entry | `{"deleted":true}` |
| A brand-new user with 0 credit made a session call | `InsufficientCredit … required=10000000000`. This is why the gatekeeper exists. ([scripts/hold-test.ts](scripts/hold-test.ts)) |

### What it costs, measured

On testnet, 1 credit = 1,000,000 base units.

| Operation | Credits |
|---|---|
| Register the contract | ~1,550 |
| `submit` | ~120 |
| `standing` | ~60 |
| `forget` | ~70 |
| Session opened by a script | ~100 |
| **Available balance a new user needs before their first session call** | **10,000** (a hold, not a charge) |

## Demand evidence

- Students already go to paid and free salary sites for this: Glassdoor, AmbitionBox and LinkedIn Salary. None of them answers "my batch". All of them link the number to an account.
- Colleges publish placement statistics as marketing, and the press keeps finding them inflated or unverified (sources above).
- Pay transparency is now law elsewhere. The EU Pay Transparency Directive 2023/970 had to be in national law by 7 June 2026, and the first employer reports are due 7 June 2027 ([Baker McKenzie](https://www.bakermckenzie.com/en/insights/european-union-pay-transparency-directive-beyond-the-deadline)). India has no such law, so students have to make the comparison themselves.

## What it does

**For a student (no jargon):**
1. Open the link your batch shared, for example `…/?b=vu-aiml-2028`.
2. Pick Stipend, CGPA or Placement CTC, then type your number.
3. Enter your email and the 6-digit code Terminal 3 sends you.
4. You see "3 of 5 joined", with a WhatsApp invite button.
5. When the fifth classmate joins, tap *Check again*: "Top 25%. You're in the top quarter of your batch."
6. Share a card that shows the band only, never the number. Ask Batch Coach what to do about it. Add another metric with the same sign-in. Or delete your number.
7. Coming back later? Tap **Already sealed? Show my band**, sign in again, and see your band with nothing to retype: the contract answers from what you sealed before.

Classmates type batch codes differently (`vu`, `VUGP 2024`, `sep-2024`), and a batch that splits never reaches 5. The app folds every spelling of our launch college, and any `.edu.in` email, into one batch. That check runs in the browser only; the email is never sent to our server ([web/src/batch.ts](web/src/batch.ts)).

**What happens underneath:**
1. The browser runs the T3N SDK and opens an end-to-end encrypted session with the enclave. Our server is a same-origin relay ([server/proxy.ts](server/proxy.ts)): it forwards ciphertext and only the load-balancer affinity cookie.
2. The browser makes a T3N profile with placeholder name fields and calls `/api/join` with **only its DID** ([server/join.ts](server/join.ts)).
3. The gatekeeper adds that DID to the StipendSeal organisation and funds it with 11,000 credits. That covers the 10,000 hold plus room for calls. It does this once, and only while the admin keeps its own 10,500 reserve. Otherwise the student is waitlisted, and the number waits in `localStorage` on their phone.
4. The browser calls `submit` on the contract. Inside the TEE ([contract/src/lib.rs](contract/src/lib.rs)) the contract:
   - checks the caller is acting for themselves,
   - validates and rounds the value,
   - stores it in a private kv map under `{batch}/{metric}/{hex DID}`,
   - scans that batch's range,
   - returns only `joined` plus a band (or `needed`).
5. **Batch Coach** is an organisation-owned T3N agent. The student grants it `standing` on this contract and nothing else ([web/src/t3.ts](web/src/t3.ts), `grantCoach`). `/api/coach` calls `invoke` as the agent with `pii_did` set to the student. It gets back the band, and turns it into advice for stipend, CGPA or CTC. A guard drops any advice that contains a figure other than the head-count or the band's own percentage ([server/coach.ts](server/coach.ts)).

## The differentiator

| | Glassdoor / AmbitionBox | Anonymous Google Form poll | **StipendSeal** |
|---|---|---|---|
| Compares within *your* batch | ❌ company-wide | ✅ | ✅ |
| The operator can't see the number next to a name | ❌ tied to your account | ❌ the form owner sees every row | ✅ keyed by a random DID. The app never reads your email. |
| Small groups can't be de-anonymised | ⚠️ "not enough data" thresholds | ❌ 3 answers are 3 people | ✅ the contract refuses to answer under 5 |
| Gives you a percentile without exposing anyone's number | ❌ shows ranges from raw rows | ❌ shows raw rows | ✅ only a band leaves the enclave |
| Large datasets across companies and years | ✅ their real strength | ❌ | ❌ one batch at a time |

## How it fits the grant's scoring

The [Build+Scale Agent Micro Grant](https://dorahacks.io/hackathon/t3-build-scale-grant/detail) scores **80% traction** (T3 credits used across unique DIDs, plus a user dashboard) and **20% visibility**.

- **Every user is a unique T3N DID that spends credits.** Each student signs in with their own email (a new DID), joins the org, and spends credit on `submit` and `standing`. One student brings 4 classmates, because nothing unlocks below 5. Growth comes from the product's own threshold, not from us pushing it.
- **Three metrics, one link.** The same student can come back for stipend, CGPA and CTC, so one sign-up means more contract calls.
- **The agent spends credits on its own.** Each Batch Coach answer is an agent `invoke` billed to the org's agent DID and written to the activity log.
- **The dashboard is public and counts only.** [stipendseal.vercel.app/stats.html](https://stipendseal.vercel.app/stats.html) reads the org's T3N activity log (`/api/traction`, [server/traction.ts](server/traction.ts)) and shows students, seals per metric, band answers, Batch Coach answers, refused calls, each batch's progress to 5, and new students per day, with a table view and dark mode. No DIDs and no values. `/api/stats` ([server/stats.ts](server/stats.ts)) feeds the live counter on the landing page.
- **Visibility.** The share card carries the band, never the number, to WhatsApp and Instagram ([web/src/card.ts](web/src/card.ts)), so every share is an invite.

## How it uses Terminal 3

| T3N feature | Where | Why it matters here |
|---|---|---|
| Rust WASM component contract with `kv-store` `put` / `get` / `scan` / `delete` | [contract/src/lib.rs](contract/src/lib.rs), [contract/wit/world.wit](contract/wit/world.wit) | Cross-user aggregation inside the enclave. One map holds every student's sealed value, and the contract computes the band for one person without returning anyone's value. |
| Private map with readers/writers set to the contract id | [scripts/register.ts](scripts/register.ts) | Only the contract code reads or writes the entries. |
| `tenant-context` (calling user vs. delegated caller) | `self_only` / `subject` in [contract/src/logic.rs](contract/src/logic.rs) | A delegate can read a band but never submit or delete. |
| Email OTP authentication in the browser, through a same-origin relay | [web/src/t3.ts](web/src/t3.ts), [server/proxy.ts](server/proxy.ts) | Students sign in without wallets. The T3N node sends no CORS headers for our origin, so we relay requests and pass only the GCLB cookie. |
| Organisation membership + `fundAgent` sponsorship | [server/join.ts](server/join.ts) | Students never buy credits. The org pays, capped and rate-limited. |
| Agent + `updateMemberDelegation` with `fanOutGrant(["standing"])` + `invoke(pii_did)` | [web/src/t3.ts](web/src/t3.ts), [server/coach.ts](server/coach.ts) | An AI agent that works on a student's private data with a one-function key. Every call is billed to the agent and recorded in the activity log. |
| Activity log `custom` labels (`seal_op`, `group`, `metric`, `joined`, `ready`) | `answer()` and `labels()` in [contract/src/lib.rs](contract/src/lib.rs), [contract/src/logic.rs](contract/src/logic.rs) | Traction, including each batch's progress to 5, is counted from the log ([server/traction.ts](server/traction.ts)), without any value or DID in it. |

### Notes for the Terminal 3 team (from building this)

1. **`invoke()` drops the refusal body.** The thrown error carries only the status, so a 403 for `insufficient_credit` looks the same as a 403 for a missing delegation. We pass a custom `fetch` to read `reason` ([server/coach.ts](server/coach.ts)). Putting `reason` and `request_id` on `InvokeError` would fix this.
2. **The 10,000-credit available-balance hold** applies to a new user's first session call and to agent `invoke` with `pii_did`. For consumer onboarding, that means 10k per user before any work is done. A per-org sponsored hold, or a much smaller hold for users whose org funds them, would let apps like this onboard a classroom.
3. **`submitUserInput({ organisationDid })` leaves the org a standing `get-profile` grant on email and name.** We saw it in our own `getMemberDelegation`. That is reasonable for KYC apps, but it is a surprise for privacy apps. We now omit `organisationDid`. An explicit opt-in, or a documented note, would help.
4. **Owner read of `adminReadable:false` maps** (reported in the developer group). We state this caveat in the app itself until it is fixed.
5. **`addOrganisationMember` requires a profile first** (`"can't attribute a non-user"`). A DID-only membership would let anonymous apps skip the placeholder profile.

## Architecture

```
Phone browser ──(E2E encrypted, via /t3n relay)──► T3N enclave
   │  email OTP → DID                                 │ contract z:<tenant>:stipendseal
   │  submit / standing / forget ────────────────────►│   kv map  {batch}/{metric}/{did} → value
   │                                                  │   returns {joined, band | needed}
   ├─► /api/join {did} ─► admin: addOrganisationMember + fundAgent(11,000)
   └─► /api/coach {did,batch,metric} ─► agent invoke(standing, pii_did) ─► band ─► advice + number guard
```

- **Contract:** Rust, wit-bindgen 0.49, `wasm32-wasip2`, 169 KB.
- **Web:** TypeScript + esbuild, no framework. One page, with Hinglish copy.
- **Server:** `node:http` for dev; the same handlers run as serverless functions. `@terminal3/t3n-sdk` 5.50.0.

## Use cases

**A third-year intern at a Pune college**
- **Scenario:** they took a ₹15k/month offer and suspect it's low.
- **With StipendSeal:** they post the link in the batch group. Nine people seal. They're in the bottom half, and Batch Coach suggests raising it at the PPO conversation.
- **Before this:** they had a vague Glassdoor range for the whole company and a group chat where nobody answered.

**A second-year student deciding between research and placements**
- **With StipendSeal:** they seal their CGPA in their section's batch and learn they're in the top 25%. That's enough to apply for the professor's research internship.
- **Before this:** the only signal was a posted rank list, or guessing.

**A placement coordinator (student volunteer)**
- **With StipendSeal:** they share one CTC link with the batch and get a truthful spread of bands. No spreadsheet of everyone's package sits in their Drive.
- **Before this:** a Google Form whose owner could see every row with a name next to it.

## Built during the grant

All of StipendSeal's code was written between 2026-12-23 and the submission, and the git history starts on 2026-12-23.

Pre-existing pieces:
- `@terminal3/t3n-sdk`.
- The WIT interface files copied from [Terminal-3/agent-vault-starter](https://github.com/Terminal-3/agent-vault-starter).
- The same-origin relay pattern, learned from tenho-direito (Apache-2.0). It was rewritten here, not copied.

## Check it yourself

| Resource | Where |
|---|---|
| Contract on testnet | id **1402** (v0.2.0; v0.1.0 was 1381), `z:4e92c2747115256e2e5dbfd04a544063269b41e7:stipendseal` |
| Organisation / Batch Coach agent DIDs | `did:t3n:300d588f760dc5f7be0875f0cbe4711d2f831125` / `did:t3n:4625fc308021011fc6797889c0bde981e478a6d5` |
| Unit tests | `cd contract && cargo test` (16) · `npm test` (23) |
| Live smoke test | `cd scripts && npx tsx --env-file=<your .env> smoke.ts` |
| Live coach + break test | `cd scripts && npx tsx --env-file=<your .env> coach-live.ts` |
| Run locally | `npm install && npm run dev` → http://localhost:5173 |
| Live app | https://stipendseal.vercel.app (T3N testnet) |
| Live traction dashboard | https://stipendseal.vercel.app/stats.html: students, seals per metric, batch head-counts towards 5, coach answers, refused calls, all counted from the T3N activity log |
| Demo video | https://youtu.be/5Ht1ubDtJCs |

## What doesn't work yet

- **Credit caps the number of students.** Terminal 3 topped our tenant up to ~10M testnet credits on 2026-12-23. At 11,000 per student that is roughly 900 students. When it runs out, the gatekeeper waitlists new students and their number waits on their phone.
- **We can't read the coach agent's balance from the admin side** (`getBalance` reports only the caller). We fund it in fixed steps ([scripts/fund-coach.ts](scripts/fund-coach.ts)), and `/api/coach` reports `coach_out_of_credit` when it runs dry.
- **The tenant owner can read raw entries on testnet** (Terminal 3's known `adminReadable:false` issue). Entries are keyed by DID and the app never reads emails, so this exposes values by DID, not by name. We still don't claim "even we can't see it".
- **Batch codes are not access-controlled.** Anyone with the link can join a batch, so a batch could be padded with fake entries to cross the 5-entry threshold. Each entry costs a real T3N account with a verified email, and `/api/join` is rate-limited to 60 per IP per hour (a whole campus can share one IP) and 5 per DID per hour ([server/join.ts](server/join.ts)). That raises the cost of padding but does not prevent it.
- **Bands are coarse on purpose.** With 5–9 people, "top 10%" means nobody above you, so it can reveal that you are the highest in your batch. That's the price of any rank answer.

## Team

| Name | Role | Contact |
|---|---|---|
| Parth Pawar | Solo builder: contract, app, agent | [@parthpawar1117](https://github.com/parthpawar1117) |
