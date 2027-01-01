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

<!-- files -->

Up: [web](../../AGENTS.md)

## Files, by the doc they follow

### [Setting both ends of the trip](../../../docs/design/arrive-by.md)

- [EndsSheets.astro](EndsSheets.astro): The sheets for both ends of the trip, "Leaving from" and "Arrive by", and the map a pin is dropped on

### [Components](../../../docs/design/components.md)

- [Board.astro](Board.astro): The departure board's static HTML: the tabs, the route, the answer, the rows, the timetable and the dialogs
- [ReminderSheet.astro](ReminderSheet.astro): The "Remind me to leave" sheet, for a foreground alert that only works while this page is open
- [SettingsDialog.astro](SettingsDialog.astro): The board's Settings, a plain grouped form

### [Getting there on the main screen (the mode row)](../../../docs/design/mode-picker.md)

- [LocationSheet.astro](LocationSheet.astro): The "Turn on location" sheet, with why a greyed way of getting there needs it, how to allow it, and a custom time without it

### [Tokens](../../../docs/design/tokens.md)

- [Mark.astro](Mark.astro): The WhenBoat mark, inlined from the generated public/mark.svg (boat in currentColor, speed dash in --accent)

### [Advisories (owner-written banners)](../../../docs/domain/advisories.md)

- [NoticesSheet.astro](NoticesSheet.astro): The "Notices for this route" sheet, with every visible advisory and operator alert for the route, in the engine's order

### [Share a boat: show someone where it is](../../../docs/flows/share-a-boat.md)

- [ShareSheet.astro](ShareSheet.astro): Sharing a boat from Live boats: the picture, what it says, and the ways to send it

### [The terminal picker](../../../docs/flows/terminal-picker.md)

- [TerminalSheet.astro](TerminalSheet.astro): The terminal picker: a map of the ferry terminals over the list of their names

### [Web: the departure board and the public site](../../../docs/platforms/web.md)

- [TimetableSheet.astro](TimetableSheet.astro): The full timetable sheet: every listed day's sailings for the trip on screen, opened by `Full timetable`

<!-- /files -->
