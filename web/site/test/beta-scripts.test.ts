// The beta scripts (site/scripts/beta-send-update.mjs,
// beta-retry-welcomes.mjs): which rows they pick, one message per person with
// that person's own unsubscribe link and headers, the REST body's shape, a
// dry run by default, and the D1 update after a welcome goes out. wrangler and
// the Email Sending API are fakes: nothing here reaches Cloudflare.
import { describe, expect, it } from "vitest";
import { d1, mask, restBody, restConfig, restSend } from "../scripts/beta-lib.mjs";
import { PENDING_SQL, markSentSql, run as retry } from "../scripts/beta-retry-welcomes.mjs";
import { UPDATE_SQL, run as update } from "../scripts/beta-send-update.mjs";
import { TESTFLIGHT } from "../worker/message";
import { fakeD1 } from "./fake-d1";

const T = (n: number) => n.toString(16).padStart(32, "0");
const ENV = { CLOUDFLARE_ACCOUNT_ID: "acct123", CLOUDFLARE_EMAIL_TOKEN: "tok456" };

/** A fake `npx wrangler d1 execute …` over Node's SQLite with the real migration and some rows. */
function fakeWrangler() {
  const db = fakeD1();
  const add = (
    email: string,
    token: string,
    f: { platforms?: string; updates?: 0 | 1; welcome?: string | null; unsub?: string | null; at: string },
  ) =>
    db.sqlite
      .prepare(
        "INSERT INTO signups (email, created_at, platforms, updates, unsubscribe_token, welcome_sent_at, unsubscribed_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run(email, f.at, f.platforms ?? "", f.updates ?? 0, token, f.welcome ?? null, f.unsub ?? null);
  add("updates-1@example.com", T(1), {
    updates: 1,
    welcome: "2026-12-07T10:00:00.000Z",
    at: "2026-12-07T10:00:00.000Z",
  });
  add("no-updates@example.com", T(2), {
    updates: 0,
    welcome: "2026-12-07T10:01:00.000Z",
    at: "2026-12-07T10:01:00.000Z",
  });
  add("gone@example.com", T(3), {
    updates: 1,
    welcome: null,
    unsub: "2026-12-07T12:00:00.000Z",
    at: "2026-12-07T10:02:00.000Z",
  });
  add("pending@example.com", T(4), {
    platforms: "iphone,android",
    updates: 1,
    welcome: null,
    at: "2026-12-07T10:03:00.000Z",
  });
  add("pending-2@example.com", T(5), { platforms: "mac", updates: 0, welcome: null, at: "2026-12-07T10:04:00.000Z" });
  const calls: string[][] = [];
  const exec = (cmd: string, args: string[]) => {
    calls.push([cmd, ...args]);
    const sql = args[args.indexOf("--command") + 1]!;
    const stmt = db.sqlite.prepare(sql);
    const results = /^\s*select/i.test(sql) ? stmt.all() : (stmt.run(), []);
    return JSON.stringify([{ results, success: true, meta: {} }]);
  };
  return { db, exec, calls };
}

function fakeFetch(fail: (body: { to: string[] }) => boolean = () => false) {
  const sent: { url: string; init: RequestInit; body: ReturnType<typeof restBody> }[] = [];
  const fetchImpl = ((url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string) as ReturnType<typeof restBody>;
    sent.push({ url, init, body });
    const bad = fail(body);
    return Promise.resolve(
      new Response(
        JSON.stringify(
          bad ? { success: false, errors: [{ code: 10001, message: "x" }] } : { success: true, errors: [], result: {} },
        ),
        { status: bad ? 400 : 200 },
      ),
    );
  }) as unknown as typeof fetch;
  return { sent, fetchImpl };
}

const quiet = () => {
  const lines: string[] = [];
  return { lines, log: (l: string) => lines.push(l) };
};

