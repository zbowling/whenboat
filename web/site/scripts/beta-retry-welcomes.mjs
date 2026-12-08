#!/usr/bin/env node
// Sends the welcome (the TestFlight links) to everyone on the beta list who
// never got it: welcome_sent_at IS NULL, not unsubscribed. That happens when
// the Worker's send failed or the email binding wasn't set up yet; the
// sign-up is stored either way. One message per person through the
// Cloudflare Email Sending REST API, then welcome_sent_at is set for each
// one that went out.
//
// Dry run by default. Run from web/:
//
//   node site/scripts/beta-retry-welcomes.mjs
//   CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_EMAIL_TOKEN=… node site/scripts/beta-retry-welcomes.mjs --send
//
// Options: --delay-ms N between messages (default 1000), --limit N.
// Runbook: docs/marketing/beta-signup.md.
import { pathToFileURL } from "node:url";
import { systemNow } from "../worker/clock.ts";
import { DEFAULT_SITE_URL, TOKEN_RE, parsePlatforms, unsubscribeUrl, welcomeMessage } from "../worker/message.ts";
import { d1, mask, parseArgs, restBody, restConfig, restSend, sleep, tokenOf } from "./beta-lib.mjs";

/** Everyone still waiting for their welcome, oldest first. */
export const PENDING_SQL =
  "SELECT email, platforms, updates, unsubscribe_token FROM signups WHERE welcome_sent_at IS NULL AND unsubscribed_at IS NULL ORDER BY created_at";

/** Marks one welcome sent. The token is checked as 32 hex digits and the time is an ISO string. */
export const markSentSql = (/** @type {string} */ token, /** @type {string} */ iso) => {
  if (!TOKEN_RE.test(token)) throw new Error("bad token");
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(iso)) throw new Error("bad time");
  return `UPDATE signups SET welcome_sent_at = '${iso}' WHERE unsubscribe_token = '${token}' AND welcome_sent_at IS NULL`;
};

/**
 * @param {string[]} argv
 * @param {{
 *   exec?: (cmd: string, args: string[]) => string,
 *   fetch?: typeof fetch,
 *   env?: Record<string, string | undefined>,
 *   log?: (line: string) => void,
 *   wait?: (ms: number) => Promise<unknown>,
 *   now?: () => Date,
 * }} [io]
 * @returns {Promise<{ pending: number, sent: number, failed: number }>}
 */
export async function run(argv, io = {}) {
  const log = io.log ?? console.log;
  const env = io.env ?? process.env;
  const now = io.now ?? systemNow;
  const args = parseArgs(argv);
  const send = args.send === true;
  const delay = Number(args["delay-ms"] ?? 1000);
  const limit = args.limit === undefined ? Infinity : Number(args.limit);
  const siteUrl = env.SITE_URL || DEFAULT_SITE_URL;
  const cfg = send ? restConfig(env) : null;

  const rows = d1(PENDING_SQL, { exec: io.exec }).slice(0, limit);
  const people = rows.map((r) => ({
    email: String(r.email),
    token: tokenOf(r),
    platforms: parsePlatforms(typeof r.platforms === "string" ? r.platforms : ""),
    updates: Number(r.updates) === 1,
  }));
  log(`${people.length} ${people.length === 1 ? "person is" : "people are"} waiting for the welcome.`);
  const messageFor = (/** @type {(typeof people)[number]} */ p) =>
    welcomeMessage({ platforms: p.platforms, updates: p.updates, unsubscribeUrl: unsubscribeUrl(siteUrl, p.token) });

  if (!cfg) {
    for (const p of people) log(`  ${mask(p.email)}`);
    log("Dry run: nothing sent. Add --send to send.");
    return { pending: people.length, sent: 0, failed: 0 };
  }

  let sent = 0;
  let failed = 0;
  const wait = io.wait ?? sleep;
  for (const [i, p] of people.entries()) {
    if (i > 0) await wait(delay);
    const problem = await restSend(cfg, restBody(cfg, p.email, messageFor(p)), io.fetch);
    if (problem) {
      failed++;
      log(`not sent to ${mask(p.email)}: ${problem}`);
      continue;
    }
    d1(markSentSql(p.token, now().toISOString()), { exec: io.exec });
    sent++;
  }
  log(`Sent ${sent}, failed ${failed}.`);
  return { pending: people.length, sent, failed };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run(process.argv.slice(2)).then(
    (r) => process.exit(r.failed ? 1 : 0),
    (e) => {
      console.error(e instanceof Error ? e.message : e);
      process.exit(2);
    },
  );
}
