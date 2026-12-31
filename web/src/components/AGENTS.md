# The board's markup

These components are whenboat.app's static HTML, with the board, its sheets and its Settings. What a tap does, and
every value that changes, belongs in [the runtime](../lib/client/AGENTS.md). A page's frame and head are in `../layouts/`, and its
CSS is in `../styles/`. Start with [`Board.astro`](Board.astro), then
[`SettingsDialog.astro`](SettingsDialog.astro) and [`ReminderSheet.astro`](ReminderSheet.astro). How each part looks is in
[components.md](../../../docs/design/components.md).

## Words

- A page is English until the script runs ([localization.md](../../../docs/localization.md#app-and-page-chrome)). Write the
  English with `enText(key)`, and put the same key in `data-i18n`, or in `data-i18n-{attr}` for an attribute.
- A key that starts with `engine:` names one of the engine's strings, such as `engine:gettingThere.walk.label`.
- Never type a rider's words into a component. They are in `ui-strings.ts`, or in the engine's catalog.

## Markup the script counts on

- The client finds elements by id through `$(id, Type)`, so a renamed or removed id breaks the page when it loads.
- The From and To selects hold full terminal names, with the short name in `data-short`. Captions and narrow layouts put the
  labels above the names (`board.css`).
- No `style=`, no `<style>` and no inline script. The page's security policy blocks them.

## The route block

- The mode row (`#modes`) draws the engine's `GETTING_THERE`. A new choice needs a glyph in `GLYPHS`
  ([`mode-glyphs.ts`](../lib/build/mode-glyphs.ts)), and `npm run check` fails without one. Its names are the engine's labels,
  visually hidden ([mode-picker.md](../../../docs/design/mode-picker.md)).
- The directions link (`#directions`) is one `<a>`, with `target="_blank"` and `rel="noopener noreferrer"`. The script moves it
  and sets its `href`. It has no click handler ([directions.md](../../../docs/design/directions.md)).

## Settings

- There is no parking control and no control for the boarding line
  ([web.md](../../../docs/platforms/web.md#driver-defaults-parking-and-the-boarding-line)).
- The switch for route counts is built only while `TELEMETRY_AVAILABLE` is on.
