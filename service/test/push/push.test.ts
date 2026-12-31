// whenboat-push inside workerd, on real D1 and R2 bindings: the scheduled
// check, queueing, sending and the device requests. APNs and FCM are fakes;
// the queue is a list drained by hand, so the order is the test's.
import { env as bindings } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import devicesSchema from "../../migrations/0001_push.sql?raw";
import totalsSchema from "../../migrations-sharing/0001_shared_totals.sql?raw";
import pushesSchema from "../../migrations/0002_pushes.sql?raw";
import flagsSchema from "../../migrations/0003_flag_changes.sql?raw";
import type { Env } from "../../src/push/index.ts";
import { handleAdmin } from "../../src/push/admin.ts";
import { handleSubscriptions } from "../../src/push/app.ts";
import { consume, runCheck, type Outgoing, type PushDeps, type PushEnv } from "../../src/push/run.ts";
import { PushStore } from "../../src/push/store.ts";
import type { AdvisoryDocument } from "../../src/lib/advisories.ts";
import { APP_INDEX_KEY, readAppPack } from "../../src/lib/content/app.ts";
import { sha256Hex } from "../../src/lib/hash.ts";
import { base64url } from "../../src/lib/jwt.ts";
import { keys } from "../../src/lib/publish/layout.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import { D1Totals } from "../../src/lib/store/totals.ts";
import { getJSON, putJSON } from "../../src/lib/store/types.ts";
import { addDays, parseInstant } from "../../src/lib/time.ts";
import type { RealtimeAlert } from "../../src/lib/types.ts";

const env = bindings as unknown as Env;
const MONDAY = "2027-01-11";
const at = (time: string, date = MONDAY) => parseInstant(`${date}T${time}:00-08:00`);
const token = (n: number) => n.toString(16).padStart(64, "0");

const pem = (der: ArrayBuffer) =>
  `-----BEGIN PRIVATE KEY-----\n${base64url(new Uint8Array(der)).replace(/-/g, "+").replace(/_/g, "/")}\n-----END PRIVATE KEY-----`;
