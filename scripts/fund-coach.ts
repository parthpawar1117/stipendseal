// Funds Batch Coach's agent with 20,000 credits: its invoke with pii_did
// needs 10,000 available (see README). getBalance() reports only the caller,
// so we can't read the agent's balance from here; run once, then again only
// when /api/coach reports coach_out_of_credit.
import { toBaseUnits } from "@terminal3/t3n-sdk";
import { adminSession } from "./t3.ts";
const AMOUNT = 20_000;
const { t3n, balance } = await adminSession();
await t3n.fundAgent(process.env.AGENT_DID!, toBaseUnits(AMOUNT), { note: "Batch Coach top-up" });
console.log("funded coach", AMOUNT, "· admin balance:", await balance());
