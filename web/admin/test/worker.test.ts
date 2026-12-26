// The dashboard's Worker (admin/worker/): Better Auth for real, with GitHub
// and the admin API faked. Who gets in, what is passed on, and that the
// Worker is bound to nothing of the service.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handle, type AdminEnv } from "../worker/proxy";

const SITE = "https://admin.example";
const KEY = "the-dashboards-key";
const full = (): AdminEnv => ({
  SITE_URL: SITE,
  ADMIN_API: "https://push.example",
  ADMIN_API_KEY: KEY,
  ADMIN_EMAILS: "operator@example.com, Second@Example.com",
  BETTER_AUTH_SECRET: "0123456789abcdef0123456789abcdef-test",
  GITHUB_CLIENT_ID: "id",
  GITHUB_CLIENT_SECRET: "secret",
});

/** The account GitHub answers with. */
let github: { email: string; verified: boolean };
beforeEach(() => {
  github = { email: "operator@example.com", verified: true };
  vi.stubGlobal("fetch", (input: string | URL | Request) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.startsWith("https://github.com/login/oauth/access_token"))
      return Promise.resolve(
        Response.json({ access_token: "github-token", token_type: "bearer", scope: "user:email" }),
      );
    if (url === "https://api.github.com/user/emails")
      return Promise.resolve(Response.json([{ ...github, primary: true, visibility: null }]));
    if (url === "https://api.github.com/user")
      return Promise.resolve(Response.json({ id: 7, login: "someone", name: "Someone", email: github.email }));
    throw new Error(`unexpected request to ${url}`);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** A browser: keeps cookies, and sends this site's Origin with a write. */
class Browser {
  readonly cookies = new Map<string, string>();
  /** Requests that reached the admin API. */
  readonly passed: { method: string; url: string; authorization: string | null; body: unknown }[] = [];
  api: () => Response = () => Response.json({ ok: true });
  constructor(public env: AdminEnv = full()) {}

  async send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
    const res = await handle(
      new Request(SITE + path, {
        method,
        headers: {
          Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "),
          ...(method === "GET" ? {} : { Origin: SITE, "Content-Type": "application/json" }),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      this.env,
      (input, init) => {
        this.passed.push({
          method: init?.method ?? "GET",
          url: input as string,
          authorization: new Headers(init?.headers).get("Authorization"),
          body: init?.body,
        });
        return Promise.resolve(this.api());
      },
    );
    for (const cookie of res.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(cookie)!;
      if (value === "" || /max-age=0/i.test(cookie)) this.cookies.delete(name!);
      else this.cookies.set(name!, value!);
    }
    return res;
  }

  async signIn(): Promise<Response> {
    const start = await this.send("POST", "/api/auth/sign-in/social", {
      provider: "github",
      callbackURL: "/",
      errorCallbackURL: "/",
    });
    const { url } = (await start.json()) as { url: string };
    const state = new URL(url).searchParams.get("state")!;
    return this.send("GET", `/api/auth/callback/github?code=c&state=${state}`);
  }
}

const status = async (b: Browser, path = "/api/me") => (await b.send("GET", path)).status;

describe("signing in", () => {
  it("lets a listed address in, and out again", async () => {
    const b = new Browser();
    expect(await status(b)).toBe(401);
    const back = await b.signIn();
    expect([back.status, back.headers.get("Location")]).toEqual([302, "/"]);
    expect(await (await b.send("GET", "/api/me")).json()).toEqual({ email: "operator@example.com" });
    await b.send("POST", "/api/auth/sign-out", {});
    expect(await status(b)).toBe(401);
  });

  it("reads the list without regard to case", async () => {
    github.email = "second@example.com";
    const b = new Browser();
    await b.signIn();
    expect(await status(b)).toBe(200);
  });

  it.each([
    ["isn't listed", { email: "stranger@example.com", verified: true }],
    ["isn't verified", { email: "operator@example.com", verified: false }],
  ])("sends an address that %s back with an error", async (_, account) => {
    github = account;
    const b = new Browser();
    const back = await b.signIn();
    expect(back.headers.get("Location")).toContain("error=");
    expect(await status(b)).toBe(401);
  });

  it("ends the session of an address taken off the list", async () => {
    const b = new Browser();
    await b.signIn();
    b.env = { ...full(), ADMIN_EMAILS: "second@example.com" };
    expect(await status(b)).toBe(401);
  });

  it("ends every session when the secret changes", async () => {
    const b = new Browser();
    await b.signIn();
    b.env = { ...full(), BETTER_AUTH_SECRET: "another-secret-0123456789abcdef0123456789" };
    expect(await status(b)).toBe(401);
  });

  it("keeps the session where scripts and other sites can't use it, and GitHub's token nowhere", async () => {
    const b = new Browser();
    const back = await b.signIn();
    const cookies = back.headers.getSetCookie();
    expect(cookies.length).toBeGreaterThan(0);
    for (const c of cookies) expect(c).toMatch(/^__Secure-.*HttpOnly/i);
    for (const c of cookies) expect(c).toMatch(/SameSite=Lax/i);
    expect(cookies.join()).not.toContain("account_data");
  });

  it("serves nothing else of Better Auth", async () => {
    const b = new Browser();
    await b.signIn();
    expect(await status(b, "/api/auth/get-session")).toBe(404);
    expect((await b.send("POST", "/api/auth/update-user", { name: "x" })).status).toBe(404);
    expect((await b.send("POST", "/api/auth/sign-up/email", {})).status).toBe(404);
  });

  it.each(Object.keys(full()) as (keyof AdminEnv)[])("lets nobody in without %s", async (name) => {
    const b = new Browser();
    await b.signIn();
    b.env = { ...full(), [name]: undefined };
    expect(await status(b)).toBe(503);
    b.env = { ...full(), [name]: "" };
    expect(await status(b)).toBe(503);
  });
});

describe("passing requests to the admin API", () => {
  const signedIn = async () => {
    const b = new Browser();
    await b.signIn();
    return b;
  };

  it("adds the key, which never reaches the browser", async () => {
    const b = await signedIn();
    const res = await b.send("GET", "/api/usage?days=7&by=feature");
    expect(b.passed).toEqual([
      {
        method: "GET",
        url: "https://push.example/admin/v1/usage?days=7&by=feature",
        authorization: `Bearer ${KEY}`,
        body: undefined,
      },
    ]);
    expect(await res.text()).toBe('{"ok":true}');
    expect(JSON.stringify([...res.headers])).not.toContain(KEY);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("passes a switch on with its body", async () => {
    const b = await signedIn();
    await b.send("PUT", "/api/flags/parking?preview=true", { value: false });
    expect(b.passed).toMatchObject([
      { method: "PUT", url: "https://push.example/admin/v1/flags/parking?preview=true", body: '{"value":false}' },
    ]);
  });

  it("passes on asking for the stores to be read", async () => {
    const b = await signedIn();
    expect((await b.send("POST", "/api/stores")).status).toBe(200);
    expect(b.passed).toMatchObject([
      { method: "POST", url: "https://push.example/admin/v1/stores", authorization: `Bearer ${KEY}`, body: undefined },
    ]);
  });

  it("passes nothing for someone who isn't signed in", async () => {
    const b = new Browser();
    expect((await b.send("PUT", "/api/flags/parking", { value: false })).status).toBe(401);
    expect(await status(b, "/api/flags")).toBe(401);
    expect(b.passed).toEqual([]);
  });

  it("refuses a write from another site", async () => {
    const b = await signedIn();
    for (const Origin of ["https://evil.example", "null", ""])
      expect((await b.send("PUT", "/api/flags/parking", { value: false }, { Origin })).status).toBe(403);
    expect(b.passed).toEqual([]);
  });

  it.each([
    ["PUT", "/api/regions/sfbay/advisories/wb-out"],
    ["DELETE", "/api/regions/sfbay/advisories/wb-out"],
    ["DELETE", "/api/flags/parking"],
    ["GET", "/api/regions/sfbay%2F..%2Fx/status"],
    ["GET", "/api/anything"],
  ])("doesn't pass %s %s", async (method, path) => {
    const b = await signedIn();
    expect((await b.send(method, path)).status).toBe(404);
    expect(b.passed).toEqual([]);
  });

  it("keeps the API's own refusals, except the ones about this site's key", async () => {
    const b = await signedIn();
    const error = { error: { code: "bad_request", message: "value must be true, false or null" } };
    b.api = () => Response.json(error, { status: 400 });
    const res = await b.send("PUT", "/api/flags/parking", { value: 3 });
    expect([res.status, await res.json()]).toEqual([400, error]);
    b.api = () => Response.json({}, { status: 401 });
    expect(await status(b, "/api/flags")).toBe(502);
    b.api = () => Response.json({ error: { code: "not_found", message: "not kept here" } }, { status: 404 });
    expect(await status(b, "/api/usage")).toBe(404);
    b.api = () => new Response("<html>");
    expect(await status(b, "/api/flags")).toBe(502);
  });
});

describe("wrangler.admin.jsonc", () => {
  type Config = Record<string, unknown> & { env: Record<string, Record<string, unknown>> };
  const config = JSON.parse(
    readFileSync(new URL("../../wrangler.admin.jsonc", import.meta.url), "utf8")
      .replace(/^\s*\/\/.*$/gm, "")
      .replace(/,(\s*[}\]])/g, "$1"),
  ) as Config;

  it("binds nothing of the service: everything goes through the admin API", () => {
    const plain = ["$schema", "name", "main", "compatibility_date", "compatibility_flags", "assets", "observability"];
    const allowed = new Set([...plain, "vars", "env", "workers_dev", "preview_urls", "routes"]);
    for (const c of [config, ...Object.values(config.env)])
      expect(Object.keys(c).filter((k) => !allowed.has(k))).toEqual([]);
  });

  it("names no secret among its vars", () => {
    for (const c of [config, ...Object.values(config.env)])
      expect(Object.keys(c.vars ?? {}).filter((k) => k !== "SITE_URL" && k !== "ADMIN_API")).toEqual([]);
  });
});
