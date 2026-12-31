// Signs the operator in at admin.whenboat.com's /api, and passes their requests
// to the admin API (service/contracts/admin.yaml) with this site's key. It
// has no data of its own: whatever the dashboard shows, any client with a key
// can read the same way.
// Rules: docs/platforms/admin.md, "Rules".
import { createAuth, type Auth } from "./auth";

/** Vars and secrets (wrangler.admin.jsonc). Any of them may be missing. */
export interface AdminEnv {
  SITE_URL?: string;
  /** The admin API's address, such as https://push.whenboat.com. */
  ADMIN_API?: string;
  /** This site's key for it. */
  ADMIN_API_KEY?: string;
  /** Who may sign in, separated by commas. */
  ADMIN_EMAILS?: string;
  BETTER_AUTH_SECRET?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
}

/** What the dashboard may ask the admin API for. */
const PASSED: [method: string, path: RegExp][] = [
  ["GET", /^flags$/],
  ["PUT", /^flags\/[A-Za-z0-9]+$/],
  ["GET", /^usage(?:\/months)?$/],
  ["GET", /^router$/],
  ["GET", /^stores$/],
  // Reads the stores again.
  ["POST", /^stores$/],
  ["GET", /^regions\/[a-z0-9-]+\/(?:status|advisories|pushes)$/],
];

const MAX_BODY = 1024;
const TIMEOUT_MS = 10_000;
/** A POST waits while the API reads both stores. */
const POST_TIMEOUT_MS = 60_000;

const HEADERS = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const refuse = (status: number, code: string, message: string) =>
  Response.json({ error: { code, message } }, { status, headers: HEADERS });

interface Settings {
  siteUrl: string;
  api: string;
  key: string;
  auth: Auth;
}

/** Null unless every setting is there: with one missing, nobody gets in. */
function settings(env: AdminEnv): Settings | null {
  const { SITE_URL, ADMIN_API, ADMIN_API_KEY, BETTER_AUTH_SECRET, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET } = env;
  const emails = new Set(
    (env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
  if (!SITE_URL || !ADMIN_API || !ADMIN_API_KEY || !GITHUB_CLIENT_ID || !GITHUB_CLIENT_SECRET) return null;
  if (!BETTER_AUTH_SECRET || BETTER_AUTH_SECRET.length < 32 || emails.size === 0) return null;
  const auth = createAuth({
    siteUrl: SITE_URL,
    secret: BETTER_AUTH_SECRET,
    githubId: GITHUB_CLIENT_ID,
    githubSecret: GITHUB_CLIENT_SECRET,
    emails,
  });
  return { siteUrl: SITE_URL, api: ADMIN_API, key: ADMIN_API_KEY, auth };
}

/** The settings of this Worker's env, worked out once. */
let known: { env: AdminEnv; settings: Settings | null } | null = null;
function settingsOf(env: AdminEnv): Settings | null {
  if (known?.env !== env) known = { env, settings: settings(env) };
  return known.settings;
}

async function pass(request: Request, url: URL, path: string, { api, key }: Settings, fetcher: typeof fetch) {
  const body = request.method === "PUT" ? await request.text() : undefined;
  if (body !== undefined && body.length > MAX_BODY) return refuse(413, "bad_request", "that is too long");
  try {
    const answer = await fetcher(`${api}/admin/v1/${path}${url.search}`, {
      method: request.method,
      headers: {
        Authorization: `Bearer ${key}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(request.method === "POST" ? POST_TIMEOUT_MS : TIMEOUT_MS),
    });
    // The page reads a 401 as "signed out", so the API refusing this site's key is said another way.
    if (answer.status === 401) return refuse(502, "unavailable", "The admin API refused this site's key.");
    const json: unknown = await answer.json();
    return Response.json(json, { status: answer.status, headers: HEADERS });
  } catch {
    return refuse(502, "unavailable", "The admin API didn't answer.");
  }
}

export async function handle(request: Request, env: AdminEnv, fetcher: typeof fetch = fetch): Promise<Response> {
  const url = new URL(request.url);
  const s = settingsOf(env);
  if (!s) return refuse(503, "unavailable", "This dashboard isn't set up yet: one of its settings is missing.");
  // Every write comes from this site's own page.
  if (request.method !== "GET" && request.headers.get("Origin") !== s.siteUrl)
    return refuse(403, "forbidden", "Open the dashboard at its own address.");
  if (url.pathname.startsWith("/api/auth/"))
    return (await s.auth.handle(request)) ?? refuse(404, "not_found", "no such path");

  const email = await s.auth.emailOf(request);
  if (email === null) return refuse(401, "unauthorized", "Sign in first.");
  const path = url.pathname.slice("/api/".length);
  if (request.method === "GET" && path === "me") return Response.json({ email }, { headers: HEADERS });
  if (!PASSED.some(([method, p]) => method === request.method && p.test(path)))
    return refuse(404, "not_found", "no such path");
  return pass(request, url, path, s, fetcher);
}
