// whenboat.com's private-beta Worker (site/worker/): validation, the
// same-origin check, the honeypot, the rate limit, idempotent sign-ups (no
// second welcome within a day, no hint that an address was already listed),
// the welcome through the email binding (missing or failing included), and
// unsubscribing, including RFC 8058 one-click. D1 is Node's SQLite with the
// real migration (fake-d1.ts); the email binding and the limiter are fakes.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_BODY,
  PAGE_CSP,
  TOKEN_SLOT,
  LOCALIZED,
  limiterKey,
  normalizeEmail,
  parseSignup,
  randomToken,
  route,
  type Deps,
} from "../worker/beta";
import { sendOne, type EmailBinding } from "../worker/email";
import { TESTFLIGHT, welcomeMessage } from "../worker/message";
import { fakeD1, type FakeD1 } from "./fake-d1";

const ORIGIN = "https://whenboat.com";
const T0 = Date.parse("2026-12-07T16:48:00.000Z");
const HOUR = 60 * 60 * 1000;

type Sent = Parameters<EmailBinding["send"]>[0];

interface World {
  db: FakeD1;
  sent: Sent[];
  pending: Promise<unknown>[];
  clock: { ms: number };
  limited: Set<string>;
  limiterKeys: string[];
  deps: Deps;
  /** Runs everything handed to waitUntil. */
  settle(): Promise<void>;
}

function world(opts: { email?: "ok" | "missing" | "throws"; cap?: number } = {}): World {
  const db = fakeD1();
  const sent: Sent[] = [];
  const pending: Promise<unknown>[] = [];
  const clock = { ms: T0 };
  const limited = new Set<string>();
  const limiterKeys: string[] = [];
  let n = 0;
  const binding: EmailBinding = {
    send: (m) => {
      if (opts.email === "throws")
        return Promise.reject(Object.assign(new Error("nope"), { code: "E_DELIVERY_FAILED" }));
      sent.push(m);
      return Promise.resolve({ messageId: `m${sent.length}` });
    },
  };
  const deps: Deps = {
    db,
    email: opts.email === "missing" ? undefined : binding,
    limiter: {
      limit: ({ key }) => {
        limiterKeys.push(key);
        return Promise.resolve({ success: !limited.has(key) });
      },
    },
    confirmPage: (path) =>
      Promise.resolve(
        `<!-- ${path} --><form method="post" action="/api/beta/unsubscribe"><input type="hidden" name="token" value="${TOKEN_SLOT}"></form><a href="/api/beta/unsubscribe?token=${TOKEN_SLOT}&lang=es">Español</a>`,
      ),
    sender: { from: "beta@whenboat.com", fromName: "WhenBoat", replyTo: "hello@whenboat.com" },
    siteUrl: ORIGIN,
    now: () => new Date(clock.ms),
    token: () => (++n).toString(16).padStart(32, "0"),
    waitUntil: (p) => {
      pending.push(p);
    },
    welcomeCap: opts.cap,
  };
  return {
    db,
    sent,
    pending,
    clock,
    limited,
    limiterKeys,
    deps,
    settle: async () => {
      while (pending.length) await pending.shift();
    },
  };
}

const form = (fields: [string, string][], headers: Record<string, string> = {}) =>
  new Request(`${ORIGIN}/api/beta`, {
    method: "POST",
    headers: {
      Origin: ORIGIN,
      "Content-Type": "application/x-www-form-urlencoded",
      "CF-Connecting-IP": "203.0.113.7",
      ...headers,
    },
    body: new URLSearchParams(fields).toString(),
  });
