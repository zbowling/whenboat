// Ingest dispatch: which 511 token each environment may poll with, and the cap.
import { describe, expect, it } from "vitest";
import { maxCallsPerHour, REALTIME_CRON, realtimeToken, runScheduled, type IngestEnv } from "../../src/ingest/run.ts";
import { countingStore } from "../../src/lib/store/types.ts";
import { matching, urlOf } from "../shared/matchers.ts";
import { fake511, MON_1650, seededStore } from "./helpers.ts";

const PROD_KEY = "prod-key-not-real";
const STAGING_KEY = "staging-key-not-real";

/** Runs one realtime tick and reports the 511 api_key values it sent. */
async function tick(env: IngestEnv) {
  const { store } = await seededStore();
  const counted = countingStore(store);
  const up = fake511({ tu: () => "delay" });
  const keysSent: string[] = [];
  const spy = ((input: string | URL | Request, init?: RequestInit) => {
    keysSent.push(urlOf(input).searchParams.get("api_key") ?? "");
    return up.fetch(input, init);
  }) as typeof fetch;
  const out = await runScheduled(
    REALTIME_CRON,
    counted,
    { REGIONS: "sfbay", ...env },
    {
      now: () => MON_1650 + 60_000,
      fetch: spy,
      random: () => 0.5,
      log: () => undefined,
    },
  );
  return { result: out.sfbay as { status: string; detail?: string }, keysSent, io: counted.reads + counted.writes };
}

describe("511 token per environment", () => {
  it("production polls with API_KEY_511", async () => {
    const r = await tick({ ENVIRONMENT: "production", API_KEY_511: PROD_KEY });
    expect(r.result.status).toBe("updated");
    expect(r.keysSent).toEqual([PROD_KEY, PROD_KEY]);
  });

  it("staging never polls on production's token: API_KEY_511 alone leaves realtime off", async () => {
    const r = await tick({ ENVIRONMENT: "staging", API_KEY_511: PROD_KEY });
    expect(r.result).toEqual({ status: "disabled", writes: 0, calls: 0, detail: matching(/NONPROD/) });
    expect(r.keysSent).toEqual([]);
    expect(r.io).toBe(0);
  });

  it("staging and local development poll only with their own API_KEY_511_NONPROD", async () => {
    for (const ENVIRONMENT of ["staging", "development", undefined]) {
      const r = await tick({ ENVIRONMENT, API_KEY_511: PROD_KEY, API_KEY_511_NONPROD: STAGING_KEY });
      expect(r.result.status, String(ENVIRONMENT)).toBe("updated");
      expect(r.keysSent).toEqual([STAGING_KEY, STAGING_KEY]);
    }
  });

  it("logs one status line with the join counts, and never the key", async () => {
    const { store } = await seededStore();
    const up = fake511({ tu: () => "delay" });
    const lines: string[] = [];
    await runScheduled(
      REALTIME_CRON,
      store,
      { REGIONS: "sfbay", ENVIRONMENT: "staging", API_KEY_511_NONPROD: STAGING_KEY },
      { now: () => MON_1650 + 60_000, fetch: up.fetch, random: () => 0.5, log: (m) => lines.push(m) },
    );
    expect(lines).toEqual([
      matching(/^sfbay realtime: updated calls=2 writes=\d+ trips=\d+ unknown=0 ambiguous=0 unsupported=0$/),
    ]);
    expect(lines.join("\n")).not.toContain(STAGING_KEY);
  });

  it("production ignores API_KEY_511_NONPROD", async () => {
    const r = await tick({ ENVIRONMENT: "production", API_KEY_511_NONPROD: STAGING_KEY });
    expect(r.result.status).toBe("disabled");
    expect(r.keysSent).toEqual([]);
  });

  it("treats blank secrets as unset", () => {
    expect(realtimeToken({ ENVIRONMENT: "production", API_KEY_511: "  " })).toEqual({ apiKey: undefined });
    expect(realtimeToken({ ENVIRONMENT: "staging", API_KEY_511_NONPROD: "" })).toEqual({ apiKey: undefined });
  });
});

describe("REALTIME_MAX_CALLS_PER_HOUR", () => {
  it("an explicit 0 turns polling off before any storage or network access", async () => {
    const r = await tick({ ENVIRONMENT: "production", API_KEY_511: PROD_KEY, REALTIME_MAX_CALLS_PER_HOUR: "0" });
    expect(r.result).toMatchObject({ status: "disabled", detail: "REALTIME_MAX_CALLS_PER_HOUR is 0" });
    expect([r.keysSent, r.io]).toEqual([[], 0]);
  });

  it("falls back to 40 only when unset or unparsable", () => {
    expect([undefined, "", "abc", "-1", "2.5"].map(maxCallsPerHour)).toEqual([40, 40, 40, 40, 40]);
    expect(["0", "20", "60"].map(maxCallsPerHour)).toEqual([0, 20, 60]);
  });
});
