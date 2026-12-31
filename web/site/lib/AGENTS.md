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

<!-- files -->

Up: [web/site](../AGENTS.md)

## Files, by the doc they follow

### [Localization](../../../docs/localization.md)

- [lang-menu.ts](lang-menu.ts): The header's language menu (components/LangMenu.astro) is a native \<details\>; this adds what a menu button is expected to do: Escape closes it and returns…

### [Private beta sign-up (whenboat.com)](../../../docs/marketing/beta-signup.md)

- [beta-form.ts](beta-form.ts): The beta form's enhancement (views/Home.astro, #beta)

### [whenboat.com: the marketing site](../../../docs/marketing/site.md)

- [clock-provider.ts](clock-provider.ts): The one place whenboat.com's pages read the system clock (AGENTS.md invariant 3)
- [clock.ts](clock.ts): The hero clock on whenboat.com, on the REAL engine and the REAL bundled timetable
- [flags.ts](flags.ts): Build flags for whenboat.com (set in astro.site.config.mjs from the environment at build time)
- [seo.ts](seo.ts): Writes what search engines and link previews read about whenboat.com: the author, the social card and the home page's structured data (schema.org JSON-LD)
- [snapshot-node.ts](snapshot-node.ts): Reads the bundled timetable at build time, in Node
- [stores.ts](stores.ts): Where to get the apps: the store listings whenboat.com links to and the store badges that link to them (components/StoreBadges.astro, in the hero, the…
- [utils.ts](utils.ts): shadcn/ui's class helper

### [Agents: the `whenboat` CLI, the agent skill and the MCP server](../../../docs/platforms/agents.md)

- [assistants.ts](assistants.ts): The facts whenboat.com's /assistants page states about the agent package (agent/, docs/platforms/agents.md)

<!-- /files -->
