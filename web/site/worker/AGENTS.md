# The beta sign-up Worker

This Worker stores each beta sign-up from whenboat.com, sends the welcome and takes an unsubscribe. It runs only for
`/api/*` (`run_worker_first`), and every page stays a static file. The form's markup is in `../views/Home.astro`, and its script in
[`../lib/beta-form.ts`](../lib/beta-form.ts). Start with [`beta.ts`](beta.ts), which holds the routes, then
[`store.ts`](store.ts) and [`message.ts`](message.ts). The rules in full, and the owner's steps, are in
[beta-signup.md](../../../docs/marketing/beta-signup.md).

## What is kept

- Store only the form's fields, never an IP address, a user agent or a referrer. Log no address.
- The language in `?lang=` picks the page to answer with. It is never stored.
- The privacy policy's "Beta sign-up" section and [inventory.md](../../../docs/privacy/inventory.md) change with what is stored or
  sent.

## Sending

- A missing or failing email binding still stores the sign-up.
- A repeat sign-up never clears an unsubscribe or turns updates on, because the form proves nothing about who typed the address.
- `email.ts` is the only file here that sends. The `../scripts/beta-*.mjs` commands send on their own.
- `BETA_FROM` and `allowed_sender_addresses` in `wrangler.site.jsonc` change together.

## Changing it

- `message.ts` stays free of imports, and imports here end in `.ts`: Node runs the same files for `../scripts/beta-*.mjs`.
- The form works without JavaScript, and the page's policy allows it to post only to this site (`form-action 'self'`).
- Change a binding in `wrangler.site.jsonc`, then run `npm run types:site`. It writes `worker-configuration.d.ts`, and
  `npm run check:site` checks it.
- `npm run test:site` applies `../../migrations/` to a local database and runs the real Worker. The local email binding is
  simulated and sends nothing.

<!-- files -->

Up: [web/site](../AGENTS.md)

## Files, by the doc they follow

### [Private beta sign-up (whenboat.com)](../../../docs/marketing/beta-signup.md)

- [beta.ts](beta.ts): whenboat.com's private-beta API
- [clock.ts](clock.ts): The one place whenboat.com's Worker reads the system clock (AGENTS.md invariant 3)
- [email.ts](email.ts): The one place the Worker sends email: Cloudflare Email Service through the Workers `send_email` binding (env.EMAIL; no API key)
- [index.ts](index.ts): whenboat.com's Worker, which answers the beta form
- [message.ts](message.ts): The private beta's emails: the welcome (TestFlight links) and the rare updates
- [store.ts](store.ts): The beta list in D1 (whenboat-beta, table `signups`, web/migrations/)

<!-- /files -->
