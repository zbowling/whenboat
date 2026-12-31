// whenboat.com's private-beta API (docs/marketing/beta-signup.md). These are
// the only routes the site's Worker runs:
//
//   POST /api/beta                    sign up (a plain form, or JSON from the
//                                     page's script)
//   GET  /api/beta/unsubscribe?token= the confirm page (/beta/unsubscribe,
//                                     with the token filled in)
//   POST /api/beta/unsubscribe?token= unsubscribe (the page's button, or a
//                                     mail app's RFC 8058 one-click POST)
//
// Each route takes an optional `?lang=` in its URL (the localized pages'
// form actions carry it, docs/localization.md): the plain form's 303s and
// the confirm page then use that language's page. It is only ever read from
// the request's URL and never stored; anything unknown means English.
//
// Every dependency is passed in (the D1 list, the email binding, the rate
// limiter, the clock, the token source), so tests run it without a runtime.
import { sendOne, type EmailBinding, type Sender } from "./email.ts";
import { PLATFORMS, TOKEN_RE, parsePlatforms, unsubscribeUrl, welcomeMessage, type Platform } from "./message.ts";
import {
  WELCOME_EVERY_MS,
  claimWelcome,
  releaseWelcome,
  unsubscribe,
  upsertSignup,
  welcomeDue,
  welcomesSince,
  type DB,
} from "./store.ts";

/** The slice of the Workers rate-limiting binding used here. */
export interface Limiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Deps {
  db: DB;
  email?: EmailBinding | undefined;
  limiter?: Limiter | undefined;
  /** The page shell for /beta/unsubscribe, or its localized copy at `path` (from the static assets). */
  confirmPage: (path: string) => Promise<string>;
  sender: Sender;
  siteUrl: string;
  /** The clock provider: the only source of "now". */
  now: () => Date;
  /** 16 random bytes as 32 hex digits. */
  token: () => string;
  /** ctx.waitUntil: the welcome goes out after the response. */
  waitUntil: (p: Promise<unknown>) => void;
  /** At most this many welcomes in any 24 hours (default WELCOME_DAILY_CAP). */
  welcomeCap?: number | undefined;
}

/**
 * The most welcomes the Worker sends in any 24 hours. Past it, sign-ups are
 * still stored and thanked the same way, and welcome_sent_at stays empty, to be
 * reviewed and sent with beta-retry-welcomes.mjs. It keeps the
 * form from being used to mail many strangers in a day.
 */
export const WELCOME_DAILY_CAP = 200;

/** Bigger than any honest form (an address is at most 254 characters). */
export const MAX_BODY = 4096;
/** The confirm page's placeholder for the token (site/pages/beta/unsubscribe.astro). */
export const TOKEN_SLOT = "wb-token-slot";

const PAGES = {
  thanks: "/beta/thanks",
  tryAgain: "/beta/try-again",
  unsubscribed: "/beta/unsubscribed",
  unsubscribe: "/beta/unsubscribe",
};

/**
 * whenboat.com's languages other than English, as their URL prefixes
 * (/es, /zh-hant, …). The one list: site/i18n/locales.ts builds the pages
 * from it.
 */
export const LOCALIZED = ["es", "zh-hant", "zh-hans", "tl", "vi"] as const;
export type Localized = (typeof LOCALIZED)[number];

/** The request's `?lang=`, if it is one of the site's languages; null means English. */
export function langOf(url: URL): Localized | null {
  const lang = url.searchParams.get("lang");
  return LOCALIZED.find((l) => l === lang) ?? null;
}

/** A beta page in a language: /beta/thanks, or /es/beta/thanks. */
export const pageIn = (path: string, lang: Localized | null) => (lang ? `/${lang}${path}` : path);

/** The site's CSP (site/public/_headers), for the one HTML page the Worker serves. */
export const PAGE_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; media-src 'self'; manifest-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'";
const BASE_HEADERS = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "X-Robots-Tag": "noindex",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Permissions-Policy": "geolocation=(), camera=(), microphone=(), payment=(), usb=(), bluetooth=(), serial=(), hid=()",
};

const json = (status: number, body: unknown, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...BASE_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
      ...extra,
    },
  });
const text = (status: number, body: string, extra: Record<string, string> = {}) =>
  new Response(body, {
    status,
    headers: {
      ...BASE_HEADERS,
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
      ...extra,
    },
  });
const seeOther = (url: URL, path: string) =>
  new Response(null, { status: 303, headers: { ...BASE_HEADERS, Location: new URL(path, url).toString() } });

/**
 * A plausible address, normalized: trimmed and lowercased, at most 254
 * characters, one @, a local part of at most 64, a dotted domain, no spaces
 * or angle brackets. Null if it isn't one.
 */
