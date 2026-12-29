// Deployment configuration that tests elsewhere can't see: Workers Logs
// defaults per environment, how the ingest workflow handles R2 credentials, and
// that the production Workers, the contract and every release client agree on
// the API, board and site hosts.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { fetchFeed } from "../../src/lib/gtfs/fetch.ts";
import { SERVICE_ROOT } from "./feeds.ts";

interface WranglerEnv {
  observability?: { enabled: boolean };
  vars?: Record<string, unknown>;
  workers_dev?: boolean;
  routes?: { pattern: string; custom_domain?: boolean; zone_name?: string }[];
  r2_buckets?: { binding: string; bucket_name: string }[];
  d1_databases?: { binding: string; database_id: string }[];
  services?: { binding: string; service: string }[];
  analytics?: { binding: string };
  analytics_engine_datasets?: { binding: string; dataset: string }[];
  previews?: Omit<WranglerEnv, "previews">;
}
interface Wrangler extends WranglerEnv {
  env: Record<string, WranglerEnv>;
}

/** Our wrangler files are JSONC: whole-line comments and trailing commas, no "//" inside strings. */
function jsonc(path: string): Wrangler {
  const text = readFileSync(path, "utf8")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/,(\s*[}\]])/g, "$1");
  return JSON.parse(text) as Wrangler;
}
const wrangler = (file: string): Wrangler => jsonc(join(SERVICE_ROOT, file));

/** Wrangler inherits `observability` into an environment unless the environment sets it. */
const logsOn = (c: Wrangler, env: string) => (c.env[env]?.observability ?? c.observability)?.enabled ?? false;

describe("Workers Logs", () => {
  for (const file of ["wrangler.api.jsonc", "wrangler.ingest.jsonc", "wrangler.push.jsonc"]) {
    it(`${file}: off in production by default, on for local and staging`, () => {
      const c = wrangler(file);
      expect(logsOn(c, "production")).toBe(false);
      expect(logsOn(c, "staging")).toBe(true);
      expect(c.observability?.enabled).toBe(true);
    });
  }
});

describe("usage counts", () => {
  for (const name of ["staging", "production"])
    it(`${name}: the admin API reads what the API Worker writes`, () => {
      const api = wrangler("wrangler.api.jsonc").env[name]!;
      const push = wrangler("wrangler.push.jsonc").env[name]!;
      const database = (c: WranglerEnv) => c.d1_databases?.find((d) => d.binding === "SHARING")?.database_id;
      expect(database(push)).toBeTruthy();
      expect(database(push)).toBe(database(api));
      const dataset = api.analytics_engine_datasets?.find((d) => d.binding === "USAGE")?.dataset;
      expect(push.vars?.USAGE_DATASET).toBe(dataset);
      expect(push.analytics?.binding).toBe(dataset && "ANALYTICS");
    });
});

describe("router counts", () => {
  const dataset = (file: string, name: string) =>
    wrangler(file).env[name]?.analytics_engine_datasets?.find((d) => d.binding === "ROUTER_USE")?.dataset;

  for (const name of ["staging", "production"])
    it(`${name}: the admin API reads what the routers write`, () => {
      const read = Object.entries(wrangler("wrangler.push.jsonc").env[name]!.vars!.ROUTER_DATASETS as object);
      for (const [environment, name] of read) expect(name).toBe(dataset("wrangler.router.jsonc", environment));
    });

  it("an API with a router counts beside it, and production's admin API reads it", () => {
    const { env } = wrangler("wrangler.api.jsonc");
    const production = wrangler("wrangler.push.jsonc").env.production!.vars!.ROUTER_DATASETS as object;
    for (const [name, c] of Object.entries(env)) {
      const bound = c.services?.some((s) => s.binding === "ROUTER") ?? false;
      expect(dataset("wrangler.api.jsonc", name)).toBe(bound ? dataset("wrangler.router.jsonc", name) : undefined);
      expect(name in production, name).toBe(bound);
    }
  });
});