describe("beta-lib", () => {
  it("reads the production list with wrangler d1 execute --remote --json --env production", () => {
    const calls: string[][] = [];
    const rows = d1("SELECT 1", {
      exec: (cmd, args) => (calls.push([cmd, ...args]), JSON.stringify([{ results: [{ a: 1 }], success: true }])),
    });
    expect(rows).toEqual([{ a: 1 }]);
    expect(calls[0]).toEqual([
      "npx",
      "wrangler",
      "d1",
      "execute",
      "whenboat-beta",
      "--remote",
      "--json",
      "--env",
      "production",
      "-c",
      "wrangler.site.jsonc",
      "--command",
      "SELECT 1",
    ]);
    expect(() => d1("SELECT 1", { exec: () => "{}" })).toThrow(/unexpected/);
  });

  it("builds the REST body in the REST shape: { address, name }, a one-person to, reply_to", () => {
    const body = restBody({ from: "beta@whenboat.com", replyTo: "hello@whenboat.com" }, "a@example.com", {
      subject: "S",
      text: "T",
      html: "<p>H</p>",
      headers: { "List-Unsubscribe": "<https://x>" },
    });
    expect(body).toEqual({
      from: { address: "beta@whenboat.com", name: "WhenBoat" },
      to: ["a@example.com"],
      subject: "S",
      text: "T",
      html: "<p>H</p>",
      reply_to: "hello@whenboat.com",
      headers: { "List-Unsubscribe": "<https://x>" },
    });
  });

  it("posts to the account's Email Sending endpoint with the token, and reports only error codes", async () => {
    const { sent, fetchImpl } = fakeFetch((b) => b.to[0] === "bad@example.com");
    const cfg = { accountId: "acct123", token: "tok456" };
    const ok = await restSend(
      cfg,
      restBody({ from: "beta@whenboat.com" }, "a@example.com", { subject: "s", text: "t", html: "h", headers: {} }),
      fetchImpl,
    );
    expect(ok).toBeNull();
    expect(sent[0]!.url).toBe("https://api.cloudflare.com/client/v4/accounts/acct123/email/sending/send");
    expect(sent[0]!.init.headers).toMatchObject({ Authorization: "Bearer tok456", "Content-Type": "application/json" });
    const bad = await restSend(
      cfg,
      restBody({ from: "beta@whenboat.com" }, "bad@example.com", { subject: "s", text: "t", html: "h", headers: {} }),
      fetchImpl,
    );
    expect(bad).toBe("HTTP 400 (10001)");
    expect(bad).not.toContain("bad@example.com");
  });

  it("takes credentials only from the environment", () => {
    expect(() => restConfig({})).toThrow(/CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_EMAIL_TOKEN/);
    expect(restConfig(ENV)).toEqual({
      accountId: "acct123",
      token: "tok456",
      from: "beta@whenboat.com",
      replyTo: "hello@whenboat.com",
    });
  });

  it("masks addresses", () => {
    expect(mask("rider@example.com")).toBe("r***@example.com");
  });
});