export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  if (email.length > 254) return null;
  const m = /^([^\s@<>()[\]\\,;:"]+)@([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+)$/.exec(
    email,
  );
  if (!m) return null;
  const [, local = "", domain = ""] = m;
  if (local.length > 64 || local.startsWith(".") || local.endsWith(".") || local.includes("..")) return null;
  if (!/[a-z]/.test(domain.slice(domain.lastIndexOf(".") + 1))) return null;
  return email;
}

export interface SignupInput {
  email: unknown;
  platforms: Platform[];
  updates: boolean;
  /** The honeypot: a field people never see. */
  trap: string;
}

const truthy = (v: unknown) => v === true || v === "1" || v === "on" || v === "true";
const platformsOf = (values: unknown[]): Platform[] => PLATFORMS.filter((p) => values.some((v) => v === p));

/** Reads the form's fields from urlencoded (the no-JS form) or JSON (the page's script). */
export function parseSignup(body: string, contentType: string): SignupInput | null {
  if (contentType.startsWith("application/x-www-form-urlencoded")) {
    const f = new URLSearchParams(body);
    return {
      email: f.get("email"),
      platforms: platformsOf(f.getAll("platform")),
      updates: truthy(f.get("updates")),
      trap: f.get("website") ?? "",
    };
  }
  if (contentType.startsWith("application/json")) {
    let o: unknown;
    try {
      o = JSON.parse(body);
    } catch {
      return null;
    }
    if (typeof o !== "object" || o === null || Array.isArray(o)) return null;
    const r = o as Record<string, unknown>;
    return {
      email: r.email,
      platforms: platformsOf(Array.isArray(r.platforms) ? r.platforms : []),
      updates: truthy(r.updates),
      trap: typeof r.website === "string" ? r.website : "",
    };
  }
  return null;
}

/** Reads at most `limit` bytes of the body; null if it is longer. */
async function readCapped(request: Request, limit: number): Promise<string | null> {
  const declared = Number(request.headers.get("Content-Length") ?? "0");
  if (declared > limit) return null;
  if (!request.body) return "";
  const reader = (request.body as ReadableStream<Uint8Array>).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

/**
 * Same origin only. The page's script (fetch) sends this site's Origin. The
 * plain form sends `Origin: null`, because the site's referrer policy is
 * no-referrer (the Fetch standard serializes the origin of a no-cors POST as
 * null then), so for it the browser's own Sec-Fetch-Site must say
 * same-origin. Anything else, or neither header, is refused.
 */
export function sameOrigin(request: Request, url: URL): boolean {
  const origin = request.headers.get("Origin");
  if (origin === url.origin) return true;
  if (origin !== null && origin !== "null") return false;
  return request.headers.get("Sec-Fetch-Site") === "same-origin";
}

/**
 * The rate limiter's key for a visitor: an IPv4 address as it is, an IPv6
 * address cut to its /64 (one home or phone network can hold a whole /64, so
 * the full address would let it rotate freely). Used only as the key, never
 * stored or logged.
 */
export function limiterKey(ip: string | null): string {
  const raw = (ip ?? "").trim().toLowerCase();
  if (!raw.includes(":")) return raw || "unknown";
  // An IPv4-mapped address (::ffff:203.0.113.7) is keyed on its IPv4 part.
  const v4 = /(\d{1,3}(?:\.\d{1,3}){3})$/.exec(raw);
  if (v4?.[1]) return v4[1];
  const [head = "", tail] = raw.split("::", 2);
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups =
    tail === undefined
      ? left
      : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  const prefix = groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "") || "0");
  while (prefix.length < 4) prefix.push("0");
  return `${prefix.join(":")}::/64`;
}

/**
 * What a failure's log line may say: the SQLite code in the error's text,
 * else "error". Never the text itself, which can quote an address or a token.
 */
const codeOf = (e: unknown) => /\bSQLITE_[A-Z_]+\b/.exec(e instanceof Error ? e.message : "")?.[0] ?? "error";