describe("ingest workflow", () => {
  interface Step {
    name?: string;
    run?: string;
    env?: Record<string, string>;
  }
  const wf = parse(readFileSync(join(SERVICE_ROOT, "..", ".github/workflows/ingest.yml"), "utf8")) as {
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

  // The job checks out the default branch, so merging a source into the config would publish it
  // at the next 02:17 run, before any Worker or board is deployed. The CLI holds a new source
  // for staging and production (test/unit/source-copies.test.ts); here, that the only way the
  // workflow passes --add-sources is its by-hand input, off by default.
  it("adds a new operator only on a run by hand with add_sources", () => {
    const doc = parse(readFileSync(join(SERVICE_ROOT, "..", ".github/workflows/ingest.yml"), "utf8")) as {
      on: { workflow_dispatch: { inputs: Record<string, { type: string; default: unknown }> } };
    };
    expect(doc.on.workflow_dispatch.inputs.add_sources).toMatchObject({ type: "boolean", default: false });
    const step = job.steps.find((s) => s.name === "Import and publish");
    expect(step?.env?.ADD_SOURCES).toBe("${{ inputs.add_sources && '--add-sources' || '' }}");
    expect(step?.run?.trim().split("\n").at(-1)).toBe(
      "node tools/import.ts import --s3 --env production $FORCE $ADD_SOURCES",
    );
    const cli = readFileSync(join(SERVICE_ROOT, "tools/import.ts"), "utf8");
    expect(cli).toContain(
      'newSources: values.env === undefined || values["add-sources"] || Object.keys(files).length > 0 ? "add" : "hold"',
    );
  });
});

// Pull request previews (.github/workflows/preview.yml) are Worker Previews of
// the staging Workers. Their code is unreviewed, so they must never reach
// production's data or Workers.
describe("pull request previews", () => {
  const REPO = join(SERVICE_ROOT, "..");
  interface Workflow {
    jobs: Record<string, { steps: { run?: string }[] }>;
  }
  const PREVIEW = ".github/workflows/preview.yml";
  const CLEANUP = ".github/workflows/preview-cleanup.yml";
  const workflow = (file: string) => parse(readFileSync(join(REPO, file), "utf8")) as Workflow;
  const wranglerLines = (wf: Workflow) =>
    Object.values(wf.jobs)
      .flatMap((j) => j.steps.map((s) => s.run ?? ""))
      .join("\n")
      .split("\n")
      .filter((l) => l.includes("wrangler "));

  it("API previews read staging's bucket and nothing else", () => {
    const api = wrangler("wrangler.api.jsonc");
    const buckets = (api.env.staging?.previews?.r2_buckets ?? []).map((b) => b.bucket_name);
    expect(buckets).toEqual(["whenboat-data-staging"]);
    expect(api.env.staging?.previews?.vars?.ENVIRONMENT).toBe("staging");
    expect(api.previews).toBeUndefined();
    expect(api.env.production?.previews).toBeUndefined();
  });

  it("board previews read staging's 3D tiles and nothing else", () => {
    const board = jsonc(join(REPO, "web/wrangler.jsonc"));
    const buckets = (board.env.staging?.previews?.r2_buckets ?? []).map((b) => b.bucket_name);
    expect(buckets).toEqual(["whenboat-tiles-staging"]);
    expect(board.env.production?.previews).toBeUndefined();
  });

  it("the workflows create and delete previews of staging Workers only", () => {
    const create = wranglerLines(workflow(PREVIEW));
    expect(create.length).toBe(2);
    for (const l of create) expect(l).toMatch(/wrangler preview .*--env staging --name "\$PREVIEW"/);
    const remove = wranglerLines(workflow(CLEANUP));
    expect(remove.length).toBe(1);
    expect(remove[0]).toMatch(/wrangler preview delete .*--worker-name "\$worker"/);
    const cleanup = readFileSync(join(REPO, CLEANUP), "utf8");
    expect(cleanup).toContain("for worker in whenboat-api-staging whenboat-web-staging; do");
  });
});

// Hosts are recorded in several products: the API
// is api.whenboat.com, the departure board whenboat.app, and the marketing,
// legal and support pages whenboat.com. A release client pointed at a host no
// Worker serves fails for every rider, so any drift fails here. The client
// files are read, never imported.
describe("production hosts", () => {
  const REPO = join(SERVICE_ROOT, "..");
  const read = (rel: string) => readFileSync(join(REPO, rel), "utf8");
  const origin = (url: string | undefined) => {
    try {
      return url ? new URL(url).origin : `(not set: ${String(url)})`;
    } catch {
      return `(not a URL: ${String(url)})`;
    }
  };
  const customDomains = (env: WranglerEnv | undefined) =>
    (env?.routes ?? []).map((r) => (r.custom_domain ? `https://${r.pattern}` : `(not a custom domain: ${r.pattern})`));

  /**
   * An xcconfig setting's Release value: the last `NAME[config=Release]` line,
   * else the last unconditional `NAME` line. `$()` is xcconfig's escape that
   * keeps `//` from starting a comment.
   */
  function xcconfig(text: string, name: string): string | undefined {
    let plain: string | undefined;
    let release: string | undefined;
    for (const line of text.split("\n")) {
      const m = /^\s*([A-Z0-9_]+)(\[[^\]]*\])?\s*=\s*(.*?)\s*$/.exec(line);
      if (m?.[1] !== name) continue;
      const value = (m[3] ?? "").replaceAll("$()", "");
      if (m[2] === undefined) plain = value;
      else if (m[2] === "[config=Release]") release = value;
    }
    return release ?? plain;
  }

  function properties(text: string, name: string): string | undefined {
    for (const line of text.split("\n")) {
      const m = /^\s*([^#!=\s]+)\s*[=:]\s*(.*?)\s*$/.exec(line);
      if (m?.[1] === name) return m[2];
    }
    return undefined;
  }

  const prod = wrangler("wrangler.api.jsonc").env.production;
  const contract = parse(read("service/contracts/openapi.yaml")) as {
    info: { license?: { url?: string } };
    servers: { url: string; description?: string }[];
  };
  const xc = read("apple/Config/Base.xcconfig");
  const gradle = read("android/gradle.properties");
  const kts = read("android/app/build.gradle.kts");
  const manifest = read("android/app/src/main/AndroidManifest.xml");
  const domains = JSON.parse(read("web/src/data/domains.json")) as { board?: string; site?: string; apiBase?: string };

  // Android names its hosts in gradle.properties and wires them up in
  // app/build.gradle.kts, so a property's name says nothing about its use.
  // These follow the build file from each use back to the property:
  //   val web = prop("whenboat.webHost")
  //   manifestPlaceholders["webHost"] = web
  //   buildConfigField("String", "PRIVACY_URL", "\"https://$web/privacy\"")

  /** The value of the Gradle property `expr` names: `prop("…")` itself, or a `val` assigned from one. */
  function gradleValue(expr: string): string {
    const direct = /^prop\("([^"]+)"\)$/.exec(expr.trim())?.[1];
    const viaVal = /^\w+$/.test(expr.trim())
      ? new RegExp(String.raw`\bva[lr]\s+${expr.trim()}\s*=\s*prop\("([^"]+)"\)`).exec(kts)?.[1]
      : undefined;
    const prop = direct ?? viaVal;
    return (prop === undefined ? undefined : properties(gradle, prop)) ?? `(unresolved: ${expr.trim()})`;
  }

  /** A String BuildConfig field's value (first definition), with `$x`, `${x}` and `${prop("…")}` resolved. */
  function androidBuildConfig(field: string): string | undefined {
    const m = new RegExp(String.raw`buildConfigField\(\s*"String"\s*,\s*"${field}"\s*,\s*"\\"(.*?)\\""\s*\)`).exec(kts);
    return m?.[1]?.replace(/\$\{([^}]+)\}|\$(\w+)/g, (_, braced: string | undefined, bare: string | undefined) =>
      gradleValue(braced ?? bare ?? ""),
    );
  }

  /** Every host in an autoVerify (verified https) intent filter, placeholders resolved. */
  function androidAppLinkHosts(): string[] {
    const xml = manifest.replace(/<!--[\s\S]*?-->/g, "");
    const hosts: string[] = [];
    for (const filter of xml.matchAll(
      /<intent-filter\b[^>]*android:autoVerify="true"[^>]*>([\s\S]*?)<\/intent-filter>/g,
    ))
      for (const [, raw = ""] of (filter[1] ?? "").matchAll(/android:host="([^"]*)"/g)) {
        const placeholder = /^\$\{(\w+)\}$/.exec(raw)?.[1];
        const expr =
          placeholder === undefined
            ? undefined
            : new RegExp(String.raw`manifestPlaceholders\["${placeholder}"\]\s*=\s*([^\n]+)`).exec(kts)?.[1];
        hosts.push(
          placeholder === undefined ? raw : gradleValue(expr ?? `(no manifestPlaceholders["${placeholder}"])`),
        );
      }
    return hosts;
  }

  it("the production API Worker serves exactly one https custom domain and no workers.dev URL", () => {
    expect(prod?.workers_dev).toBe(false);
    expect(prod?.routes).toEqual([{ pattern: expect.stringMatching(/^[a-z0-9.-]+$/) as unknown, custom_domain: true }]);
  });

  it("the contract and every release client use the production Worker's host", () => {
    const worker = `https://${prod?.routes?.[0]?.pattern ?? "(no route)"}`;
    const seen = {
      "service/contracts/openapi.yaml servers (Production)": origin(
        contract.servers.find((s) => /^production\b/i.test(s.description ?? ""))?.url,
      ),
      "apple/Config/Base.xcconfig WB_API_BASE (Release)": origin(xcconfig(xc, "WB_API_BASE")),
      "android/gradle.properties whenboat.apiBase.release": origin(properties(gradle, "whenboat.apiBase.release")),
      "web/src/data/domains.json apiBase": origin(domains.apiBase),
    };
    expect(seen).toEqual(Object.fromEntries(Object.keys(seen).map((k) => [k, worker])));
  });

  it("the board and the marketing site are each served by their own production Worker on the hosts domains.json names", () => {
    const board = jsonc(join(REPO, "web/wrangler.jsonc")).env.production;
    const site = jsonc(join(REPO, "web/wrangler.site.jsonc")).env.production;
    expect(origin(domains.board)).not.toBe(origin(domains.site));
    expect({
      "web/wrangler.jsonc env.production routes": customDomains(board),
      // The apex is canonical; www may follow it.
      "web/wrangler.site.jsonc env.production first route": customDomains(site)[0],
    }).toEqual({
      "web/wrangler.jsonc env.production routes": [origin(domains.board)],
      "web/wrangler.site.jsonc env.production first route": origin(domains.site),
    });
  });

  it("the contract's terms link, the feed downloader's User-Agent and every client's legal links name the same site", async () => {
    const site = origin(domains.site);
    expect(site).toMatch(/^https:\/\//);
    let userAgent = "";
    await fetchFeed("https://feed.test/gtfs.zip", null, {
      maxBytes: 10,
      fetch: (_: unknown, init?: RequestInit) => {
        userAgent = new Headers(init?.headers).get("User-Agent") ?? "";
        return Promise.resolve(new Response(null, { status: 304 }));
      },
    });
    const seen = {
      "service/contracts/openapi.yaml info.license.url": origin(contract.info.license?.url),
      "service/src/lib/gtfs/fetch.ts User-Agent": origin(/\(\+(https?:\/\/[^)\s]+)\)/.exec(userAgent)?.[1]),
      "apple/Config/Base.xcconfig WB_SITE_BASE": origin(xcconfig(xc, "WB_SITE_BASE")),
      ...Object.fromEntries(
        ["PRIVACY_URL", "TERMS_URL", "LICENSES_URL", "SUPPORT_URL"].map((f) => [
          `android/app/build.gradle.kts BuildConfig.${f}`,
          origin(androidBuildConfig(f)),
        ]),
      ),
    };
    expect(seen).toEqual(Object.fromEntries(Object.keys(seen).map((k) => [k, site])));
  });

  // Android verifies an autoVerify filter against /.well-known/assetlinks.json
  // on its host, and one host that fails takes every declared host with it on
  // Android 11 and lower. So the app claims verified https links only on a
  // WhenBoat web host, and only once that file is in the web sources that
  // host is built from (docs/flows/share-a-boat.md).
  it("Android claims verified app links only on a WhenBoat web host that publishes assetlinks.json", () => {
    const hosts = androidAppLinkHosts();
    const published = [
      [origin(domains.board), "web/public/.well-known/assetlinks.json"],
      [origin(domains.site), "web/site/public/.well-known/assetlinks.json"],
    ]
      .filter(([, file]) => existsSync(join(SERVICE_ROOT, "..", file ?? "")))
      .map(([host]) => host);
    for (const h of hosts)
      expect(published, `AndroidManifest.xml autoVerify host ${h} publishes no assetlinks.json`).toContain(
        origin(`https://${h}`),
      );
    expect(hosts).toEqual(["whenboat.app"]);
  });
});
