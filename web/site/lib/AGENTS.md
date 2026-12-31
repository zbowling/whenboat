# The site's logic

These files work out what whenboat.com's pages show, such as the hero clock's state, the store links and the facts for search
engines. Markup belongs in `../components/` and `../views/`, words in `../i18n/strings/`, and anything that runs on the server in
[`../worker/`](../worker/AGENTS.md). A rule about boats belongs in [the engine](../../src/lib/engine/AGENTS.md). Start with
[`clock.ts`](clock.ts), which joins the board's engine to the page, then [`clock-provider.ts`](clock-provider.ts) and
[`stores.ts`](stores.ts).

## Rules

- `clock.ts` takes the time as `now`. `clock-provider.ts` is the only file here that reads the system clock.
- `clock.ts` calls the board's own modules for every answer and row. Never work one out here.
- `beta-form.ts` only improves the form. The form works without JavaScript.
- The store listings in `stores.ts` match `../../src/data/store-links.json`, which the board uses (`../test/stores.test.ts`).
- `snapshot-node.ts` runs at build time and in tests only, because it reads a file.