/** POST /api/beta. The answer never says whether the address was already on the list. */
export async function handleSignup(request: Request, deps: Deps): Promise<Response> {
  const url = new URL(request.url);
  const lang = langOf(url);
  if (request.method !== "POST") return text(405, "Method not allowed", { Allow: "POST" });
  const contentType = (request.headers.get("Content-Type") ?? "").toLowerCase();
  const wantsJson = contentType.startsWith("application/json");
  const fail = (status: number, error: string) =>
    wantsJson ? json(status, { ok: false, error }) : seeOther(url, pageIn(PAGES.tryAgain, lang));

  if (!sameOrigin(request, url)) return text(403, "Forbidden");

  // The visitor's IP is the limiter's key and nothing else: never stored or logged.
  if (deps.limiter) {
    const { success } = await deps.limiter.limit({ key: limiterKey(request.headers.get("CF-Connecting-IP")) });
    if (!success) return fail(429, "rate");
  }

  const body = await readCapped(request, MAX_BODY);
  if (body === null) return fail(413, "size");
  const input = parseSignup(body, contentType);
  if (!input) return fail(415, "format");

  const done = () => (wantsJson ? json(200, { ok: true }) : seeOther(url, pageIn(PAGES.thanks, lang)));
  // A bot filled the field people never see: answer as if it worked, keep nothing.
  if (input.trap.trim() !== "") return done();

  const email = normalizeEmail(input.email);
  if (!email) return fail(400, "email");

  const now = deps.now();
  const nowIso = now.toISOString();
  let stored;
  try {
    stored = await upsertSignup(deps.db, {
      email,
      platforms: input.platforms,
      updates: input.updates,
      token: deps.token(),
      now: nowIso,
    });
  } catch (e) {
    console.warn(`beta sign-up not stored: ${codeOf(e)}`);
    return fail(503, "unavailable");
  }

  // Never to someone who unsubscribed (a repeat sign-up doesn't undo that).
  if (!stored.unsubscribed && welcomeDue(stored.welcomeSentAt, now.getTime())) {
    const { token, welcomeSentAt: previous } = stored;
    const cap = deps.welcomeCap ?? WELCOME_DAILY_CAP;
    deps.waitUntil(
      (async () => {
        const dayAgo = new Date(now.getTime() - WELCOME_EVERY_MS).toISOString();
        if ((await welcomesSince(deps.db, dayAgo)) >= cap) return;
        if (!(await claimWelcome(deps.db, email, previous, nowIso))) return;
        // Written from the stored row: its choices, not this request's.
        const message = welcomeMessage({
          platforms: parsePlatforms(stored.platforms),
          updates: stored.updates,
          unsubscribeUrl: unsubscribeUrl(deps.siteUrl, token),
        });
        if (!(await sendOne(deps.email, deps.sender, email, message)))
          await releaseWelcome(deps.db, email, previous, nowIso);
      })().catch((e: unknown) => {
        console.warn(`beta welcome not finished: ${codeOf(e)}`);
      }),
    );
  }
  return done();
}

/** GET shows the confirm page; POST unsubscribes (the page's button, or RFC 8058 one-click). */
export async function handleUnsubscribe(request: Request, deps: Deps): Promise<Response> {
  const url = new URL(request.url);
  const queryToken = url.searchParams.get("token") ?? "";
  const lang = langOf(url);

  if (request.method === "GET" || request.method === "HEAD") {
    if (!TOKEN_RE.test(queryToken)) return incomplete();
    const page = await deps.confirmPage(pageIn(PAGES.unsubscribe, lang));
    if (!page.includes(TOKEN_SLOT)) return text(500, "Unsubscribe page missing");
    return new Response(request.method === "HEAD" ? null : page.replaceAll(TOKEN_SLOT, queryToken), {
      status: 200,
      headers: { ...BASE_HEADERS, "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": PAGE_CSP },
    });
  }
  if (request.method !== "POST") return text(405, "Method not allowed", { Allow: "GET, POST" });

  // No Origin check here: a mail app's one-click POST comes from its own servers.
  // The 128-bit token is the only proof, and it can't be guessed.
  // Two callers: the List-Unsubscribe address carries the token in the query
  // (a mail app's RFC 8058 POST, whose body may be urlencoded or
  // multipart/form-data); the confirm page's button sends it in the form body.
  const oneClick = TOKEN_RE.test(queryToken);
  let token = queryToken;
  if (!oneClick) {
    const body = (await readCapped(request, MAX_BODY)) ?? "";
    token = new URLSearchParams(body).get("token") ?? "";
  }
  if (!TOKEN_RE.test(token)) return incomplete();
  try {
    await unsubscribe(deps.db, token, deps.now().toISOString());
  } catch (e) {
    console.warn(`beta unsubscribe not stored: ${codeOf(e)}`);
    return text(503, "Something went wrong. Try again in a minute, or email hello@whenboat.com.");
  }
  // RFC 8058: the mail app reads only the status, so it gets a 200, never a redirect.
  if (oneClick) return text(200, "Unsubscribed.");
  return seeOther(url, pageIn(PAGES.unsubscribed, lang));
}

const incomplete = () =>
  text(
    400,
    "This unsubscribe link is incomplete. Use the link in your email, or email hello@whenboat.com and we'll take you off the list.",
  );

/** Routes /api/* (the only paths that reach the Worker). */
export async function route(request: Request, deps: Deps): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname === "/api/beta") return handleSignup(request, deps);
  if (pathname === "/api/beta/unsubscribe") return handleUnsubscribe(request, deps);
  return text(404, "Not found");
}

/** 16 random bytes as hex: the unsubscribe token. */
export function randomToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}
