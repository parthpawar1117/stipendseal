// Bundles web/src/*.ts for the browser and copies the SDK's session WASM
// next to the bundle, where the SDK loads it from.
import { build } from "esbuild";
import { copyFile, mkdir } from "node:fs/promises";

const out = "web/public/js";
await mkdir(out, { recursive: true });
await build({
  entryPoints: ["web/src/app.ts", "web/src/probe.ts", "web/src/stats.ts"],
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  outdir: out,
  sourcemap: true,
  logLevel: "warning",
  define: { "process.env.NODE_ENV": '"production"' },
  external: ["node:*"], // only reached behind the SDK's own isNode check
});
await copyFile("node_modules/@terminal3/t3n-sdk/dist/wasm/generated/session.core.wasm", `${out}/session.core.wasm`);
console.log("web built");