describe("beta-send-update.mjs", () => {
  const files: Record<string, string> = {
    "u.txt": "Android is in the beta now.\n\nGrab it here.",
    "u.html": "<p>Android!</p>",
  };
  const read = (p: string) => files[p]!;

  it("selects only people who asked for updates and haven't unsubscribed", () => {
    const w = fakeWrangler();
    const rows = d1(UPDATE_SQL, { exec: w.exec });
    expect(rows.map((r) => r.email)).toEqual(["updates-1@example.com", "pending@example.com"]);
  });

  it("is a dry run by default: no credentials needed, nothing sent", async () => {
    const w = fakeWrangler();
    const { sent, fetchImpl } = fakeFetch();
    const { lines, log } = quiet();
    const r = await update(["--subject", "News", "--text", "u.txt"], {
      exec: w.exec,
      fetch: fetchImpl,
      env: {},
      read,
      log,
    });
    expect(r).toEqual({ recipients: 2, sent: 0, failed: 0 });
    expect(sent).toEqual([]);
    expect(lines.join("\n")).toContain("Dry run");
    expect(lines.join("\n")).not.toContain("updates-1@example.com");
  });

  it("--send: one message per person, each with their own unsubscribe link and headers, throttled", async () => {
    const w = fakeWrangler();
    const { sent, fetchImpl } = fakeFetch();
    const waits: number[] = [];
    const r = await update(
      ["--subject", "News", "--text", "u.txt", "--html", "u.html", "--send", "--delay-ms", "1500"],
      {
        exec: w.exec,
        fetch: fetchImpl,
        env: ENV,
        read,
        log: quiet().log,
        wait: (ms) => (waits.push(ms), Promise.resolve()),
      },
    );
    expect(r).toEqual({ recipients: 2, sent: 2, failed: 0 });
    expect(sent.map((s) => s.body.to)).toEqual([["updates-1@example.com"], ["pending@example.com"]]);
    expect(waits).toEqual([1500]);
    for (const [i, s] of sent.entries()) {
      const url = `https://whenboat.com/api/beta/unsubscribe?token=${T(i === 0 ? 1 : 4)}`;
      expect(s.body).not.toHaveProperty("bcc");
      expect(s.body).not.toHaveProperty("cc");
      expect(s.body.subject).toBe("News");
      expect(s.body.headers).toEqual({
        "List-Unsubscribe": `<${url}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      });
      expect(s.body.text).toContain("Android is in the beta now.");
      expect(s.body.text).toContain(url);
      expect(s.body.html).toContain("<p>Android!</p>");
      expect(s.body.html).toContain(url);
    }
    // Reading the list is the only D1 call: an update changes nothing in it.
    expect(w.calls).toHaveLength(1);
  });

  it("keeps going past a failed send and reports it", async () => {
    const w = fakeWrangler();
    const { fetchImpl } = fakeFetch((b) => b.to[0] === "updates-1@example.com");
    const r = await update(["--subject", "News", "--text", "u.txt", "--send"], {
      exec: w.exec,
      fetch: fetchImpl,
      env: ENV,
      read,
      log: quiet().log,
      wait: () => Promise.resolve(),
    });
    expect(r).toEqual({ recipients: 2, sent: 1, failed: 1 });
  });

  it("needs a subject and a text file; --send needs credentials", async () => {
    const w = fakeWrangler();
    await expect(update(["--text", "u.txt"], { exec: w.exec, read, log: quiet().log, env: {} })).rejects.toThrow(
      /usage/,
    );
    await expect(
      update(["--subject", "x", "--text", "u.txt", "--send"], { exec: w.exec, read, log: quiet().log, env: {} }),
    ).rejects.toThrow(/CLOUDFLARE_ACCOUNT_ID/);
  });
});

describe("beta-retry-welcomes.mjs", () => {
  it("selects only subscribed people with no welcome yet", () => {
    const w = fakeWrangler();
    expect(d1(PENDING_SQL, { exec: w.exec }).map((r) => r.email)).toEqual([
      "pending@example.com",
      "pending-2@example.com",
    ]);
  });

  it("dry run lists who'd get it (masked) and sends nothing", async () => {
    const w = fakeWrangler();
    const { sent, fetchImpl } = fakeFetch();
    const { lines, log } = quiet();
    const r = await retry([], { exec: w.exec, fetch: fetchImpl, env: {}, log });
    expect(r).toEqual({ pending: 2, sent: 0, failed: 0, unmarked: 0 });
    expect(sent).toEqual([]);
    expect(lines).toContain("  p***@example.com");
  });

  it("--send: sends each welcome with that person's choices and link, then sets welcome_sent_at for the ones that went", async () => {
    const w = fakeWrangler();
    const { sent, fetchImpl } = fakeFetch((b) => b.to[0] === "pending-2@example.com");
    const r = await retry(["--send"], {
      exec: w.exec,
      fetch: fetchImpl,
      env: ENV,
      log: quiet().log,
      wait: () => Promise.resolve(),
      now: () => new Date("2026-12-08T09:00:00.000Z"),
    });
    expect(r).toEqual({ pending: 2, sent: 1, failed: 1, unmarked: 0 });
    const first = sent[0]!.body;
    expect(first.subject).toBe("Your WhenBoat beta links");
    expect(first.text).toContain(TESTFLIGHT.whenboat);
    expect(first.text).toContain("We'll email you when it's ready."); // chose Android and updates
    expect(first.headers["List-Unsubscribe"]).toBe(`<https://whenboat.com/api/beta/unsubscribe?token=${T(4)}>`);
    expect(sent[1]!.body.text).not.toContain("Android");
    const byEmail: Record<string, unknown> = Object.fromEntries(
      w.db.rows().map((row) => [String(row.email), row.welcome_sent_at]),
    );
    expect(byEmail["pending@example.com"]).toBe("2026-12-08T09:00:00.000Z");
    expect(byEmail["pending-2@example.com"]).toBeNull();
    expect(byEmail["gone@example.com"]).toBeNull();
  });

  it("a failed mark (wrangler hiccup) or a network error doesn't end the run, and the totals still print", async () => {
    const w = fakeWrangler();
    const exec = (cmd: string, args: string[]) => {
      const sql = args[args.indexOf("--command") + 1]!;
      if (sql.startsWith("UPDATE") && sql.includes(T(4))) throw new Error("wrangler: network");
      return w.exec(cmd, args);
    };
    const fetchImpl = ((_url: string, init: RequestInit) => {
      const body = JSON.parse(init.body as string) as { to: string[] };
      if (body.to[0] === "pending-2@example.com") return Promise.reject(new TypeError("fetch failed"));
      return Promise.resolve(new Response(JSON.stringify({ success: true }), { status: 200 }));
    }) as unknown as typeof fetch;
    const { lines, log } = quiet();
    const r = await retry(["--send"], { exec, fetch: fetchImpl, env: ENV, log, wait: () => Promise.resolve() });
    expect(r).toEqual({ pending: 2, sent: 1, failed: 1, unmarked: 1 });
    expect(lines).toContain("sent to p***@example.com but not marked: set welcome_sent_at by hand before the next run");
    expect(lines).toContain("not sent to p***@example.com: network error");
    expect(lines.at(-1)).toBe("Sent 1, failed 1, 1 sent but not marked.");
    expect(lines.join("\n")).not.toMatch(/pending(-2)?@example\.com/);
  });

  it("only ever puts a checked token and an ISO time into the update SQL", () => {
    expect(markSentSql(T(4), "2026-12-08T09:00:00.000Z")).toBe(
      `UPDATE signups SET welcome_sent_at = '2026-12-08T09:00:00.000Z' WHERE unsubscribe_token = '${T(4)}' AND welcome_sent_at IS NULL`,
    );
    expect(() => markSentSql(T(4), "2026-12-08'; DROP TABLE signups; --")).toThrow();
    expect(() => markSentSql("x' OR 1=1 --", "2026-12-08T09:00:00.000Z")).toThrow();
  });
});

describe("both scripts' options", () => {
  const scripts = {
    "beta-send-update.mjs": (argv: string[], io: Parameters<typeof update>[1]) =>
      update(["--subject", "News", "--text", "u.txt", ...argv], { ...io, read: () => "Hello." }),
    "beta-retry-welcomes.mjs": retry,
  };

  /** Runs one script with --send and its options, and says what it read and sent. */
  async function send(name: keyof typeof scripts, argv: string[]) {
    const w = fakeWrangler();
    const { sent, fetchImpl } = fakeFetch();
    const waits: number[] = [];
    const io = {
      exec: w.exec,
      fetch: fetchImpl,
      env: ENV,
      log: quiet().log,
      wait: (ms: number) => (waits.push(ms), Promise.resolve()),
    };
    const error = await scripts[name](["--send", ...argv], io).then(
      () => null,
      (e: unknown) => String(e),
    );
    return { error, sent: sent.length, calls: w.calls.length, waits };
  }

  for (const name of Object.keys(scripts) as (keyof typeof scripts)[]) {
    it(`${name} takes a limit and a pause, written either way`, async () => {
      expect(await send(name, ["--limit", "1"])).toMatchObject({ error: null, sent: 1 });
      expect(await send(name, ["--limit=1"])).toMatchObject({ error: null, sent: 1 });
      expect(await send(name, ["--delay-ms", "0"])).toMatchObject({ error: null, sent: 2, waits: [0] });
      // The longest pause a Node timer keeps.
      expect(await send(name, ["--delay-ms", "2147483647"])).toMatchObject({ error: null, waits: [2147483647] });
      expect(await send(name, [])).toMatchObject({ error: null, sent: 2, waits: [1000] });
    });

    it.each([
      [["--limt", "5"], /limt/],
      [["--limit"], /limit/],
      [["--limit", "abc"], /--limit must be a whole number, at least 1/],
      [["--limit", "0"], /--limit must be a whole number, at least 1/],
      [["--limit=-1"], /--limit must be a whole number, at least 1/],
      [["--limit="], /--limit must be a whole number, at least 1/],
      [["--delay-ms", "abc"], /--delay-ms must be a whole number, at least 0/],
      [["--limit", "9007199254740992"], /--limit must be at most 9007199254740991/],
      // Node would run a longer pause after 1 ms, and the emails would go out back to back.
      [["--delay-ms", "2147483648"], /--delay-ms must be at most 2147483647/],
      [["--delay-ms", "99999999999999999999"], /--delay-ms must be at most 2147483647/],
      [["5"], /5/],
    ])(`${name} refuses %j before it reads the list`, async (argv, why) => {
      const r = await send(name, argv);
      expect(r.error).toMatch(why);
      expect(r).toMatchObject({ sent: 0, calls: 0 });
    });
  }
});
