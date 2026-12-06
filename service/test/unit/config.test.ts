// Deployment configuration that tests elsewhere can't see: Workers Logs
// defaults per environment and how the ingest workflow handles R2 credentials.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { SERVICE_ROOT } from "./feeds.ts";

interface WranglerEnv {
  observability?: { enabled: boolean };
  vars?: Record<string, string>;
}
interface Wrangler extends WranglerEnv {
  env: Record<string, WranglerEnv>;
}

/** Our wrangler files are JSONC: line comments and trailing commas, no "//" inside strings. */
function wrangler(file: string): Wrangler {
  const text = readFileSync(join(SERVICE_ROOT, file), "utf8")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/,(\s*[}\]])/g, "$1");
  return JSON.parse(text) as Wrangler;
}

/** Wrangler inherits `observability` into an environment unless the environment sets it. */
const logsOn = (c: Wrangler, env: string) => (c.env[env]?.observability ?? c.observability)?.enabled ?? false;

describe("Workers Logs", () => {
  for (const file of ["wrangler.api.jsonc", "wrangler.ingest.jsonc"]) {
    it(`${file}: off in production by default, on for local and staging`, () => {
      const c = wrangler(file);
      expect(logsOn(c, "production")).toBe(false);
      expect(logsOn(c, "staging")).toBe(true);
      expect(c.observability?.enabled).toBe(true);
    });
  }
});

describe("ingest workflow", () => {
  interface Step {
    name?: string;
    run?: string;
    env?: Record<string, string>;
  }
  const wf = parse(readFileSync(join(SERVICE_ROOT, "..", ".github", "workflows", "ingest.yml"), "utf8")) as {
    jobs: { import: { env?: Record<string, string>; steps: Step[] } };
  };
  const job = wf.jobs.import;

  it("gives R2 credentials only to the steps that need them", () => {
    expect(Object.keys(job.env ?? {}).filter((k) => k.startsWith("R2_"))).toEqual([]);
    const withSecrets = job.steps.filter((s) => Object.keys(s.env ?? {}).some((k) => k.startsWith("R2_")));
    expect(withSecrets.map((s) => s.name)).toEqual(["Check configuration", "Import and publish"]);
  });

  it("installs runtime dependencies without install scripts and imports as production", () => {
    const installs = job.steps.filter((s) => s.run?.includes("npm ci"));
    expect(installs.map((s) => s.run?.trim())).toEqual(["npm ci --omit=dev --ignore-scripts"]);
    expect(job.steps.find((s) => s.name === "Import and publish")?.run).toMatch(/--s3 --env production/);
  });
});
