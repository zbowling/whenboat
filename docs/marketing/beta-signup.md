# Private beta sign-up (whenboat.com)

> **Status (2026-12-07): built, not deployed.** Nothing here is live until
> the owner runs the steps below. The sending side (Cloudflare Email
> Service, Email Sending) is an open beta product and is **UNVERIFIED** on
> this account: no real email has been sent.

The owner's request (2026-12-07): say on the marketing site that there is a
private beta, collect emails for early access, store them in D1, send each
person the TestFlight links with Cloudflare's email service, and be able to
email them about updates later. Kept simple because it is temporary. The
owner chose Cloudflare Email Service over Resend ("costs too much"), so there
is no third-party email provider and no third-party list: D1 is the list.

## What is built

| Piece | Where |
|---|---|
| "iPhone, iPad and Mac: private beta. Get early access" next to the hero's button; the "Get early access." section with the form; the FAQ line; Woodstock's "In private beta on iPhone and iPad." | `web/site/pages/index.astro` (`#beta`), styles in `web/site/styles/site.css` (`.beta-form`) |
| The form's enhancement: JSON with `fetch`, thanks in place in the polite live region `#beta-status` | `web/site/lib/beta-form.ts` (bundled, never inline) |
| `/beta/thanks`, `/beta/try-again`, `/beta/unsubscribe` (the confirm page's shell), `/beta/unsubscribed` | `web/site/pages/beta/*.astro` (all `noindex`, no canonical) |
| The Worker, only for `/api/*` (`assets.run_worker_first`) | `web/site/worker/` (`index.ts` wiring, `beta.ts` routes and rules, `store.ts` D1, `email.ts` the only sender, `message.ts` the emails, `clock.ts` the clock) |
| The table | `web/migrations/0001_beta_signups.sql` |
| Bindings | `web/wrangler.site.jsonc`: `BETA_DB` (D1), `EMAIL` (`send_email`), `BETA_LIMIT` (rate limiting), `ASSETS`, vars `SITE_URL`, `BETA_FROM`, `BETA_REPLY_TO`. Types: `npm run types:site` writes `web/site/worker/worker-configuration.d.ts` |
| Owner scripts | `web/site/scripts/beta-retry-welcomes.mjs`, `web/site/scripts/beta-send-update.mjs` (shared code in `beta-lib.mjs`) |
| Tests | `web/site/test/beta.test.ts`, `beta-scripts.test.ts` (Node's SQLite with the real migration, fake email binding, fake wrangler and fetch); `web/site/e2e/beta.spec.ts` (the form with and without JavaScript, the real Worker on a local D1 under `wrangler dev`, unsubscribe, axe) |

### The rules

- **Stored, and nothing else:** `email` (trimmed, lowercased, checked, at
  most 254 characters), `created_at`, `platforms` (a subset of
  `iphone,mac,android`), `updates` (the box starts unticked), a random
  128-bit `unsubscribe_token`, `welcome_sent_at`, `unsubscribed_at`. No IP,
  user agent, referrer or location. The visitor's IP is only the rate
  limiter's key (5 sign-ups a minute in production), never stored or
  logged. Workers observability stays off.
- **The API:** `POST /api/beta` takes the plain form
  (`application/x-www-form-urlencoded`: answered with a 303 to
  `/beta/thanks` or `/beta/try-again`) or the script's JSON (answered with
  `{ "ok": true }` or `{ "ok": false, "error": … }`). Same origin only: the
  script sends the site's `Origin`; the plain form sends `Origin: null`
  (the site's referrer policy is no-referrer), so it is accepted only with
  the browser's `Sec-Fetch-Site: same-origin`. Bodies over 4 KB are
  refused. A filled honeypot (`website`) is answered like a success and
  nothing is kept.
- **Idempotent:** signing up again with the same address updates the
  platforms and the updates choice, clears an earlier unsubscribe (they
  asked again), keeps the token and `created_at`, and sends the welcome
  again only if the last one is at least 24 hours old. The answer is the
  same whether or not the address was already listed.
- **The welcome** goes out after the row is stored (`ctx.waitUntil`), from
  `WhenBoat <beta@whenboat.com>`, reply-to `hello@whenboat.com`: thanks,
  both public TestFlight links ([release/testflight.md](../release/testflight.md)),
  the TestFlight app line, the Android line only for someone who chose
  Android and asked for updates, and their unsubscribe link, with
  `List-Unsubscribe` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`
  (RFC 8058). The send is claimed first, so two quick sign-ups send one.
  **If the binding is missing or the send fails, the sign-up is still
  stored**, `welcome_sent_at` stays empty and the visitor still sees the
  thanks; `beta-retry-welcomes.mjs` sends it later. The thanks page shows
  the two public links too, so nobody waits on the email.
- **Unsubscribe:** the link opens `GET /api/beta/unsubscribe?token=…`, a
  confirm page (a GET never unsubscribes, so link scanners can't); its
  button posts; a mail app's one-click POST to the same address is
  answered 200. It sets `unsubscribed_at`, after which nothing is sent.
  Unknown tokens look the same as known ones.

## Owner steps

Run from `web/` with your own wrangler login. None of these have been run.

1. **Enable sending for the domain** (Email Sending, open beta):

   ```bash
   npx wrangler email sending enable whenboat.com
   npx wrangler email sending dns --help    # then check the records it lists
   npx wrangler email sending settings whenboat.com
   ```

   The zone already uses **Email Routing** for inbound mail (`hello@`
   forwards to you). Cloudflare's docs say the two are managed separately
   and don't conflict: sending adds its own records on the `cf-bounce`
   subdomain (MX, SPF `cf-bounce.whenboat.com`, DKIM
   `cf-bounce._domainkey`), separate from Routing's apex MX, SPF and
   `cf2024-1._domainkey`, and a DMARC record only if there is none.
   Removing one service doesn't affect the other. Check the DNS page after
   enabling. Sending to any address needs the **Workers Paid** plan; on the
   Free plan only verified destination addresses receive mail.
   New accounts start with a small daily quota that grows with good
   sending.

   `beta@whenboat.com` is only the sender. Replies go to `hello@` (the
   `BETA_REPLY_TO` var). Add a Routing rule for `beta@` too if you want
   mail sent to it to arrive.
2. **Create the table** on the production database (already created,
   `whenboat-beta`):

   ```bash
   npx wrangler d1 migrations apply whenboat-beta --remote -c wrangler.site.jsonc --env production
   ```
3. **Deploy the site** (the same command as before; the Worker script now
   ships with it):

   ```bash
   npm run build:site && npx wrangler deploy -c wrangler.site.jsonc --env production
   ```

   Then sign up once with your own address and check the email, its
   unsubscribe link and the headers. If no email arrives, the row is still
   there with an empty `welcome_sent_at` (step 5 sends it).
4. **Look at the list** (it never leaves your terminal unless you save it):

   ```bash
   npx wrangler d1 execute whenboat-beta --remote -c wrangler.site.jsonc --env production \
     --command "SELECT email, created_at, platforms, updates, welcome_sent_at, unsubscribed_at FROM signups ORDER BY created_at"
   # As JSON, for a file you keep outside the repo:
   npx wrangler d1 execute whenboat-beta --remote -c wrangler.site.jsonc --env production --json \
     --command "SELECT * FROM signups ORDER BY created_at" > ~/whenboat-beta.json
   ```
5. **Resend pending welcomes** (rows with no `welcome_sent_at`, not
   unsubscribed). It goes through the Email Sending REST API with an API
   token that has the **Email Sending Write** permission, from your
   environment only:

   ```bash
   node site/scripts/beta-retry-welcomes.mjs                     # dry run: who's waiting (masked)
   CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_EMAIL_TOKEN=… \
     node site/scripts/beta-retry-welcomes.mjs --send            # sends, sets welcome_sent_at
   ```

   Both runs read the list with `wrangler d1 execute --remote`.
6. **Send an update** (rare, and only to people who ticked the box):

   ```bash
   node site/scripts/beta-send-update.mjs --subject "WhenBoat for Android is in the beta" \
     --text update.txt [--html update.html]                       # dry run: count + the first message
   CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_EMAIL_TOKEN=… \
     node site/scripts/beta-send-update.mjs --subject "…" --text update.txt --send
   ```

   One message per person (never a shared To or BCC), each with that
   person's unsubscribe link and the `List-Unsubscribe` headers, about one a
   second (`--delay-ms`), and a footer saying why they get it. Failures are
   listed (masked) and the script exits 1. **Cloudflare describes Email
   Service as transactional email**, so keep updates rare, opt-in and only
   to people who asked; for anything like a newsletter, a marketing
   provider would be the right tool.
7. **Delete someone** (on request to `hello@`):

   ```bash
   npx wrangler d1 execute whenboat-beta --remote -c wrangler.site.jsonc --env production \
     --command "DELETE FROM signups WHERE email = 'person@example.com'"
   ```

   Type the address in lowercase. To end the beta list, delete every row
   (`DELETE FROM signups`) or the database, and remove the section from
   the page and the privacy policy.

## Changing it

- Change a binding in `wrangler.site.jsonc`, then `npm run types:site`.
- The words of the emails are in `web/site/worker/message.ts`, the links in
  `TESTFLIGHT` there (also used by the thanks page). The page copy is in
  `index.astro` and `site/pages/beta/`.
- The privacy policy's "Beta sign-up (whenboat.com)" section
  (`web/src/pages/privacy.md`) and [privacy/inventory.md](../privacy/inventory.md)
  change in the same commit as anything that changes what is stored or
  sent.
