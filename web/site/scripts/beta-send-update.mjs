#!/usr/bin/env node
// The rare beta update: one email to each person on the list who
// ticked "Email me occasional updates" and hasn't unsubscribed. One message
// per person (never a shared To or BCC), each with their own unsubscribe link
// and List-Unsubscribe + List-Unsubscribe-Post headers, sent slowly through
// the Cloudflare Email Sending REST API.
//
// Dry run by default: prints how many people it would reach and the first
// message, sends nothing. Run from web/:
//
//   node site/scripts/beta-send-update.mjs --subject "Android beta" --text update.txt [--html update.html]
//   node site/scripts/beta-send-update.mjs --subject "Android beta" --text update.txt --send
//
// --send reads CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_EMAIL_TOKEN from the
// environment; set the token without echoing it (see the runbook).
//
// Options: --delay-ms N between messages (default 1000), --limit N (the first
// N people only, oldest first). Cloudflare says Email Service is for
// transactional mail: keep updates rare and only to people who asked.
// Runbook: docs/marketing/beta-signup.md.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { unsubscribeUrl, updateMessage, DEFAULT_SITE_URL } from "../worker/message.ts";
import { MAX_DELAY_MS, d1, mask, restBody, restConfig, restSend, sleep, tokenOf, wholeNumber } from "./beta-lib.mjs";

/** Everyone who asked for updates and is still subscribed, oldest first. */
export const UPDATE_SQL =
  "SELECT email, unsubscribe_token FROM signups WHERE updates = 1 AND unsubscribed_at IS NULL ORDER BY created_at";

/**
 * @param {string[]} argv
 * @param {{
 *   exec?: (cmd: string, args: string[]) => string,
 *   fetch?: typeof fetch,
 *   env?: Record<string, string | undefined>,
 *   read?: (path: string) => string,
 *   log?: (line: string) => void,
 *   wait?: (ms: number) => Promise<unknown>,
 * }} [io]
 * @returns {Promise<{ recipients: number, sent: number, failed: number }>}
 */
export async function run(argv, io = {}) {
  const log = io.log ?? console.log;
  const read = io.read ?? ((p) => readFileSync(p, "utf8"));
  const env = io.env ?? process.env;
  const { values: args } = parseArgs({
    args: argv,
    options: {
      subject: { type: "string" },
      text: { type: "string" },
      html: { type: "string" },
      limit: { type: "string" },
      "delay-ms": { type: "string" },
      send: { type: "boolean" },
    },
  });
  const subject = args.subject?.trim() ?? "";
  if (!subject || args.text === undefined)
    throw new Error('usage: beta-send-update.mjs --subject "…" --text update.txt [--html update.html] [--send]');
  const limit = args.limit === undefined ? Infinity : wholeNumber("limit", args.limit, 1);
  const delay = args["delay-ms"] === undefined ? 1000 : wholeNumber("delay-ms", args["delay-ms"], 0, MAX_DELAY_MS);
  const text = read(args.text);
  const html = args.html === undefined ? undefined : read(args.html);
  const siteUrl = env.SITE_URL || DEFAULT_SITE_URL;
  const cfg = args.send ? restConfig(env) : null;

  const rows = d1(UPDATE_SQL, { exec: io.exec }).slice(0, limit);
  const people = rows.map((r) => ({ email: String(r.email), token: tokenOf(r) }));
  log(`${people.length} ${people.length === 1 ? "person" : "people"} asked for updates and are subscribed.`);
  const messageFor = (/** @type {{ token: string }} */ p) =>
    updateMessage({ subject, text, html, unsubscribeUrl: unsubscribeUrl(siteUrl, p.token) });

  if (!cfg) {
    const first = people[0];
    if (first) {
      const m = messageFor(first);
      log(
        `\nTo: ${mask(first.email)}\nSubject: ${m.subject}\n${Object.entries(m.headers)
          .map(([k, v]) => `${k}: ${v}`)
          .join("\n")}\n\n${m.text}`,
      );
    }
    log("Dry run: nothing sent. Add --send to send.");
    return { recipients: people.length, sent: 0, failed: 0 };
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
    } else sent++;
  }
  log(`Sent ${sent}, failed ${failed}.`);
  return { recipients: people.length, sent, failed };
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
