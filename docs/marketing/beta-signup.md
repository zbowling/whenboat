# Private beta sign-up (whenboat.com)

whenboat.com collects emails for the beta, stores them in D1, sends each
person the TestFlight links with Cloudflare Email Service, and can email
them about updates. It is deliberately simple. There is no third-party
email provider and no third-party list: D1 is the list.

Steps 2 and 3 of the [owner steps](#owner-steps) have run (the D1
migration and the deploys). Whether step 1 has run and a real welcome
email arrives isn't recorded; Email Sending is an open beta product.

## What is built

| Piece | Where |
|---|---|
| The "Get new versions first." section with the form (`#beta`), reached from the FAQ's apps answer. The hero, the Woodstock card and Woodstock's section link the stores instead (`web/site/components/StoreBadges.astro`, [site.md](site.md#store-links)); the section is the beta for upcoming versions: TestFlight stays open, and Android's beta (Play closed testing) isn't open to the list, so the page says to tick Android and updates to hear when | `web/site/views/Home.astro` (`#beta`, on `/` and each language's home; its words are `beta.*` in `web/site/i18n/strings/<lang>.ts`), styles in `web/site/styles/site.css` (`.beta-form`) |
| The form's enhancement: JSON with `fetch`; a short thanks (or the problem) in the polite live region `#beta-status`, the links in `#beta-done`, and focus moved to them | `web/site/lib/beta-form.ts` (bundled, never inline) |
| `/beta/thanks`, `/beta/try-again`, `/beta/unsubscribe` (the confirm page's shell), `/beta/unsubscribed`, and each under `/es`, `/zh-hant`, `/zh-hans`, `/tl`, `/vi` | `web/site/views/beta/*.astro`, routed by `web/site/pages/beta/` and `web/site/pages/[lang]/beta/` (all `noindex`, no canonical) |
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
  limiter's key (5 sign-ups a minute in production; an IPv6 address is
  keyed on its /64, so one network can't rotate past it), never stored or
  logged. A failed sign-up, welcome or unsubscribe logs only an error code,
  and Workers observability stays off, so it shows only in `wrangler tail`.
- **The API:** `POST /api/beta` takes the plain form
  (`application/x-www-form-urlencoded`: answered with a 303 to
  `/beta/thanks` or `/beta/try-again`) or the script's JSON (answered with
  `{ "ok": true }` or `{ "ok": false, "error": … }`). Same origin only: the
  script sends the site's `Origin`; the plain form sends `Origin: null`
  (the site's referrer policy is no-referrer), so it is accepted only with
  the browser's `Sec-Fetch-Site: same-origin`. Bodies over 4 KB are
  refused. A filled honeypot (`website`) is answered like a success and
  nothing is kept.
- **Idempotent, and never undoes a choice:** the form proves nothing about
  who typed the address, so signing up again with an address already on
  the list never clears an unsubscribe and never turns updates on
  (`updates` can only go from 1 to 0). While the address is subscribed,
  the platforms follow the new choice. The token and `created_at` never
  change, and the welcome goes again only if the last one is at least 24
  hours old and the address hasn't unsubscribed. The answer is the same
  whether or not the address was already listed. To rejoin after
  unsubscribing, or to start updates, a person emails `hello@` (owner
  steps 8 and 9).
- **The welcome** goes out after the row is stored (`ctx.waitUntil`), from
  `WhenBoat <beta@whenboat.com>`, reply-to `hello@whenboat.com`: thanks,
  both public TestFlight links ([release/testflight.md](../release/testflight.md)),
  the TestFlight app line, the Android line only for someone who chose
  Android and asked for updates, and their unsubscribe link, with
  `List-Unsubscribe` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`
  (RFC 8058). The welcome is written from the stored row, and the send is
  claimed first, so two quick sign-ups send one.
- **A daily cap:** at most 200 welcomes in any 24 hours
  (`WELCOME_DAILY_CAP` in `web/site/worker/beta.ts`). Past it, sign-ups are
  still stored and thanked the same way (so the answer reveals nothing),
  and `welcome_sent_at` stays empty: look at the list (step 4) before
  sending those with `beta-retry-welcomes.mjs` (step 5). Single opt-in plus
  a per-network limit can't stop a large proxy pool from typing strangers'
  addresses; the cap bounds what that can cost the domain and the quota.
  **If the binding is missing or the send fails, the sign-up is still
  stored**, `welcome_sent_at` stays empty and the visitor still sees the
  thanks; `beta-retry-welcomes.mjs` sends it later. The thanks page shows
  the two public links too, so nobody waits on the email.
- **Unsubscribe:** the link opens `GET /api/beta/unsubscribe?token=…`, a
  confirm page (a GET never unsubscribes, so link scanners can't); its
  button posts the token in the form body and lands on
  `/beta/unsubscribed`. A POST with the token in the query is a mail app's
  one-click (RFC 8058, urlencoded or multipart) and is answered 200
  `Unsubscribed.`. It sets `unsubscribed_at`, after which nothing is sent.
  Unknown tokens look the same as known ones.

## Owner steps

Run from `web/` with your own wrangler login. Steps 2 and 3 have run;
step 1 and a real sign-up's email haven't been checked.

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
   unsubscribed: a failed send, or past the daily cap). It goes through the
   Email Sending REST API with an API token that has the **Email Sending
   Write** permission, from your environment only. Set the token without
   echoing it, so it stays out of your shell history and the process list
   (or load it from a password-manager CLI, or a gitignored file under
   `.private/`; never a file in git):

   ```bash
   export CLOUDFLARE_ACCOUNT_ID=<your account id>
   read -rs CLOUDFLARE_EMAIL_TOKEN && export CLOUDFLARE_EMAIL_TOKEN   # paste, then Return
   node site/scripts/beta-retry-welcomes.mjs                     # dry run: who's waiting (masked)
   node site/scripts/beta-retry-welcomes.mjs --send              # sends, sets welcome_sent_at
   unset CLOUDFLARE_EMAIL_TOKEN                                  # when done
   ```

   Both runs read the list with `wrangler d1 execute --remote`. If a send
   works but marking it fails, the run goes on and prints `sent to … but
   not marked`; set that person's `welcome_sent_at` by hand (look them up
   as in step 7) before the next run, or they get it twice.
6. **Send an update** (rare, and only to people who ticked the box):

   ```bash
   node site/scripts/beta-send-update.mjs --subject "WhenBoat for Android is in the beta" \
     --text update.txt [--html update.html]                       # dry run: count + the first message
   # With the account id and token set as in step 5:
   node site/scripts/beta-send-update.mjs --subject "…" --text update.txt --send
   ```

   One message per person (never a shared To or BCC), each with that
   person's unsubscribe link and the `List-Unsubscribe` headers, about one a
   second (`--delay-ms`), and a footer saying why they get it. Failures are
   listed (masked) and the script exits 1. **Cloudflare describes Email
   Service as transactional email**, so keep updates rare, opt-in and only
   to people who asked; for anything like a newsletter, a marketing
   provider would be the right tool.
7. **Delete someone** (on request to `hello@`). Never paste a requester's
   text into SQL as it is. Look the row up first, with the address typed by
   you in lowercase and **every `'` doubled** (`o'brien@example.com` is
   written `'o''brien@example.com'`; an address can contain an
   apostrophe), then delete by the row's 32-hex `unsubscribe_token`:

   ```bash
   npx wrangler d1 execute whenboat-beta --remote -c wrangler.site.jsonc --env production \
     --command "SELECT email, unsubscribe_token FROM signups WHERE email = 'person@example.com'"
   npx wrangler d1 execute whenboat-beta --remote -c wrangler.site.jsonc --env production \
     --command "DELETE FROM signups WHERE unsubscribe_token = '0123456789abcdef0123456789abcdef'"
   ```

   To end the beta list, delete every row (`DELETE FROM signups`) or the
   database, and remove the section from the page and the privacy policy.
8. **Rejoin someone who unsubscribed** (only when they ask, from that
   address, at `hello@`): the form never does this. Find the token as in
   step 7, then clear it (they get no welcome automatically; send the
   links by hand or with step 5 after also clearing `welcome_sent_at`):

   ```bash
   npx wrangler d1 execute whenboat-beta --remote -c wrangler.site.jsonc --env production \
     --command "UPDATE signups SET unsubscribed_at = NULL WHERE unsubscribe_token = '0123456789abcdef0123456789abcdef'"
   ```
9. **Turn updates on for someone** (only when they ask, from that address):
   the same, with `SET updates = 1`.

## Changing it

- Change a binding in `wrangler.site.jsonc`, then `npm run types:site`.
- **The sender address is in two places that change together:** the
  `BETA_FROM` var and `send_email`'s `allowed_sender_addresses` in
  `wrangler.site.jsonc` (and the `BETA_FROM` you export for the owner
  scripts, if you set one). If only `BETA_FROM` changes, every welcome
  fails quietly (`E_SENDER_NOT_VERIFIED`; visitors still see thanks).
  `site/test/beta.test.ts` checks the config.
- Try the form locally with `npm run preview:site` (it applies
  `web/migrations/` to the local D1 first, then runs `wrangler dev` with the
  Worker; the email binding is simulated and sends nothing). `npm run
  dev:site` is Astro's dev server only: it has no `/api`, so the form posts
  to a 404 there.
- The words of the emails are in `web/site/worker/message.ts`, the links in
  `TESTFLIGHT` there (also used by the thanks page). The emails are English
  in every language. The page copy is in `web/site/i18n/strings/<lang>.ts`
  (one file per language, [localization.md](../localization.md)).
- **Languages:** a translated page's forms post to `/api/beta?lang=<lang>`
  and `/api/beta/unsubscribe?lang=<lang>`; the Worker reads `lang` from the
  URL only to send the 303 (and serve the confirm page) in that language
  (`langOf`, `pageIn` in `beta.ts`). It is never stored or logged, and
  anything not in `LOCALIZED` means English.
- The privacy policy's "Beta sign-up (whenboat.com)" section
  (`web/src/pages/privacy.md`) and [privacy/inventory.md](../privacy/inventory.md)
  change in the same commit as anything that changes what is stored or
  sent.

<!-- files -->

## Code that follows this page

- **Web:** [Thanks.astro](../../web/site/views/beta/Thanks.astro), [TryAgain.astro](../../web/site/views/beta/TryAgain.astro), [Unsubscribe.astro](../../web/site/views/beta/Unsubscribe.astro), [Unsubscribed.astro](../../web/site/views/beta/Unsubscribed.astro), [beta-form.ts](../../web/site/lib/beta-form.ts), [beta-lib.mjs](../../web/site/scripts/beta-lib.mjs), [beta-retry-welcomes.mjs](../../web/site/scripts/beta-retry-welcomes.mjs), [beta-send-update.mjs](../../web/site/scripts/beta-send-update.mjs), [beta.ts](../../web/site/worker/beta.ts), [clock.ts](../../web/site/worker/clock.ts), [email.ts](../../web/site/worker/email.ts), [index.ts](../../web/site/worker/index.ts), [message.ts](../../web/site/worker/message.ts), [store.ts](../../web/site/worker/store.ts), [thanks.astro](../../web/site/pages/[lang]/beta/thanks.astro), [thanks.astro](../../web/site/pages/beta/thanks.astro), [try-again.astro](../../web/site/pages/[lang]/beta/try-again.astro), [try-again.astro](../../web/site/pages/beta/try-again.astro), [unsubscribe.astro](../../web/site/pages/[lang]/beta/unsubscribe.astro), [unsubscribe.astro](../../web/site/pages/beta/unsubscribe.astro), [unsubscribed.astro](../../web/site/pages/[lang]/beta/unsubscribed.astro), [unsubscribed.astro](../../web/site/pages/beta/unsubscribed.astro)

<!-- /files -->
