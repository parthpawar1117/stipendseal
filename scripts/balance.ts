// Prints the tenant's available credits (to watch for Terminal 3 top-ups).
import { adminSession } from "./t3.ts";
const { balance } = await adminSession();
console.log("available credits:", await balance());
