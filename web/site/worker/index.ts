// whenboat.com's Worker, which answers the beta form. It runs only for /api/* (assets.run_worker_first in
// wrangler.site.jsonc); every page is served straight from Static Assets.
// The routes and rules are in beta.ts; this file only wires the bindings
// (types from `npm run types:site`, worker-configuration.d.ts).
// Rules: docs/marketing/beta-signup.md.
import { randomToken, route } from "./beta.ts";
import { systemNow } from "./clock.ts";
import { DEFAULT_FROM, DEFAULT_SITE_URL, FROM_NAME } from "./message.ts";

/** The vars, read as optional: BETA_REPLY_TO may be left out, and a missing var falls back to the default. */
type Vars = Partial<Record<"SITE_URL" | "BETA_FROM" | "BETA_REPLY_TO", string>>;

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const vars: Vars = env;
    // Bindings read as possibly absent too: a deploy without the email
    // binding still stores sign-ups (welcome_sent_at stays empty).
    const bindings: Partial<Pick<Env, "EMAIL" | "BETA_LIMIT">> = env;
    return route(request, {
      db: env.BETA_DB,
      email: bindings.EMAIL,
      limiter: bindings.BETA_LIMIT,
      confirmPage: async (path) => {
        const page = await env.ASSETS.fetch(new URL(path, request.url));
        return page.ok ? page.text() : "";
      },
      sender: { from: vars.BETA_FROM ?? DEFAULT_FROM, fromName: FROM_NAME, replyTo: vars.BETA_REPLY_TO },
      siteUrl: vars.SITE_URL ?? DEFAULT_SITE_URL,
      now: systemNow,
      token: randomToken,
      waitUntil: (p) => {
        ctx.waitUntil(p);
      },
    });
  },
} satisfies ExportedHandler<Env>;