async function privateKey(alg: "EC" | "RSA"): Promise<string> {
  const pair = (await crypto.subtle.generateKey(
    alg === "EC"
      ? { name: "ECDSA", namedCurve: "P-256" }
      : {
          name: "RSASSA-PKCS1-v1_5",
          modulusLength: 2048,
          publicExponent: new Uint8Array([1, 0, 1]),
          hash: "SHA-256",
        },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  return pem((await crypto.subtle.exportKey("pkcs8", pair.privateKey)) as ArrayBuffer);
}
const ecKey = await privateKey("EC");
const rsaKey = await privateKey("RSA");

const alert = (over: Partial<RealtimeAlert> = {}): RealtimeAlert => ({
  id: "SB_1",
  header: "The 8:10 is canceled",
  description: null,
  url: null,
  effect: "NO_SERVICE",
  activePeriods: [],
  routes: ["R1"],
  terminals: [],
  ...over,
});

interface World {
  deps: PushDeps;
  objects: MemoryStore;
  queue: Outgoing[];
  logs: string[];
  /** Requests to APNs, as device token and body. */
  apple: { token: string; bearer: string; body: string }[];
  topics: string[];
  clock: { now: number };
  /** What APNs answers for a token; 200 when it returns nothing. */
  answer: { apns: (token: string) => [number, string] | undefined };
  setAlerts(alerts: RealtimeAlert[]): Promise<void>;
  check(time: string): Promise<void>;
  drain(): Promise<void>;
}

async function world(over: PushEnv = {}): Promise<World> {
  const clock = { now: at("08:00") };
  const objects = new MemoryStore(() => clock.now);
  const queue: Outgoing[] = [];
  const logs: string[] = [];
  const apple: World["apple"] = [];
  const topics: string[] = [];
  const answer: World["answer"] = { apns: () => undefined };
  const fetcher = ((url: string, init: RequestInit) => {
    const u = new URL(url);
    const headers = new Headers(init.headers);
    if (u.hostname.endsWith(".push.apple.com")) {
      const t = u.pathname.split("/").at(-1)!;
      apple.push({ token: t, bearer: headers.get("authorization")!, body: init.body as string });
      const a = answer.apns(t);
      return Promise.resolve(a ? Response.json({ reason: a[1] }, { status: a[0] }) : new Response(null));
    }
    if (u.hostname === "oauth2.googleapis.com") return Promise.resolve(Response.json({ access_token: "g" }));
    if (u.hostname === "fcm.googleapis.com") {
      topics.push((JSON.parse(init.body as string) as { message: { topic: string } }).message.topic);
      return Promise.resolve(Response.json({}));
    }
    throw new Error(`unexpected request to ${u.hostname}`);
  }) as unknown as typeof fetch;

  const version = "v1";
  await putJSON(objects, keys.pointer("sfbay"), { current: { version, synthetic: false } });
  const stops = (...t: string[]) => t.map((terminal) => ({ terminal }));
  for (let i = -1; i < 9; i++)
    await putJSON(objects, keys.day("sfbay", version, addDays(MONDAY, i)), {
      trips: [
        { routeId: "R1", stops: stops("oakland", "sf-ferry-building") },
        { routeId: "R2", stops: stops("vallejo", "sf-ferry-building") },
      ],
    });
  const deps: PushDeps = {
    objects,
    store: new PushStore(env.DB),
    env: {
      ENVIRONMENT: "staging",
      REGIONS: "sfbay",
      PUSH_ENABLED: "true",
      APNS_TEAM_ID: "TEAM",
      APNS_KEY_SANDBOX: ecKey,
      APNS_KEY_ID_SANDBOX: "KEY",
      FCM_SERVICE_ACCOUNT: JSON.stringify({ project_id: "p", client_email: "e", private_key: rsaKey }),
      ...over,
    },
    enqueue: (m) => {
      queue.push(...structuredClone(m));
      return Promise.resolve();
    },
    now: () => clock.now,
    fetch: fetcher,
    log: (m) => logs.push(m),
  };
  const w: World = {
    deps,
    objects,
    queue,
    logs,
    apple,
    topics,
    clock,
    answer,
    setAlerts: async (alerts) => {
      await putJSON(objects, keys.realtime("sfbay"), { alerts });
    },
    check: async (time) => {
      clock.now = at(time);
      await runCheck(deps);
    },
    drain: async () => {
      for (let m = queue.shift(); m; m = queue.shift()) {
        clock.now += (m.delaySeconds ?? 0) * 1000;
        await consume(deps, m.body);
      }
    },
  };
  return w;
}

const request = (method: string, body: unknown, path = "/v1/subscriptions") =>
  new Request(`https://push.example${path}`, { method, body: typeof body === "string" ? body : JSON.stringify(body) });
const follow = (n: number, routes: string[], over: Record<string, unknown> = {}) =>
  request("PUT", { token: token(n), app: "whenboat", environment: "sandbox", region: "sfbay", routes, ...over });
const count = async (table: string) => env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first<number>("n");

beforeEach(async () => {
  for (const t of ["device_routes", "devices", "sent", "meta", "pushes", "flag_changes"])
    await env.DB.exec(`DROP TABLE IF EXISTS ${t}`);
  const sql = `${devicesSchema}\n${pushesSchema}\n${flagsSchema}`.replace(/--.*$/gm, "");
  for (const s of sql.split(";")) if (s.trim()) await env.DB.prepare(s).run();
});

/** A world past its first check, with nothing in the feed. */
async function running(over: PushEnv = {}): Promise<World> {
  const w = await world(over);
  await w.setAlerts([]);
  await w.check("08:00");
  return w;
}

describe("the check", () => {
  it("pushes a new alert once, to that route's riders and topic", async () => {
    const w = await running();
    await handleSubscriptions(follow(1, ["R1"]), w.deps);
    await handleSubscriptions(follow(2, ["R2"]), w.deps);
    await w.setAlerts([alert()]);
    await w.check("08:01");
    await w.drain();
    expect(w.apple.map((a) => a.token)).toEqual([token(1)]);
    expect(w.apple[0]!.body).toContain("The 8:10 is canceled");
    expect(w.topics).toEqual(["staging-route-sfbay-R1"]);
    await w.check("08:02");
    expect(w.queue).toEqual([]);
  });

  it("the first run pushes no backlog", async () => {
    const w = await world();
    await w.setAlerts([alert()]);
    await w.check("08:00");
    await w.check("08:01");
    expect(w.queue).toEqual([]);
    expect(await count("sent")).toBe(1);
  });

  it("while off it keeps up, so turning it on pushes no backlog", async () => {
    const w = await running({ PUSH_ENABLED: "false" });
    await w.setAlerts([alert()]);
    await w.check("08:01");
    w.deps.env.PUSH_ENABLED = "true";
    await w.check("08:02");
    expect(w.queue).toEqual([]);
  });

  it("an overnight alert waits for service hours, and one that ended is dropped", async () => {
    const w = await running();
    await w.setAlerts([
      alert(),
      alert({ id: "SB_2", activePeriods: [{ start: null, end: `${MONDAY}T04:00:00-08:00` }] }),
    ]);
    await w.check("03:00");
    expect(w.queue).toEqual([]);
    await w.check("05:00");
    expect(w.queue.map((m) => m.body.kind)).toEqual(["fanout", "android"]);
  });

  it("an alert that drops out of the feed and returns is not news", async () => {
    const w = await running();
    await w.setAlerts([alert()]);
    await w.check("08:01");
    w.queue.length = 0;
    await w.setAlerts([]);
    await w.check("08:02");
    await w.setAlerts([alert()]);
    await w.check("08:03");
    expect(w.queue).toEqual([]);
  });

  it("two overlapping runs queue a push once", async () => {
    const w = await running();
    await w.setAlerts([alert()]);
    w.clock.now = at("08:01");
    await Promise.all([runCheck(w.deps), runCheck(w.deps)]);
    expect(w.queue.filter((m) => m.body.kind === "fanout")).toHaveLength(1);
  });

  it("a failing queue is tried three times, then left", async () => {
    const w = await running();
    await w.setAlerts([alert()]);
    let tries = 0;
    w.deps.enqueue = () => {
      tries++;
      return Promise.reject(new Error("queue down"));
    };
    for (const t of ["08:01", "08:02", "08:03", "08:04", "08:05"]) await w.check(t);
    expect(tries).toBe(3);
  });

  it("turned off with a push still owed, it never sends that push", async () => {
    const w = await running();
    await w.setAlerts([alert()]);
    const enqueue = w.deps.enqueue;
    w.deps.enqueue = () => Promise.reject(new Error("queue down"));
    await w.check("08:01");
    w.deps.enqueue = enqueue;
    w.deps.env.PUSH_ENABLED = "false";
    await w.check("08:02");
    w.deps.env.PUSH_ENABLED = "true";
    await w.check("08:03");
    expect(w.queue).toEqual([]);
  });

  it("a check with sending off keeps a push planned after it started", async () => {
    const w = await running();
    await w.setAlerts([alert()]);
    const enqueue = w.deps.enqueue;
    w.deps.enqueue = () => Promise.reject(new Error("queue down"));
    await w.check("08:01");
    w.deps.enqueue = enqueue;
    const [owed] = await w.deps.store.pending();
    const { at } = JSON.parse(owed!.raw) as { at: number };
    await w.deps.store.dropPending(at);
    expect(await w.deps.store.pending()).toHaveLength(1);
    await w.deps.store.dropPending(at + 1);
    expect(await w.deps.store.pending()).toEqual([]);
  });

  it("an unusable advisories document doesn't stop operator alerts", async () => {
    const w = await running();
    await putJSON(w.objects, keys.advisories("sfbay"), { schema: 9 });
    await w.setAlerts([alert()]);
    await w.check("08:01");
    expect(w.queue).toHaveLength(2);
    expect(w.logs.join()).toContain("advisories unusable");
  });

  it("production never pushes from a synthetic timetable", async () => {
    const w = await world({ ENVIRONMENT: "production" });
    await putJSON(w.objects, keys.pointer("sfbay"), { current: { version: "v1", synthetic: true } });
    await w.setAlerts([alert()]);
    await w.check("08:00");
    expect(await count("sent")).toBe(0);
  });

  it("forgets a device after 60 days without a registration", async () => {
    const w = await running();
    await handleSubscriptions(follow(1, ["R1"]), w.deps);
    w.clock.now = at("08:00", addDays(MONDAY, 60));
    await runCheck(w.deps);
    expect(await count("devices")).toBe(1);
    w.clock.now = at("08:00", addDays(MONDAY, 61));
    await runCheck(w.deps);
    expect([await count("devices"), await count("device_routes")]).toEqual([0, 0]);
  });
});

describe("sending", () => {
  async function pushedTo(devices: number, setup?: (w: World) => void): Promise<World> {
    const w = await running();
    for (let i = 1; i <= devices; i++)
      await w.deps.store.subscribe(
        { token: token(i), app: "whenboat", environment: "sandbox" },
        "sfbay",
        ["R1", "R2"],
        MONDAY,
      );
    setup?.(w);
    await w.setAlerts([alert({ routes: ["R1", "R2"] })]);
    await w.check("08:01");
    await w.drain();
    return w;
  }

  it("reaches every device once, whatever routes it shares, on one provider token", async () => {
    const w = await pushedTo(1050);
    expect(w.apple).toHaveLength(1050);
    expect(new Set(w.apple.map((a) => a.token)).size).toBe(1050);
    expect(new Set(w.apple.map((a) => a.bearer)).size).toBe(1);
  });

  it("forgets a dead token and retries only what was busy", async () => {
    let busy = 0;
    const w = await pushedTo(3, (x) => {
      x.answer.apns = (t) =>
        t === token(1) ? [410, "Unregistered"] : t === token(2) && busy++ === 0 ? [429, "TooManyRequests"] : undefined;
    });
    expect(w.apple.map((a) => a.token)).toEqual([token(1), token(2), token(3), token(2)]);
    expect(await count("devices")).toBe(2);
    expect(w.logs.join()).not.toContain(token(1));
  });

  it("stops on a refused provider token, and gives up in the end", async () => {
    const w = await pushedTo(100, (x) => {
      x.answer.apns = () => [403, "InvalidProviderToken"];
    });
    // Six requests may be in flight per try, five tries.
    expect(w.apple.length).toBeLessThanOrEqual(30);
    expect(w.logs.at(-1)).toContain("gave up");
    expect(await count("devices")).toBe(100);
  });

  it("a wider alert reaches only the added route's riders", async () => {
    const w = await running();
    await handleSubscriptions(follow(1, ["R1", "R2"]), w.deps);
    await handleSubscriptions(follow(2, ["R2"]), w.deps);
    await w.setAlerts([alert()]);
    await w.check("08:01");
    await w.drain();
    await w.setAlerts([alert({ routes: ["R1", "R2"] })]);
    await w.check("08:02");
    await w.drain();
    expect(w.apple.map((a) => a.token)).toEqual([token(1), token(2)]);
  });

  it("drops a message once its alert has expired", async () => {
    const w = await running();
    await handleSubscriptions(follow(1, ["R1"]), w.deps);
    await w.setAlerts([alert()]);
    await w.check("08:01");
    w.clock.now = at("12:01");
    await w.drain();
    expect([w.apple.length, w.topics.length]).toEqual([0, 0]);
  });

  it("without keys it sends nothing and says so", async () => {
    const w = await running({ APNS_KEY_SANDBOX: "", FCM_SERVICE_ACCOUNT: "" });
    await w.deps.store.subscribe({ token: token(1), app: "whenboat", environment: "sandbox" }, "sfbay", ["R1"], MONDAY);
    await w.setAlerts([alert()]);
    await w.check("08:01");
    await w.drain();
    expect([w.apple.length, w.topics.length]).toEqual([0, 0]);
    expect(w.logs.join()).toMatch(/no key.*|no service account/);
  });
});

describe("the device requests", () => {
  it("keeps the published routes, replaces the last choice, and forgets on request", async () => {
    const w = await running();
    const r = await handleSubscriptions(follow(1, ["R2", "R1", "gone"]), w.deps);
    expect([r.status, await r.json()]).toEqual([200, { region: "sfbay", routes: ["R1", "R2"] }]);
    await handleSubscriptions(follow(1, ["R2"]), w.deps);
    expect(await count("device_routes")).toBe(1);
    for (let i = 0; i < 2; i++)
      expect((await handleSubscriptions(request("DELETE", { token: token(1) }), w.deps)).status).toBe(204);
    expect([await count("devices"), await count("device_routes")]).toEqual([0, 0]);
  });

  it("stores a token, an app, an environment, a date and the routes, and nothing else", async () => {
    const w = await running();
    await handleSubscriptions(follow(1, ["R1"]), w.deps);
    expect(
      await env.DB.prepare("SELECT * FROM devices")
        .all()
        .then((r) => r.results),
    ).toEqual([{ token: token(1), app: "whenboat", environment: "sandbox", refreshed_on: MONDAY }]);
    expect(
      await env.DB.prepare("SELECT * FROM device_routes")
        .all()
        .then((r) => r.results),
    ).toEqual([{ region: "sfbay", route: "R1", token: token(1) }]);
  });

  const refused: [string, () => Request, number][] = [
    ["a token that isn't hex", () => follow(1, ["R1"], { token: "z".repeat(64) }), 400],
    ["an unknown app", () => follow(1, ["R1"], { app: "toString" }), 400],
    ["an extra field", () => follow(1, ["R1"], { email: "x" }), 400],
    ["no routes", () => follow(1, []), 400],
    ["only unknown routes", () => follow(1, ["gone"]), 400],
    ["an unknown region", () => follow(1, ["R1"], { region: "nope" }), 404],
    ["an environment without a key", () => follow(1, ["R1"], { environment: "production" }), 503],
    ["a body that isn't JSON", () => request("PUT", "{"), 400],
    ["a large body", () => request("PUT", "x".repeat(9000)), 413],
    ["another method", () => request("POST", {}), 405],
    ["another path", () => request("PUT", {}, "/v1/other"), 404],
  ];
  for (const [name, make, status] of refused)
    it(`refuses ${name}`, async () => {
      const w = await running();
      expect((await handleSubscriptions(make(), w.deps)).status).toBe(status);
      expect(await count("devices")).toBe(0);
    });

  it("answers 503 and logs why when the body breaks off", async () => {
    const w = await running();
    const body = new ReadableStream({
      pull(c) {
        c.error(new Error("connection lost"));
      },
    });
    const r = await handleSubscriptions(
      new Request("https://push.example/v1/subscriptions", { method: "PUT", body }),
      w.deps,
    );
    expect(r.status).toBe(503);
    expect(w.logs).toContain("push request failed: connection lost");
  });

  it("while off, only leaving works", async () => {
    const w = await running();
    await handleSubscriptions(follow(1, ["R1"]), w.deps);
    w.deps.env.PUSH_ENABLED = "false";
    expect((await handleSubscriptions(follow(2, ["R1"]), w.deps)).status).toBe(503);
    expect((await handleSubscriptions(request("DELETE", { token: token(1) }), w.deps)).status).toBe(204);
    expect(await count("devices")).toBe(0);
  });

  it("answers 429 to a client over its allowance", async () => {
    const w = await running();
    const r = await handleSubscriptions(follow(1, ["R1"]), w.deps, () => Promise.resolve(false));
    expect([r.status, r.headers.get("Retry-After")]).toEqual([429, "60"]);
  });
});

describe("the admin API", () => {
  const ADMIN = "an-admin-token";
  const PATH = "/admin/v1/regions/sfbay";
  const ONE = `${PATH}/advisories/wb-out`;
  const post = { header: "Test: the boat is out.", effect: "NO_SERVICE", routes: ["R1"], end: "+2h" };

  const admin = async (over: PushEnv = {}) => running({ ADMIN_TOKEN_SHA256: await sha256Hex(ADMIN), ...over });
  const call = (w: World, method: string, path: string, body?: unknown, authorization = `Bearer ${ADMIN}`) =>
    handleAdmin(
      new Request(`https://push.example${path}`, {
        method,
        headers: authorization ? { Authorization: authorization } : {},
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
      w.deps,
    );
  const stored = async (w: World) =>
    (await getJSON<AdvisoryDocument>(w.objects, keys.advisories("sfbay")))?.value.advisories ?? [];

  it("without a token's digest there is no admin API", async () => {
    for (const digest of [undefined, "", ADMIN]) {
      const w = await running(digest === undefined ? {} : { ADMIN_TOKEN_SHA256: digest });
      expect((await call(w, "GET", `${PATH}/advisories`)).status).toBe(404);
    }
  });

  it("refuses a missing or wrong token the same way, before anything else is looked at", async () => {
    const w = await admin();
    const digest = await sha256Hex(ADMIN);
    const answers = await Promise.all([
      call(w, "PUT", ONE, post, ""),
      call(w, "PUT", ONE, post, "Bearer wrong"),
      call(w, "PUT", ONE, post, `Bearer ${digest}`),
      call(w, "PUT", ONE, post, `Basic ${ADMIN}`),
      call(w, "PUT", `${ONE}?token=${ADMIN}`, post, ""),
      call(w, "GET", "/admin/v1/nowhere", undefined, ""),
    ]);
    expect(answers.map((r) => r.status)).toEqual([401, 401, 401, 401, 401, 401]);
    expect(new Set(await Promise.all(answers.map((r) => r.text()))).size).toBe(1);
    expect(answers[0].headers.has("Access-Control-Allow-Origin")).toBe(false);
    expect(await stored(w)).toEqual([]);
  });

  it("counts a wrong token against the caller's allowance", async () => {
    const w = await admin();
    const r = await handleAdmin(new Request(`https://push.example${ONE}`), w.deps, () => Promise.resolve(false));
    expect(r.status).toBe(429);
  });

  it("a preview says who would hear about it, and changes nothing", async () => {
    const w = await admin();
    await handleSubscriptions(follow(1, ["R1", "R2"]), w.deps);
    await handleSubscriptions(follow(2, ["R2"]), w.deps);
    const r = await call(w, "PUT", `${ONE}?preview=true`, post);
    expect([r.status, await r.json()]).toEqual([
      200,
      {
        preview: true,
        changed: true,
        status: "active",
        sendingOn: true,
        advisory: {
          id: "wb-out",
          routes: ["R1"],
          terminals: [],
          effect: "NO_SERVICE",
          header: "Test: the boat is out.",
          description: null,
          url: null,
          activePeriods: [{ start: `${MONDAY}T08:00:00-08:00`, end: `${MONDAY}T10:00:00-08:00` }],
          createdAt: `${MONDAY}T08:00:00-08:00`,
          updatedAt: `${MONDAY}T08:00:00-08:00`,
        },
        push: { routes: ["R1"], sound: true, appleDevices: 1, waitsForService: false },
      },
    ]);
    expect(await stored(w)).toEqual([]);
    await w.check("08:01");
    expect(w.queue).toEqual([]);
  });

  it("a post is pushed once and counted, and asking again pushes nothing more", async () => {
    const w = await admin();
    for (const n of [1, 2, 3]) await handleSubscriptions(follow(n, ["R1"]), w.deps);
    w.answer.apns = (t) =>
      t === token(2) ? [410, "Unregistered"] : t === token(3) ? [400, "PayloadEmpty"] : undefined;
    expect(await (await call(w, "PUT", ONE, post)).json()).toMatchObject({ preview: false, changed: true });
    await w.check("08:01");
    await w.drain();
    expect(w.topics).toEqual(["staging-route-sfbay-R1"]);
    const again = await call(w, "PUT", ONE, { ...post, end: `${MONDAY}T10:00` });
    expect(await again.json()).toMatchObject({ changed: false, push: null });
    await w.check("08:02");
    expect(w.queue).toEqual([]);
    expect(await (await call(w, "GET", `${PATH}/pushes`)).json()).toEqual({
      region: "sfbay",
      sendingOn: true,
      pushes: [
        {
          source: "whenboat",
          id: "wb-out",
          at: `${MONDAY}T08:01:00-08:00`,
          header: post.header,
          routes: ["R1"],
          sound: true,
          apple: { accepted: 1, gone: 1, failed: 1 },
          androidTopics: { accepted: 1, failed: 0 },
        },
      ],
    });
  });

  it("counts what was given up", async () => {
    const w = await admin();
    await handleSubscriptions(follow(1, ["R1"]), w.deps);
    w.answer.apns = () => [503, "ServiceUnavailable"];
    await call(w, "PUT", ONE, post);
    await w.check("08:01");
    await w.drain();
    expect(await w.deps.store.pushes("sfbay", 1)).toMatchObject([{ appleAccepted: 0, appleFailed: 1 }]);
  });

  it("a fault in the counts never repeats a push", async () => {
    const w = await admin();
    await handleSubscriptions(follow(1, ["R1"]), w.deps);
    await call(w, "PUT", ONE, post);
    await w.check("08:01");
    await env.DB.exec("DROP TABLE pushes");
    await w.drain();
    expect(w.apple).toHaveLength(1);
    expect(w.logs.join()).toContain("push counts");
  });

  it("an edit keeps the start, says it will be pushed again, and a deleted one is gone", async () => {
    const w = await admin();
    await call(w, "PUT", ONE, post);
    await w.check("08:01");
    w.queue.length = 0;
    w.clock.now = at("09:00");
    const edited = await call(w, "PUT", ONE, { ...post, header: "Test: back at noon.", end: null });
    expect(await edited.json()).toMatchObject({
      changed: true,
      push: { routes: ["R1"], sound: false },
      advisory: { activePeriods: [{ start: `${MONDAY}T08:00:00-08:00`, end: null }] },
    });
    expect(await (await call(w, "GET", `${PATH}/advisories`)).json()).toMatchObject({
      advisories: [{ id: "wb-out", status: "active" }],
      invalid: 0,
    });
    expect((await call(w, "DELETE", ONE)).status).toBe(204);
    expect((await call(w, "DELETE", ONE)).status).toBe(404);
    await w.check("09:01");
    expect(w.queue).toEqual([]);
  });

  it("one that starts overnight waits for the morning", async () => {
    const w = await admin();
    const r = await call(w, "PUT", ONE, { ...post, start: "2027-01-12T02:00", end: "2027-01-12T20:00" });
    expect(await r.json()).toMatchObject({ status: "upcoming", push: { waitsForService: true } });
  });

  it("two writers at once keep both advisories", async () => {
    const w = await admin();
    const both = await Promise.all(["wb-a", "wb-b"].map((id) => call(w, "PUT", `${PATH}/advisories/${id}`, post)));
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect((await stored(w)).map((a) => a.id).sort()).toEqual(["wb-a", "wb-b"]);
  });

  it("an unusable stored document is refused, never replaced", async () => {
    const w = await admin();
    await putJSON(w.objects, keys.advisories("sfbay"), { schema: 9 });
    expect((await call(w, "PUT", ONE, post)).status).toBe(503);
    expect((await getJSON(w.objects, keys.advisories("sfbay")))?.value).toEqual({ schema: 9 });
  });

  it("answers how each router is used, and only that", async () => {
    const w = await admin();
    expect((await call(w, "GET", "/admin/v1/router")).status).toBe(404);
    const asked: AnalyticsSQLQuery[] = [];
    const query = (q: AnalyticsSQLQuery) => {
      asked.push(q);
      const data = [{ day: MONDAY, event: "cached", detail: "", total: "3", amount: 0, most: 0 }];
      return Promise.resolve({ data, rows: 1, statistics: {} });
    };
    w.deps.router = {
      sql: { query: query as unknown as AnalyticsSQLBinding["query"] },
      datasets: { staging: "whenboat_router_test" },
    };
    const r = await call(w, "GET", "/admin/v1/router?days=2");
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({
      timeZone: "America/Los_Angeles",
      dates: ["2027-01-10", MONDAY],
      routers: [{ environment: "staging", questions: { cached: [0, 3], answered: [0, 0] } }],
    });
    expect(asked[0]!.query).toContain("events.analyticsEngine.whenboat_router_test");
    for (const bad of ["days=0", "days=91", "days=2&days=3", "terminal=oakland"])
      expect((await call(w, "GET", `/admin/v1/router?${bad}`)).status, bad).toBe(400);
    expect((await call(w, "POST", "/admin/v1/router", {})).status).toBe(405);
    expect((await call(w, "GET", "/admin/v1/router", undefined, "")).status).toBe(401);
    expect(asked).toHaveLength(1);
  });

  describe("usage", () => {
    const DATES = ["2027-01-09", "2027-01-10", "2027-01-11"];
    const counting = async (rows: Record<string, unknown>[] = []) => {
      const w = await admin();
      const asked: AnalyticsSQLQuery[] = [];
      const query = (q: AnalyticsSQLQuery) => {
        asked.push(q);
        return Promise.resolve({ data: rows, rows: rows.length, statistics: {} });
      };
      w.deps.usage = {
        daily: { sql: { query: query as unknown as AnalyticsSQLBinding["query"] }, dataset: "whenboat_usage_test" },
        totals: null,
      };
      return { w, asked };
    };

    it("answers one count a day for every feature, used or not", async () => {
      const { w, asked } = await counting([
        { day: "2027-01-11", name: "widget", total: "4" },
        { day: "2027-01-09", name: "widget", total: 1 },
        { day: "2027-01-08", name: "widget", total: 9 },
      ]);
      const r = await call(w, "GET", "/admin/v1/usage?days=3");
      expect(r.status).toBe(200);
      const body = await r.json<{ series: { name: string }[] }>();
      expect(body).toMatchObject({ timeZone: "America/Los_Angeles", by: "feature", feature: null, dates: DATES });
      expect(body.series).toHaveLength(10);
      expect(body.series).toContainEqual({ name: "widget", total: 5, counts: [1, 0, 4] });
      expect(body.series).toContainEqual({ name: "timetable", total: 0, counts: [0, 0, 0] });
      expect(asked[0]!.query).toContain("events.analyticsEngine.whenboat_usage_test");
    });

    it("groups by version, for one feature passed as a parameter", async () => {
      const { w, asked } = await counting([{ day: "2027-01-11", name: "1.3.0", total: 2 }]);
      const r = await call(w, "GET", "/admin/v1/usage?days=3&by=version&feature=live-boats");
      expect(await r.json()).toEqual({
        timeZone: "America/Los_Angeles",
        by: "version",
        feature: "live-boats",
        dates: DATES,
        series: [{ name: "1.3.0", total: 2, counts: [0, 0, 2] }],
      });
      expect(asked[0]!.query).not.toContain("live-boats");
      expect(asked[0]!.params).toMatchObject({ feature: "live-boats" });
    });

    it("lists the monthly totals, newest first", async () => {
      const w = await admin();
      await env.SHARING!.exec(totalsSchema.replace(/--.*$/gm, "").replace(/\s+/g, " ").trim());
      const totals = new D1Totals(env.SHARING!);
      const widget = {
        kind: "feature",
        subject: "widget",
        distance: "",
        platform: "ios",
        appVersion: "1.3.0",
      } as const;
      for (const month of ["2026-12", "2027-01", "2027-01"]) await totals.add(month, widget);
      w.deps.usage = { daily: null, totals };
      expect(await (await call(w, "GET", "/admin/v1/usage/months")).json()).toEqual({
        months: [
          { month: "2027-01", ...widget, total: 2 },
          { month: "2026-12", ...widget, total: 1 },
        ],
      });
    });

    it("refuses what it can't answer, and asks nothing", async () => {
      const { w, asked } = await counting();
      for (const [path, status] of [
        ["usage?days=0", 400],
        ["usage?days=91", 400],
        ["usage?days=1e1", 400],
        ["usage?by=rider", 400],
        ["usage?feature=nope", 400],
        ["usage?days=2&days=3", 400],
        ["usage?hours=2", 400],
        ["usage/months", 404],
        ["usage/months?days=2", 400],
        ["usage/years", 404],
      ] as const)
        expect((await call(w, "GET", `/admin/v1/${path}`)).status, path).toBe(status);
      expect((await call(w, "POST", "/admin/v1/usage", {})).status).toBe(405);
      expect((await call(w, "GET", "/admin/v1/usage", undefined, "")).status).toBe(401);
      expect((await call(await admin(), "GET", "/admin/v1/usage")).status).toBe(404);
      expect(asked).toEqual([]);
    });

    it("answers 503 when Analytics Engine fails", async () => {
      const { w } = await counting();
      w.deps.usage!.daily!.sql.query = () => Promise.reject(new Error("no such dataset"));
      expect((await call(w, "GET", "/admin/v1/usage")).status).toBe(503);
      expect(w.logs.join()).toContain("no such dataset");
    });
  });

  const FLAG = "/admin/v1/flags/parking";
  const index = async (w: World) => (await getJSON<Record<string, unknown>>(w.objects, APP_INDEX_KEY))?.value;
  interface FlagsAnswer {
    revision: number | null;
    flags: { name: string; value: unknown; setBy: string }[];
    changes: unknown[];
  }
  const listed = async (w: World) => (await call(w, "GET", "/admin/v1/flags")).json<FlagsAnswer>();
  const parking = async (w: World) => {
    const f = (await listed(w)).flags.find((x) => x.name === "parking");
    return [f?.value, f?.setBy];
  };

  it("lists every flag with the apps' own values before anything is published", async () => {
    const w = await admin();
    const { revision, flags, changes } = await listed(w);
    expect([revision, changes]).toEqual([null, []]);
    expect(flags.map((f) => [f.name, f.value, f.setBy])).toEqual([
      ["bay3d", true, "app"],
      ["likelyBoat", true, "app"],
      ["parking", true, "app"],
      ["tripCheck", true, "app"],
      ["rating", true, "app"],
      ["ratingDays", 5, "app"],
      ["ratingAlerts", 3, "app"],
    ]);
  });

  it("a switch is published for the apps, noted with the key's name, and taken off again", async () => {
    const w = await admin();
    expect(await (await call(w, "PUT", `${FLAG}?preview=true`, { value: false })).json()).toMatchObject({
      preview: true,
      changed: true,
      flag: { value: false, setBy: "admin" },
    });
    expect(await index(w)).toBeUndefined();

    expect(await (await call(w, "PUT", FLAG, { value: false })).json()).toMatchObject({
      preview: false,
      changed: true,
    });
    expect(await index(w)).toMatchObject({ revision: 1_000_001, settings: { parking: false } });
    expect(readAppPack(await index(w))).toMatchObject({ revision: 1_000_001 });
    expect(await (await call(w, "PUT", FLAG, { value: false })).json()).toMatchObject({ changed: false });

    expect((await call(w, "PUT", FLAG, { value: null })).status).toBe(200);
    expect(await index(w)).toMatchObject({ revision: 1_000_002, settings: {} });
    expect(await parking(w)).toEqual([true, "app"]);
    const change = { at: `${MONDAY}T16:00:00.000Z`, name: "parking", by: "operator" };
    expect((await listed(w)).changes).toEqual([
      { ...change, from: false, to: null },
      { ...change, from: null, to: false },
    ]);
  });

  it("a switch goes over the published pack's own value", async () => {
    const w = await admin();
    const pack = { format: 1, revision: 3, files: {}, text: {}, settings: { parking: false, ratingDays: 9 } };
    await putJSON(w.objects, APP_INDEX_KEY, pack);
    expect(await parking(w)).toEqual([false, "pack"]);
    await call(w, "PUT", FLAG, { value: true });
    expect(await parking(w)).toEqual([true, "admin"]);
    expect(await index(w)).toMatchObject({ settings: { parking: true, ratingDays: 9 } });
    await call(w, "PUT", FLAG, { value: null });
    expect(await parking(w)).toEqual([false, "pack"]);
  });

  it("two switches at once are both kept", async () => {
    const w = await admin();
    const both = await Promise.all(
      ["parking", "rating"].map((n) => call(w, "PUT", `/admin/v1/flags/${n}`, { value: false })),
    );
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect(await index(w)).toMatchObject({ settings: { parking: false, rating: false } });
  });

  it("a fault in the log of changes doesn't fail the switch", async () => {
    const w = await admin();
    await env.DB.exec("DROP TABLE flag_changes");
    expect((await call(w, "PUT", FLAG, { value: false })).status).toBe(200);
    expect(await index(w)).toMatchObject({ settings: { parking: false } });
    expect(w.logs.join()).toContain("flag change not recorded");
  });

  it("an unusable published pack is refused, never replaced", async () => {
    const w = await admin();
    await putJSON(w.objects, APP_INDEX_KEY, { format: 9 });
    expect((await call(w, "PUT", FLAG, { value: false })).status).toBe(503);
    expect(await index(w)).toEqual({ format: 9 });
  });

  it("each client's key works alone and gives its name", async () => {
    const w = await admin({
      ADMIN_TOKEN_SHA256: undefined,
      ADMIN_TOKEN_SHA256_DASHBOARD: await sha256Hex("dashboard-key"),
      ADMIN_TOKEN_SHA256_OLD: "",
    });
    expect((await call(w, "PUT", FLAG, { value: false })).status).toBe(401);
    expect((await call(w, "PUT", FLAG, { value: false }, "Bearer dashboard-key")).status).toBe(200);
    expect(await w.deps.store.flagChanges(5)).toMatchObject([{ by: "dashboard" }]);
  });

  it("says how a region is doing", async () => {
    const w = await admin();
    await handleSubscriptions(follow(1, ["R1", "R2"]), w.deps);
    await putJSON(w.objects, keys.pointer("sfbay"), {
      current: {
        version: "v1",
        publishedAt: `${MONDAY}T10:00:00Z`,
        coverage: { start: MONDAY, end: "2027-03-14" },
        operators: [{ id: "nobody", coverage: { start: MONDAY, end: "2027-03-14" } }],
      },
    });
    await putJSON(w.objects, keys.ingestStatus("sfbay"), {
      schema: 1,
      consecutiveFailures: 2,
      firstFailureAt: `${MONDAY}T09:00:00Z`,
      lastFailureAt: `${MONDAY}T10:00:00Z`,
      lastError: "no feed",
    });
    await w.objects.delete([keys.realtime("sfbay")]);
    await call(w, "PUT", FLAG, { value: false });
    expect(await (await call(w, "GET", `${PATH}/status`)).json()).toEqual({
      region: "sfbay",
      environment: "staging",
      timeZone: "America/Los_Angeles",
      timetable: {
        version: "v1",
        publishedAt: `${MONDAY}T02:00:00-08:00`,
        coverageEnd: "2027-03-14",
        operators: [{ id: "nobody", name: "nobody", coverageEnd: "2027-03-14" }],
      },
      ingest: { consecutiveFailures: 2, lastFailureAt: `${MONDAY}T02:00:00-08:00`, lastError: "no feed" },
      liveTimes: null,
      routeAlerts: { sendingOn: true, appleDevices: { whenboat: 1, woodstock: 0 } },
      packs: [
        { name: "bay", revision: null },
        { name: "region", revision: null },
        { name: "app", revision: 1_000_001 },
      ],
    });
  });

  it("the status of a region with nothing published or live", async () => {
    const w = await admin();
    await w.objects.delete([keys.pointer("sfbay"), keys.realtime("sfbay")]);
    expect(await (await call(w, "GET", `${PATH}/status`)).json()).toMatchObject({
      timetable: null,
      ingest: { consecutiveFailures: 0, lastFailureAt: null, lastError: null },
      liveTimes: null,
    });
  });

  const refused: [string, string, string, unknown, number][] = [
    ["an unknown flag", "PUT", "/admin/v1/flags/nope", { value: false }, 404],
    ["a number for a switch", "PUT", FLAG, { value: 1 }, 400],
    ["a number past its limit", "PUT", "/admin/v1/flags/ratingDays", { value: 61 }, 400],
    ["a flag without a value", "PUT", FLAG, {}, 400],
    ["a flag with another field", "PUT", FLAG, { value: false, for: "ios" }, 400],
    ["a mistyped preview of a flag", "PUT", `${FLAG}?preview=1`, { value: false }, 400],
    ["a deleted flag", "DELETE", FLAG, undefined, 405],
    ["no scope", "PUT", ONE, { ...post, routes: [] }, 400],
    ["a scope and every route at once", "PUT", ONE, { ...post, regionWide: true }, 400],
    ["a route that isn't published", "PUT", ONE, { ...post, routes: ["gone"] }, 400],
    ["a terminal that isn't published", "PUT", ONE, { ...post, terminals: ["gone"] }, 400],
    ["no end", "PUT", ONE, { ...post, end: undefined }, 400],
    ["an end in the past", "PUT", ONE, { ...post, end: `${MONDAY}T07:00` }, 400],
    ["a time it can't read", "PUT", ONE, { ...post, start: "soon" }, 400],
    ["an unknown field", "PUT", ONE, { ...post, silent: true }, 400],
    ["an unknown effect", "PUT", ONE, { ...post, effect: "BROKEN" }, 400],
    ["an empty header", "PUT", ONE, { ...post, header: "" }, 400],
    ["an id without wb-", "PUT", `${PATH}/advisories/out`, post, 400],
    ["a mistyped preview", "PUT", `${ONE}?preview=1`, post, 400],
    ["another option", "PUT", `${ONE}?dryRun=true`, post, 400],
    ["another method", "POST", `${PATH}/advisories`, post, 405],
    ["another region", "GET", "/admin/v1/regions/nope/pushes", undefined, 404],
    ["another path", "GET", "/admin/v1/devices", undefined, 404],
  ];
  for (const [name, method, path, body, status] of refused)
    it(`refuses ${name}`, async () => {
      const w = await admin();
      expect((await call(w, method, path, body)).status).toBe(status);
      expect(await stored(w)).toEqual([]);
    });

  it("gives the stores' numbers to a key, and to nobody without one", async () => {
    const w = await admin();
    expect((await call(w, "GET", "/admin/v1/stores", undefined, "")).status).toBe(401);
    expect((await call(w, "PUT", "/admin/v1/stores", {})).status).toBe(405);
    expect((await call(w, "GET", "/admin/v1/stores?app=x")).status).toBe(400);
    const res = await call(w, "GET", "/admin/v1/stores?days=7");
    expect(await res.json()).toMatchObject({ stores: [{ store: "apple" }, { store: "google" }], releases: [] });
  });

  it("has the stores read when asked, only with a key and where they have theirs", async () => {
    const w = await admin();
    let reads = 0;
    let outcome: "disabled" | "failed" = "failed";
    const ask = (key?: string, path = "/admin/v1/stores?days=7") => call(w, "POST", path, undefined, key);
    expect((await ask()).status).toBe(503);
    w.deps.stores = { read: () => Promise.resolve((reads++, outcome)) };
    expect((await ask("")).status).toBe(401);
    expect((await ask(undefined, "/admin/v1/stores?days=0")).status).toBe(400);
    expect(reads).toBe(0);
    const res = await ask();
    expect([res.status, reads]).toEqual([200, 1]);
    expect(await res.json()).toMatchObject({ stores: [{ store: "apple" }, { store: "google" }] });
    outcome = "disabled";
    expect((await ask()).status).toBe(503);
  });
});