const json = (body: unknown, headers: Record<string, string> = {}) =>
  new Request(`${ORIGIN}/api/beta`, {
    method: "POST",
    headers: { Origin: ORIGIN, "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.7", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

describe("normalizeEmail", () => {
  it("trims and lowercases a plausible address", () => {
    expect(normalizeEmail("  Rider@Example.COM ")).toBe("rider@example.com");
    expect(normalizeEmail("first.last+ferry@sub.example.co.uk")).toBe("first.last+ferry@sub.example.co.uk");
  });
  it("refuses what isn't one", () => {
    for (const bad of [
      "",
      "rider",
      "rider@",
      "@example.com",
      "rider@example",
      "rider@@example.com",
      "ri der@example.com",
      "rider@exa mple.com",
      "<rider@example.com>",
      "rider@example.123",
      ".rider@example.com",
      "ri..der@example.com",
      "rider@-example.com",
      `${"a".repeat(65)}@example.com`,
      `a@${"b".repeat(250)}.com`,
      42,
      null,
      undefined,
    ])
      expect(normalizeEmail(bad), String(bad)).toBeNull();
  });
  it("allows exactly 254 characters", () => {
    const at254 = `${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(61)}`;
    expect(at254).toHaveLength(254);
    expect(normalizeEmail(at254)).toBe(at254);
    expect(normalizeEmail(`${at254}x`)).toBeNull();
  });
});

describe("parseSignup", () => {
  it("reads the plain form: repeated platform fields, the updates box, the honeypot", () => {
    expect(
      parseSignup(
        "email=a%40b.co&platform=android&platform=iphone&platform=windows&updates=1&website=",
        "application/x-www-form-urlencoded",
      ),
    ).toEqual({ email: "a@b.co", platforms: ["iphone", "android"], updates: true, trap: "" });
    expect(parseSignup("email=a%40b.co", "application/x-www-form-urlencoded")).toEqual({
      email: "a@b.co",
      platforms: [],
      updates: false,
      trap: "",
    });
  });
  it("reads the script's JSON, and refuses other bodies", () => {
    expect(
      parseSignup(JSON.stringify({ email: "a@b.co", platforms: ["mac"], updates: true }), "application/json"),
    ).toEqual({ email: "a@b.co", platforms: ["mac"], updates: true, trap: "" });
    expect(parseSignup("{not json", "application/json")).toBeNull();
    expect(parseSignup("[]", "application/json")).toBeNull();
    expect(parseSignup("email=a@b.co", "text/plain")).toBeNull();
  });
});

describe("POST /api/beta", () => {
  let w: World;
  beforeEach(() => {
    w = world();
  });

  it("stores the sign-up, redirects the plain form to the thanks page, then sends one welcome", async () => {
    const res = await route(
      form([
        ["email", " Rider@Example.com "],
        ["platform", "iphone"],
        ["platform", "android"],
        ["updates", "1"],
      ]),
      w.deps,
    );
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe(`${ORIGIN}/beta/thanks`);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    await w.settle();
    expect(w.db.rows()).toEqual([
      {
        email: "rider@example.com",
        created_at: "2026-12-07T16:48:00.000Z",
        platforms: "iphone,android",
        updates: 1,
        unsubscribe_token: "00000000000000000000000000000001",
        welcome_sent_at: "2026-12-07T16:48:00.000Z",
        unsubscribed_at: null,
      },
    ]);
    expect(w.sent).toHaveLength(1);
    const m = w.sent[0]!;
    expect(m.to).toBe("rider@example.com");
    expect(m.from).toEqual({ email: "beta@whenboat.com", name: "WhenBoat" });
    expect(m.replyTo).toBe("hello@whenboat.com");
    const unsub = `${ORIGIN}/api/beta/unsubscribe?token=00000000000000000000000000000001`;
    expect(m.headers).toEqual({
      "List-Unsubscribe": `<${unsub}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
    expect(m.text).toContain(unsub);
  });

  it("stores only the form's fields: no IP, user agent or referrer anywhere in the row", async () => {
    await route(
      form([["email", "rider@example.com"]], { "User-Agent": "Mozilla/5.0 Test", Referer: "https://whenboat.com/" }),
      w.deps,
    );
    const row = w.db.rows()[0]!;
    expect(Object.keys(row).sort()).toEqual(
      ["created_at", "email", "platforms", "unsubscribe_token", "unsubscribed_at", "updates", "welcome_sent_at"].sort(),
    );
    expect(JSON.stringify(row)).not.toMatch(/203\.0\.113\.7|Mozilla|Referer/);
    expect(row.updates).toBe(0);
    expect(row.platforms).toBe("");
  });

  it("answers the script with JSON", async () => {
    const res = await route(json({ email: "rider@example.com", platforms: ["mac"], updates: false }), w.deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.get("Content-Type")).toContain("application/json");
  });

  it("a repeat sign-up looks the same, updates the platforms, keeps the token, and sends no second welcome within a day", async () => {
    const first = await route(json({ email: "rider@example.com", platforms: ["iphone"], updates: false }), w.deps);
    await w.settle();
    w.clock.ms += 23 * HOUR;
    const again = await route(
      json({ email: "RIDER@example.com", platforms: ["mac", "android"], updates: true }),
      w.deps,
    );
    await w.settle();
    expect(again.status).toBe(first.status);
    expect(await again.json()).toEqual({ ok: true });
    expect(w.sent).toHaveLength(1);
    const row = w.db.rows()[0]!;
    expect(row).toMatchObject({
      platforms: "mac,android",
      // Never raised by a repeat sign-up: the form proves nothing about who sent it.
      updates: 0,
      created_at: "2026-12-07T16:48:00.000Z",
      unsubscribe_token: "00000000000000000000000000000001",
      welcome_sent_at: "2026-12-07T16:48:00.000Z",
    });
    expect(w.db.rows()).toHaveLength(1);
    // A day later, asking again sends the links again.
    w.clock.ms += 1 * HOUR;
    await route(json({ email: "rider@example.com" }), w.deps);
    await w.settle();
    expect(w.sent).toHaveLength(2);
  });

  it("a repeat sign-up can untick updates but never tick them; the welcome follows the stored choice", async () => {
    await route(json({ email: "a@example.com", platforms: ["android"], updates: true }), w.deps);
    await route(json({ email: "a@example.com", platforms: ["android"], updates: false }), w.deps);
    await route(json({ email: "b@example.com", platforms: ["android"], updates: false }), w.deps);
    w.clock.ms += 25 * HOUR;
    await route(json({ email: "b@example.com", platforms: ["android"], updates: true }), w.deps);
    await w.settle();
    const byEmail = Object.fromEntries(w.db.rows().map((r) => [String(r.email), r.updates]));
    expect(byEmail).toEqual({ "a@example.com": 0, "b@example.com": 0 });
    // b's second welcome is written from the stored row (no updates), so no Android promise.
    const toB = w.sent.filter((m) => m.to === "b@example.com");
    expect(toB).toHaveLength(2);
    expect(toB[1]!.text).not.toContain("We'll email you when it's ready.");
  });

  it("two sign-ups at once send one welcome (the send is claimed first)", async () => {
    await Promise.all([
      route(json({ email: "rider@example.com" }), w.deps),
      route(json({ email: "rider@example.com" }), w.deps),
    ]);
    await w.settle();
    expect(w.sent).toHaveLength(1);
  });

  it("the plain form and the script give the same answer for a new and a known address", async () => {
    await route(form([["email", "known@example.com"]]), w.deps);
    const known = await route(form([["email", "known@example.com"]]), w.deps);
    const fresh = await route(form([["email", "fresh@example.com"]]), w.deps);
    expect([known.status, known.headers.get("Location")]).toEqual([fresh.status, fresh.headers.get("Location")]);
  });

  it("a filled honeypot is answered like a success, and nothing is stored or sent", async () => {
    const res = await route(
      form([
        ["email", "bot@example.com"],
        ["website", "https://spam.example"],
      ]),
      w.deps,
    );
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe(`${ORIGIN}/beta/thanks`);
    const viaJson = await route(json({ email: "bot@example.com", website: "x" }), w.deps);
    expect(await viaJson.json()).toEqual({ ok: true });
    await w.settle();
    expect(w.db.rows()).toEqual([]);
    expect(w.sent).toEqual([]);
  });

  it("refuses another origin, or no origin without the browser's same-origin mark, before reading anything", async () => {
    const cases: Record<string, string>[] = [
      { Origin: "https://evil.example" },
      { Origin: "http://whenboat.com" },
      { Origin: "https://evil.example", "Sec-Fetch-Site": "same-origin" },
      { Origin: "" },
      { Origin: "null" },
      { Origin: "null", "Sec-Fetch-Site": "cross-site" },
      { Origin: "null", "Sec-Fetch-Site": "same-site" },
    ];
    for (const headers of cases) {
      const req = form([["email", "rider@example.com"]], headers);
      if (headers.Origin === "") req.headers.delete("Origin");
      const res = await route(req, w.deps);
      expect(res.status, JSON.stringify(headers)).toBe(403);
    }
    expect(w.limiterKeys).toEqual([]);
    expect(w.db.rows()).toEqual([]);
  });

  it("accepts the plain form's `Origin: null` (the site is no-referrer) when the browser marks it same-origin", async () => {
    const res = await route(
      form([["email", "rider@example.com"]], { Origin: "null", "Sec-Fetch-Site": "same-origin" }),
      w.deps,
    );
    expect(res.headers.get("Location")).toBe(`${ORIGIN}/beta/thanks`);
    expect(w.db.rows()).toHaveLength(1);
  });

  it("rate limits per IP: the plain form goes to try-again, the script gets 429; nothing is stored", async () => {
    w.limited.add("203.0.113.7");
    const res = await route(form([["email", "rider@example.com"]]), w.deps);
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe(`${ORIGIN}/beta/try-again`);
    const viaJson = await route(json({ email: "rider@example.com" }), w.deps);
    expect(viaJson.status).toBe(429);
    expect(await viaJson.json()).toEqual({ ok: false, error: "rate" });
    expect(w.limiterKeys).toEqual(["203.0.113.7", "203.0.113.7"]);
    expect(w.db.rows()).toEqual([]);
    // Another visitor is fine.
    expect(
      (await route(json({ email: "rider@example.com" }, { "CF-Connecting-IP": "198.51.100.1" }), w.deps)).status,
    ).toBe(200);
  });

  it("keys IPv6 visitors on their /64, so rotating within one network doesn't get past the limit", async () => {
    w.limited.add("2001:db8:1:2::/64");
    for (const ip of ["2001:db8:1:2::1", "2001:0db8:0001:0002:ffff:ffff:ffff:ffff", "2001:DB8:1:2:a:b:c:d"]) {
      const res = await route(json({ email: "rider@example.com" }, { "CF-Connecting-IP": ip }), w.deps);
      expect(res.status, ip).toBe(429);
    }
    expect(
      (await route(json({ email: "rider@example.com" }, { "CF-Connecting-IP": "2001:db8:1:3::1" }), w.deps)).status,
    ).toBe(200);
  });

  it("a daily cap on welcomes: past it, sign-ups are stored and thanked the same, and wait for a manual send", async () => {
    const c = world({ cap: 2 });
    const answers = [];
    for (const email of ["one@example.com", "two@example.com", "three@example.com"]) {
      const res = await route(form([["email", email]]), c.deps);
      answers.push([res.status, res.headers.get("Location")]);
      await c.settle();
    }
    expect(new Set(answers.map((a) => JSON.stringify(a))).size).toBe(1);
    expect(c.sent.map((m) => m.to)).toEqual(["one@example.com", "two@example.com"]);
    expect(c.db.rows().find((r) => r.email === "three@example.com")!.welcome_sent_at).toBeNull();
    // A day after the first two, there is room again.
    c.clock.ms += 24 * HOUR + 1;
    await route(form([["email", "four@example.com"]]), c.deps);
    await c.settle();
    expect(c.sent.map((m) => m.to)).toContain("four@example.com");
  });

  it("refuses an invalid address, an oversized body, an unknown body type and other methods", async () => {
    const bad = await route(json({ email: "not-an-address" }), w.deps);
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ ok: false, error: "email" });
    const badForm = await route(form([["email", "nope"]]), w.deps);
    expect(badForm.headers.get("Location")).toBe(`${ORIGIN}/beta/try-again`);
    const big = await route(json({ email: "rider@example.com", pad: "x".repeat(MAX_BODY) }), w.deps);
    expect(big.status).toBe(413);
    const declared = await route(
      json({ email: "rider@example.com" }, { "Content-Length": String(MAX_BODY + 1) }),
      w.deps,
    );
    expect(declared.status).toBe(413);
    const plain = await route(
      new Request(`${ORIGIN}/api/beta`, {
        method: "POST",
        headers: { Origin: ORIGIN, "Content-Type": "text/plain" },
        body: "x",
      }),
      w.deps,
    );
    expect(plain.status).toBe(303);
    expect(plain.headers.get("Location")).toBe(`${ORIGIN}/beta/try-again`);
    const get = await route(new Request(`${ORIGIN}/api/beta`), w.deps);
    expect(get.status).toBe(405);
    expect(get.headers.get("Allow")).toBe("POST");
    expect(w.db.rows()).toEqual([]);
  });

  it("a missing email binding still stores the sign-up, leaves welcome_sent_at empty, and the visitor sees thanks", async () => {
    const m = world({ email: "missing" });
    const res = await route(json({ email: "rider@example.com" }), m.deps);
    await m.settle();
    expect(await res.json()).toEqual({ ok: true });
    expect(m.db.rows()[0]).toMatchObject({ email: "rider@example.com", welcome_sent_at: null });
  });

  it("a failed send puts welcome_sent_at back, so a later sign-up or the retry script sends it", async () => {
    const f = world({ email: "throws" });
    const res = await route(form([["email", "rider@example.com"]]), f.deps);
    await f.settle();
    expect(res.headers.get("Location")).toBe(`${ORIGIN}/beta/thanks`);
    expect(f.db.rows()[0]!.welcome_sent_at).toBeNull();
  });

  it("an unavailable database: the plain form goes to try-again, the script gets 503", async () => {
    w.db.broken = true;
    const res = await route(form([["email", "rider@example.com"]]), w.deps);
    expect(res.headers.get("Location")).toBe(`${ORIGIN}/beta/try-again`);
    expect((await route(json({ email: "rider@example.com" }), w.deps)).status).toBe(503);
  });

  it("other /api paths are 404", async () => {
    expect((await route(new Request(`${ORIGIN}/api/other`), w.deps)).status).toBe(404);
  });
});

describe("unsubscribe", () => {
  let w: World;
  const TOKEN = "00000000000000000000000000000001";
  const unsubUrl = `${ORIGIN}/api/beta/unsubscribe?token=${TOKEN}`;
  beforeEach(async () => {
    w = world();
    await route(json({ email: "rider@example.com", updates: true }), w.deps);
    await w.settle();
  });

  it("GET shows the confirm page with the token filled in, under the site's CSP, and changes nothing", async () => {
    const res = await route(new Request(unsubUrl), w.deps);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/html");
    expect(res.headers.get("Content-Security-Policy")).toBe(PAGE_CSP);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const html = await res.text();
    expect(html).toContain(`value="${TOKEN}"`);
    // The language menu goes back through the Worker with the same token.
    expect(html).toContain(`?token=${TOKEN}&lang=es`);
    expect(html).not.toContain(TOKEN_SLOT);
    expect(w.db.rows()[0]!.unsubscribed_at).toBeNull();
  });

  it("GET or POST without a well-formed token says the link is incomplete", async () => {
    for (const req of [
      new Request(`${ORIGIN}/api/beta/unsubscribe`),
      new Request(`${ORIGIN}/api/beta/unsubscribe?token=${TOKEN_SLOT}`),
      new Request(`${ORIGIN}/api/beta/unsubscribe?token=XYZ`, { method: "POST" }),
    ]) {
      const res = await route(req, w.deps);
      expect(res.status).toBe(400);
      expect(await res.text()).toContain("hello@whenboat.com");
    }
  });

  it("the page's button (the token in the form) unsubscribes and goes to /beta/unsubscribed", async () => {
    const res = await route(
      new Request(`${ORIGIN}/api/beta/unsubscribe`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: ORIGIN },
        body: `token=${TOKEN}`,
      }),
      w.deps,
    );
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe(`${ORIGIN}/beta/unsubscribed`);
    expect(w.db.rows()[0]!.unsubscribed_at).toBe("2026-12-07T16:48:00.000Z");
  });

  it("RFC 8058 one-click: a POST to the List-Unsubscribe URL from a mail app (no Origin) gets 200", async () => {
    w.clock.ms += HOUR;
    const res = await route(
      new Request(unsubUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "List-Unsubscribe=One-Click",
      }),
      w.deps,
    );
    expect(res.status).toBe(200);
    expect(w.db.rows()[0]!.unsubscribed_at).toBe("2026-12-07T17:48:00.000Z");
    // Repeating it keeps the first time; an unknown token looks the same.
    w.clock.ms += HOUR;
    await route(new Request(unsubUrl, { method: "POST", body: "List-Unsubscribe=One-Click" }), w.deps);
    expect(w.db.rows()[0]!.unsubscribed_at).toBe("2026-12-07T17:48:00.000Z");
    const unknown = await route(
      new Request(`${ORIGIN}/api/beta/unsubscribe?token=${"f".repeat(32)}`, {
        method: "POST",
        body: "List-Unsubscribe=One-Click",
      }),
      w.deps,
    );
    expect(unknown.status).toBe(200);
  });

  it("a mail app's one-click POST as multipart/form-data (RFC 8058's SHOULD) also gets 200", async () => {
    const body = new FormData();
    body.set("List-Unsubscribe", "One-Click");
    const res = await route(new Request(unsubUrl, { method: "POST", body }), w.deps);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("Unsubscribed.");
    expect(w.db.rows()[0]!.unsubscribed_at).toBe("2026-12-07T16:48:00.000Z");
  });

  it("signing up again never undoes an unsubscribe: no welcome, no updates, and the same thanks", async () => {
    await route(new Request(unsubUrl, { method: "POST", body: "List-Unsubscribe=One-Click" }), w.deps);
    w.clock.ms += 48 * HOUR;
    const res = await route(json({ email: "rider@example.com", platforms: ["mac"], updates: true }), w.deps);
    await w.settle();
    expect(await res.json()).toEqual({ ok: true });
    expect(w.db.rows()[0]).toMatchObject({
      unsubscribed_at: "2026-12-07T16:48:00.000Z",
      updates: 1,
      platforms: "",
    });
    expect(w.sent).toHaveLength(1);
  });
});

describe("the welcome email", () => {
  const url = `${ORIGIN}/api/beta/unsubscribe?token=${"a".repeat(32)}`;
  it("is plain and short: thanks, both TestFlight links, the TestFlight app, the unsubscribe link", () => {
    const m = welcomeMessage({ platforms: ["iphone"], updates: false, unsubscribeUrl: url });
    expect(m.subject).toBe("Your WhenBoat beta links");
    for (const part of [TESTFLIGHT.whenboat, TESTFLIGHT.woodstock, "TestFlight app", url, "WhenBoat"]) {
      expect(m.text).toContain(part);
      expect(m.html).toContain(part);
    }
    expect(m.text).not.toMatch(/Android|updates/);
    expect(m.text).not.toMatch(/endorse|official|San Francisco Bay Ferry|Golden Gate/i);
    expect(m.headers["List-Unsubscribe"]).toBe(`<${url}>`);
    expect(m.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
  });
  it("mentions Android only for someone who chose it and asked for updates", () => {
    const line = "We'll email you when it's ready.";
    expect(welcomeMessage({ platforms: ["android"], updates: true, unsubscribeUrl: url }).text).toContain(line);
    expect(welcomeMessage({ platforms: ["android"], updates: false, unsubscribeUrl: url }).text).not.toContain(line);
    expect(welcomeMessage({ platforms: ["iphone"], updates: true, unsubscribeUrl: url }).text).not.toContain(line);
  });
});

describe("sendOne (the only module that talks to the email binding)", () => {
  const message = welcomeMessage({
    platforms: [],
    updates: false,
    unsubscribeUrl: `${ORIGIN}/api/beta/unsubscribe?token=${"b".repeat(32)}`,
  });
  it("sends one message to one address, in the Workers shape ({ email, name }, replyTo)", async () => {
    const got: Sent[] = [];
    const ok = await sendOne(
      { send: (m) => (got.push(m), Promise.resolve({ messageId: "x" })) },
      { from: "beta@whenboat.com", fromName: "WhenBoat" },
      "rider@example.com",
      message,
    );
    expect(ok).toBe(true);
    expect(got).toEqual([
      {
        from: { email: "beta@whenboat.com", name: "WhenBoat" },
        to: "rider@example.com",
        subject: message.subject,
        text: message.text,
        html: message.html,
        headers: message.headers,
      },
    ]);
  });
  it("reports a missing binding or a thrown error as false", async () => {
    const sender = { from: "beta@whenboat.com", fromName: "WhenBoat" };
    expect(await sendOne(undefined, sender, "rider@example.com", message)).toBe(false);
    expect(
      await sendOne(
        { send: () => Promise.reject(new Error("E_SENDER_NOT_VERIFIED")) },
        sender,
        "r@example.com",
        message,
      ),
    ).toBe(false);
  });
});

describe("limiterKey", () => {
  it("keeps IPv4 as it is and cuts IPv6 to its /64", () => {
    expect(limiterKey("203.0.113.7")).toBe("203.0.113.7");
    expect(limiterKey("2001:db8:1:2:3:4:5:6")).toBe("2001:db8:1:2::/64");
    expect(limiterKey("2001:0db8:0001:0002::9")).toBe("2001:db8:1:2::/64");
    expect(limiterKey("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(limiterKey("::1")).toBe("0:0:0:0::/64");
    expect(limiterKey("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(limiterKey(null)).toBe("unknown");
  });
});

describe("tokens and the confirm page", () => {
  it("randomToken is 128 random bits as 32 hex digits", () => {
    const a = randomToken();
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(randomToken()).not.toBe(a);
  });

  it("the Worker's page CSP is the site's own, with form-action 'self'", () => {
    const headers = readFileSync(new URL("../public/_headers", import.meta.url), "utf8");
    const csp = /Content-Security-Policy: (.+)/.exec(headers)?.[1]?.trim();
    expect(csp).toBe(PAGE_CSP);
    expect(PAGE_CSP).toContain("form-action 'self'");
    expect(PAGE_CSP).toContain("connect-src 'self'");
  });

  it("BETA_FROM is an allowed sender in every environment that limits senders (they change together)", () => {
    const cfg = readFileSync(new URL("../../wrangler.site.jsonc", import.meta.url), "utf8");
    const froms = [...cfg.matchAll(/"BETA_FROM": "([^"]+)"/g)].map((m) => m[1]);
    const allowed = [...cfg.matchAll(/"allowed_sender_addresses": \[([^\]]*)\]/g)].map((m) => m[1]!);
    expect(froms.length).toBeGreaterThan(0);
    expect(allowed.length).toBeGreaterThan(0);
    for (const list of allowed) for (const from of froms) expect(list).toContain(`"${from}"`);
  });

  it("the built confirm page carries the token slot the Worker fills", () => {
    const src = readFileSync(new URL("../views/beta/Unsubscribe.astro", import.meta.url), "utf8");
    expect(src).toContain("TOKEN_SLOT");
  });
});

// docs/localization.md: a translated page's forms carry ?lang= in their
// action; the Worker only uses it to pick that language's page, never stores it.
describe("languages", () => {
  let w: World;
  const TOKEN = "00000000000000000000000000000001";
  beforeEach(() => {
    w = world();
  });
  const withLang = (req: Request, lang: string) => {
    const url = new URL(req.url);
    url.searchParams.set("lang", lang);
    return new Request(url, req);
  };

  it("the plain form goes to its own language's thanks and try-again pages", async () => {
    for (const lang of LOCALIZED) {
      const ok = await route(withLang(form([["email", `${lang}@example.com`]]), lang), w.deps);
      expect(ok.headers.get("Location")).toBe(`${ORIGIN}/${lang}/beta/thanks`);
      const bad = await route(withLang(form([["email", "not an address"]]), lang), w.deps);
      expect(bad.headers.get("Location")).toBe(`${ORIGIN}/${lang}/beta/try-again`);
    }
    w.limited.add("203.0.113.7");
    const limited = await route(withLang(form([["email", "late@example.com"]]), "vi"), w.deps);
    expect(limited.headers.get("Location")).toBe(`${ORIGIN}/vi/beta/try-again`);
  });

  it("an unknown or missing language means English, never a path built from the query", async () => {
    for (const lang of ["", "en", "fr", "../evil", "ES", "//evil.example"]) {
      const res = await route(withLang(form([["email", "rider@example.com"]]), lang), w.deps);
      expect(res.headers.get("Location")).toBe(`${ORIGIN}/beta/thanks`);
    }
  });

  it("stores nothing about the language: the row is the same as an English sign-up's", async () => {
    await route(withLang(form([["email", "rider@example.com"]]), "zh-hant"), w.deps);
    await w.settle();
    const row = w.db.rows()[0]!;
    expect(Object.keys(row).sort()).toEqual(
      ["created_at", "email", "platforms", "unsubscribe_token", "unsubscribed_at", "updates", "welcome_sent_at"].sort(),
    );
    expect(JSON.stringify(row)).not.toContain("zh");
    // The welcome is English in every language (site/worker/message.ts).
    expect(w.sent).toHaveLength(1);
  });

  it("the JSON answer is the same with a language", async () => {
    const res = await route(withLang(json({ email: "rider@example.com" }), "tl"), w.deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it("unsubscribe: the confirm page and the landing page follow ?lang=", async () => {
    await route(json({ email: "rider@example.com" }), w.deps);
    await w.settle();
    const en = await route(new Request(`${ORIGIN}/api/beta/unsubscribe?token=${TOKEN}`), w.deps);
    expect(await en.text()).toContain("<!-- /beta/unsubscribe -->");
    const es = await route(new Request(`${ORIGIN}/api/beta/unsubscribe?token=${TOKEN}&lang=es`), w.deps);
    expect(await es.text()).toContain("<!-- /es/beta/unsubscribe -->");
    const res = await route(
      new Request(`${ORIGIN}/api/beta/unsubscribe?lang=zh-hans`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: ORIGIN },
        body: `token=${TOKEN}`,
      }),
      w.deps,
    );
    expect(res.headers.get("Location")).toBe(`${ORIGIN}/zh-hans/beta/unsubscribed`);
    expect(w.db.rows()[0]!.unsubscribed_at).not.toBeNull();
  });
});

describe("what a database failure logs", () => {
  const ADDRESS = "rider@example.com";
  const TOKEN = "00000000000000000000000000000001";
  /** D1's own words can quote what the statement carried. */
  const quoting = (code: string) => new Error(`D1_ERROR: near "${ADDRESS}" or "${TOKEN}": ${code}`);
  let w: World;
  let lines: string[];
  beforeEach(() => {
    w = world();
    lines = [];
    vi.spyOn(console, "warn").mockImplementation((...args: unknown[]) => void lines.push(args.map(String).join(" ")));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    expect(lines.join("\n")).not.toMatch(new RegExp(`${ADDRESS}|${TOKEN}`));
  });

  /** Makes the statements that match fail with that error. */
  const failOn = (sql: RegExp, error: Error) => {
    const prepare = w.db.prepare.bind(w.db);
    w.db.prepare = (text) => {
      const st = prepare(text);
      if (!sql.test(text)) return st;
      const failing = { bind: () => failing, first: () => Promise.reject(error), run: () => Promise.reject(error) };
      return failing;
    };
  };

  it("a sign-up and an unsubscribe: one line each, with no more than a code", async () => {
    w.db.broken = true;
    expect((await route(json({ email: ADDRESS }), w.deps)).status).toBe(503);
    expect(lines).toEqual(["beta sign-up not stored: error"]);
    const unsub = new Request(`${ORIGIN}/api/beta/unsubscribe?token=${TOKEN}`, { method: "POST" });
    expect((await route(unsub, w.deps)).status).toBe(503);
    expect(lines.slice(1)).toEqual(["beta unsubscribe not stored: error"]);
  });

  it("SQLite's code is taken out of a message that quotes the address and the token", async () => {
    failOn(/^INSERT/, quoting("SQLITE_BUSY"));
    expect((await route(json({ email: ADDRESS }), w.deps)).status).toBe(503);
    expect(lines).toEqual(["beta sign-up not stored: SQLITE_BUSY"]);
  });

  it("a welcome that can be neither sent nor put back, while the visitor sees thanks", async () => {
    w = world({ email: "throws" });
    failOn(/SET welcome_sent_at = \?2 WHERE email = \?1 AND welcome_sent_at = \?3/, quoting("SQLITE_FULL"));
    const res = await route(json({ email: ADDRESS }), w.deps);
    await w.settle();
    expect(await res.json()).toEqual({ ok: true });
    expect(lines).toEqual(["beta welcome not sent: E_DELIVERY_FAILED", "beta welcome not finished: SQLITE_FULL"]);
  });
});
