// Builds .vercel/output (Vercel Build Output API v3) so the deploy is exactly
// what we test locally: static page + one Node function. Our server code is
// bundled; the T3N SDK is installed into the function as a normal package,
// because its WASI shim starts worker threads from files next to itself and
// breaks when bundled.
import { build } from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { execSync } from "node:child_process";

const OUT = ".vercel/output";
const FN = `${OUT}/functions/api.func`;
await rm(OUT, { recursive: true, force: true });

execSync("node web/build.mjs", { stdio: "inherit" });
await mkdir(`${OUT}/static`, { recursive: true });
await cp("web/public", `${OUT}/static`, { recursive: true });
await rm(`${OUT}/static/probe.html`, { force: true });
await rm(`${OUT}/static/js/probe.js`, { force: true });
await rm(`${OUT}/static/js/probe.js.map`, { force: true });

await mkdir(FN, { recursive: true });
await build({
  entryPoints: ["server/vercel.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  outfile: `${FN}/index.mjs`,
  logLevel: "warning",
  external: ["@terminal3/t3n-sdk"],
});
// Pin the exact SDK version we tested with, not the package.json range.
const sdk = JSON.parse(await readFile("node_modules/@terminal3/t3n-sdk/package.json", "utf8")).version;
await writeFile(`${FN}/package.json`, JSON.stringify({ type: "module", private: true, dependencies: { "@terminal3/t3n-sdk": sdk } }));
execSync("npm install --omit=dev --no-audit --no-fund --loglevel=error", { cwd: FN, stdio: "inherit" });
await writeFile(
  `${FN}/.vc-config.json`,
  JSON.stringify({ runtime: "nodejs22.x", handler: "index.mjs", launcherType: "Nodejs", maxDuration: 30, regions: ["sin1"] }, null, 2),
);

await writeFile(
  `${OUT}/config.json`,
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: "^/api/(health|join|coach|stats|traction)$", dest: "/api?__path=/api/$1" },
        { src: "^/t3n/(.*)$", dest: "/api?__path=/t3n/$1" },
        { handle: "filesystem" },
      ],
    },
    null,
    2,
  ),
);
console.log("vercel output built");
