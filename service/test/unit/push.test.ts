// Route alert pushes without a Worker: fixtures/push (which alerts, routes,
// sound and expiry), and what is sent to APNs and FCM. The scheduled check,
// the queue and the requests run in workerd (test/push/).
import { createVerify, generateKeyPairSync, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { apnsPayload, clip, tagFor, topicFor, type PushJob } from "../../src/lib/push/message.ts";
import { planPushes, type PlanInput, type SentAlert } from "../../src/lib/push/plan.ts";
import { apnsToken, fcmToken, sendApns, sendFcm } from "../../src/lib/push/providers.ts";
import type { FeedAlert } from "../../src/lib/types.ts";
import { loadJSON } from "./feeds.ts";
import { at } from "./helpers.ts";

interface Fixture {
  index: Record<string, string[]>;
  plans: {
    id: string;
    now: string;
    recordOnly: boolean;
    sent: SentAlert[];
    alerts: FeedAlert[];
    expect: { pushes: { expiresAt: string }[]; remember: SentAlert[]; held: number };
  }[];
  topics: { environment: string; region: string; route: string; topic: string }[];
}
const fx = loadJSON("push/cases.json") as Fixture;

const NOW = at("2027-01-11T08:00:00-08:00");
const job: PushJob = {
  at: NOW,
  region: "sfbay",
  source: "operator",
  id: "SB_1",
  header: "The 8:10 is canceled",
  routes: ["11110"],
  except: [],
  sound: true,
  expiresAt: NOW + 3_600_000,
  operator: "San Francisco Bay Ferry",
  tag: "t".repeat(32),
};
const TOKEN = "ab".repeat(32);

/** Records one request and answers it. */
function fake(answer: () => Response) {
  const calls: { url: string; headers: Headers; body: string }[] = [];
  const f = ((url: string, init: RequestInit) => {
    calls.push({ url, headers: new Headers(init.headers), body: init.body as string });
    return Promise.resolve(answer());
  }) as unknown as typeof fetch;
  return { fetch: f, calls };
}
const part = (jwt: string, i: number) =>
  JSON.parse(Buffer.from(jwt.split(".")[i]!, "base64url").toString()) as Record<string, unknown>;

describe("fixtures/push", () => {
  for (const c of fx.plans)
    it(c.id, () => {
      const input: PlanInput = { ...c, now: at(c.now), index: fx.index };
      const plan = planPushes(input);
      expect(plan).toEqual({
        ...c.expect,
        pushes: c.expect.pushes.map((p) => ({ ...p, expiresAt: at(p.expiresAt) })),
      });
    });
  it("topics", () => {
    for (const t of fx.topics) expect(topicFor(t.environment, t.region, t.route)).toBe(t.topic);
  });
});

describe("the notification", () => {
  it("carries the headline word for word, and a title the app translates", () => {
    const p = apnsPayload(job) as { aps: Record<string, unknown> };
    expect(p.aps.alert).toEqual({
      "title-loc-key": "route_alert.operator_title",
      "title-loc-args": ["San Francisco Bay Ferry"],
      body: "The 8:10 is canceled",
    });
    expect(p.aps).toMatchObject({ sound: "default", "interruption-level": "active" });
  });
  it("without a sound is passive", () => {
    const p = apnsPayload({ ...job, sound: false, source: "whenboat" }) as { aps: Record<string, unknown> };
    expect(p.aps).not.toHaveProperty("sound");
    expect(p.aps).toMatchObject({
      "interruption-level": "passive",
      alert: { "title-loc-key": "route_alert.advisory_title" },
    });
  });
  it("stays under 4096 bytes for any headline and any number of routes", () => {
    const big = { ...job, header: "⛴".repeat(5000), routes: Array.from({ length: 500 }, (_, i) => `route-${i}`) };
    expect(Buffer.byteLength(JSON.stringify(apnsPayload(big)))).toBeLessThan(4096);
    expect(clip("⛴⛴⛴", 6)).toBe("⛴…");
    expect(clip("⛴⛴⛴", 5)).toBe("…");
  });
  it("tags fit APNs' 64-byte collapse id and differ by source", async () => {
    const a = await tagFor("sfbay", "operator", "x");
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(await tagFor("sfbay", "whenboat", "x")).not.toBe(a);
  });
});

describe("APNs", () => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" }) as string;

  it("signs an ES256 provider token", async () => {
    const jwt = await apnsToken({ key: pem, keyId: "KEY", teamId: "TEAM" }, NOW);
    expect(part(jwt, 0)).toEqual({ kid: "KEY", alg: "ES256" });
    expect(part(jwt, 1)).toEqual({ iss: "TEAM", iat: NOW / 1000 });
    const [h, c, s] = jwt.split(".");
    const signature = Buffer.from(s!, "base64url");
    expect(verify("sha256", Buffer.from(`${h}.${c}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, signature)).toBe(
      true,
    );
  });

  it("sends to the app's topic, replaceable and with an expiry", async () => {
    const f = fake(() => new Response(null, { status: 200 }));
    const r = await sendApns(f.fetch, "sandbox", "woodstock", TOKEN, "jwt", job);
    expect(r.outcome).toBe("ok");
    expect(f.calls[0]!.url).toBe(`https://api.sandbox.push.apple.com/3/device/${TOKEN}`);
    expect(Object.fromEntries(f.calls[0]!.headers)).toMatchObject({
      authorization: "bearer jwt",
      "apns-topic": "com.whenboat.woodstock",
      "apns-push-type": "alert",
      "apns-priority": "10",
      "apns-collapse-id": job.tag,
      "apns-expiration": String(job.expiresAt / 1000),
    });
  });

  const answers: [number, string, string][] = [
    [410, "Unregistered", "gone"],
    [400, "BadDeviceToken", "gone"],
    [400, "PayloadTooLarge", "refused"],
    [403, "ExpiredProviderToken", "auth"],
    [429, "TooManyRequests", "retry"],
    [503, "ServiceUnavailable", "retry"],
  ];
  for (const [status, reason, outcome] of answers)
    it(`${reason} is ${outcome}`, async () => {
      const f = fake(() => Response.json({ reason }, { status }));
      expect(await sendApns(f.fetch, "production", "whenboat", TOKEN, "jwt", job)).toEqual({ outcome, reason });
    });
  it("a network failure is retried, without the token in the reason", async () => {
    const f = (() => Promise.reject(new TypeError(`connect ${TOKEN}`))) as unknown as typeof fetch;
    const r = await sendApns(f, "production", "whenboat", TOKEN, "jwt", job);
    expect(r).toEqual({ outcome: "retry", reason: "TypeError" });
  });
});

describe("FCM", () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const account = {
    projectId: "p",
    clientEmail: "push@p.example",
    privateKey: privateKey.export({ type: "pkcs8", format: "pem" }) as string,
  };
  it("signs in with the service account", async () => {
    const f = fake(() => Response.json({ access_token: "access" }));
    expect(await fcmToken(f.fetch, account, NOW)).toBe("access");
    const jwt = new URLSearchParams(f.calls[0]!.body).get("assertion")!;
    expect(part(jwt, 1)).toMatchObject({ iss: account.clientEmail, iat: NOW / 1000, exp: NOW / 1000 + 3600 });
    const [h, c, s] = jwt.split(".");
    expect(createVerify("RSA-SHA256").update(`${h}.${c}`).verify(publicKey, s!, "base64url")).toBe(true);
  });
  it("sends string data to the route's topic", async () => {
    const f = fake(() => Response.json({ name: "x" }));
    expect((await sendFcm(f.fetch, "p", "access", "staging", "11110", job, NOW)).outcome).toBe("ok");
    const { message } = JSON.parse(f.calls[0]!.body) as {
      message: { topic: string; data: Record<string, unknown>; android: unknown };
    };
    expect(message.topic).toBe("staging-route-sfbay-11110");
    expect(message.android).toEqual({ priority: "HIGH", ttl: "3600s" });
    expect(Object.values(message.data).every((v) => typeof v === "string")).toBe(true);
    expect(message.data).toMatchObject({ kind: "routeAlert", header: job.header, sound: "1", tag: job.tag });
  });
});

it("the apps' bundle ids are the ones the Apple project builds", () => {
  const xcconfig = readFileSync(new URL("../../../apple/Config/Base.xcconfig", import.meta.url), "utf8");
  expect(/^WB_BUNDLE_PREFIX = (\S+)/m.exec(xcconfig)?.[1]).toBe("com.whenboat");
});
