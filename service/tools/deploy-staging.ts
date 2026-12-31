#!/usr/bin/env node
// Prints the staging deploy plan. Executes it only when explicitly asked:
//   WHENBOAT_DEPLOY=staging node tools/deploy-staging.ts --execute
// Never run from CI or `npm test`. See docs/operations.md.

import { spawnSync } from "node:child_process";
import { SERVICE_ROOT } from "./lib/paths.ts";

const steps: [string, ...string[]][] = [
  ["npm", "run", "typecheck"],
  ["npm", "run", "lint"],
  ["npm", "test"],
  // Ingest first: the API binds the poller the ingest Worker exports.
  ["npx", "wrangler", "deploy", "-c", "wrangler.ingest.jsonc", "--env", "staging"],
  ["npx", "wrangler", "deploy", "-c", "wrangler.api.jsonc", "--env", "staging"],
];

console.log("Staging deploy plan (whenboat-api-staging, whenboat-ingest-staging):");
for (const s of steps) console.log(`  ${s.join(" ")}`);
console.log(
  "The API binds the router, so whenboat-router-staging must already be deployed (needs Docker): `npx wrangler deploy -c wrangler.router.jsonc --env staging`. The push Worker is deployed on its own.",
);
console.log(
  "Prerequisites: R2 bucket whenboat-data-staging, Analytics Engine dataset (staging is served on its workers.dev URL),",
);
console.log(
  "`wrangler login` or CLOUDFLARE_API_TOKEN, and optionally a separate 511 token (never production's): `wrangler secret put API_KEY_511_NONPROD -c wrangler.ingest.jsonc --env staging`.",
);

if (!process.argv.includes("--execute") || process.env.WHENBOAT_DEPLOY !== "staging") {
  console.log("\nDry run only. To execute: WHENBOAT_DEPLOY=staging npm run deploy:staging -- --execute");
  process.exit(0);
}
for (const s of steps) {
  console.log(`\n$ ${s.join(" ")}`);
  const [cmd, ...args] = s;
  const r = spawnSync(cmd, args, { cwd: SERVICE_ROOT, stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
