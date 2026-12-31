// Shared by the beta scripts (beta-send-update.mjs,
// beta-retry-welcomes.mjs): read the list from the production D1 with
// wrangler, and send one message to one person through the Cloudflare Email
// Sending REST API. Nothing here runs at build time or in the Worker.
// Runbook: docs/marketing/beta-signup.md.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { DEFAULT_FROM, FROM_NAME, TOKEN_RE } from "../worker/message.ts";

/** web/, where wrangler.site.jsonc lives. */
export const WEB_DIR = fileURLToPath(new URL("../../", import.meta.url));
export const DATABASE = "whenboat-beta";

/**
 * Runs one SQL statement on the production list (`wrangler d1 execute
 * whenboat-beta --remote --json`) and returns its rows.
 * @param {string} sql
 * @param {{ exec?: (cmd: string, args: string[]) => string }} [io]
 * @returns {Record<string, unknown>[]}
 */
export function d1(sql, io = {}) {
  const exec =
    io.exec ??
    ((cmd, args) => execFileSync(cmd, args, { cwd: WEB_DIR, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }));
  const out = exec("npx", [
    "wrangler",
    "d1",
    "execute",
    DATABASE,
    "--remote",
    "--json",
    "--env",
    "production",
    "-c",
    "wrangler.site.jsonc",
    "--command",
    sql,
  ]);
  /** @type {unknown} */
  const parsed = JSON.parse(out);
  const first = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!first || typeof first !== "object" || !("results" in first) || !Array.isArray(first.results))
    throw new Error("unexpected wrangler d1 output");
  return /** @type {Record<string, unknown>[]} */ (first.results);
}

/** A row's unsubscribe token, checked before it goes anywhere near SQL or a URL. */
export function tokenOf(/** @type {Record<string, unknown>} */ row) {
  const t = row.unsubscribe_token;
  if (typeof t !== "string" || !TOKEN_RE.test(t)) throw new Error("row with a malformed unsubscribe token");
  return t;
}

/** user@example.com → u***@example.com, for the terminal. */
export const mask = (/** @type {string} */ email) => email.replace(/^(.).*(@.*)$/, "$1***$2");

/**
 * The credentials, from the environment only (never from git):
 * CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_EMAIL_TOKEN (an API token with the
 * "Email Sending Write" permission). The sender comes from BETA_FROM and
 * BETA_REPLY_TO when set, else the Worker's defaults.
 * @param {Record<string, string | undefined>} env
 */
export function restConfig(env) {
  const accountId = env.CLOUDFLARE_ACCOUNT_ID ?? "";
  const token = env.CLOUDFLARE_EMAIL_TOKEN ?? "";
  if (!accountId || !token)
    throw new Error("--send needs CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_EMAIL_TOKEN in the environment");
  return {
    accountId,
    token,
    from: env.BETA_FROM || DEFAULT_FROM,
    replyTo: env.BETA_REPLY_TO || "hello@whenboat.com",
  };
}

/**
 * The REST body for one message to one person (never a shared To or BCC).
 * REST addresses are `{ address, name }` and the reply-to field is `reply_to`.
 * @param {{ from: string, replyTo?: string }} sender
 * @param {string} to
 * @param {{ subject: string, text: string, html: string, headers: Record<string, string> }} message
 */
export function restBody(sender, to, message) {
  return {
    from: { address: sender.from, name: FROM_NAME },
    to: [to],
    subject: message.subject,
    text: message.text,
    html: message.html,
    ...(sender.replyTo ? { reply_to: sender.replyTo } : {}),
    headers: message.headers,
  };
}

/**
 * Sends one message: POST /accounts/{id}/email/sending/send. Returns null on
 * success, else a short reason (the API's error codes, or "network error";
 * never the address). Never throws.
 * @param {{ accountId: string, token: string }} cfg
 * @param {ReturnType<typeof restBody>} body
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<string | null>}
 */
export async function restSend(cfg, body, fetchImpl = fetch) {
  /** @type {Response} */
  let res;
  try {
    res = await fetchImpl(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfg.accountId)}/email/sending/send`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
  } catch {
    // A network failure is one failed send, not the end of the run.
    return "network error";
  }
  /** @type {{ success?: boolean, errors?: { code?: unknown, message?: unknown }[] } | null} */
  const out = await res.json().catch(() => null);
  if (res.ok && out?.success) return null;
  const codes = (out?.errors ?? []).map((e) => String(e.code ?? "?")).join(",");
  return `HTTP ${res.status}${codes ? ` (${codes})` : ""}`;
}

/** The longest pause a Node timer keeps, in milliseconds: it runs a longer one after 1 ms. */
export const MAX_DELAY_MS = 2 ** 31 - 1;

/**
 * An option's value as a whole number from `min` to `max` (a safe integer
 * when not given), or an error that names the option.
 * @param {string} name
 * @param {string} value
 * @param {number} min
 * @param {number} [max]
 */
export function wholeNumber(name, value, min, max = Number.MAX_SAFE_INTEGER) {
  const n = Number(value);
  if (!/^\d+$/.test(value) || n < min) throw new Error(`--${name} must be a whole number, at least ${min}`);
  if (n > max) throw new Error(`--${name} must be at most ${max}`);
  return n;
}

export const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
