# The board's runtime

This folder runs whenboat.app in the browser, from the first answer out of the saved timetable to the maps. A rule
about which boat, or a word of an answer, belongs in [the engine](../engine/AGENTS.md). Markup that is on the page before the
script runs belongs in [the components](../../components/AGENTS.md). Start with [`main.ts`](main.ts), which runs
the page. [`model.ts`](model.ts) then turns a board and an answer into what the page shows, and [`cache.ts`](cache.ts) keeps
the timetable. How it all fits together is in [web.md](../../../../docs/platforms/web.md#how-the-board-works).

A file that ends in `-ui` draws one part of the page. What it draws is worked out in a file without the ending, so tests need no
page: `ends.ts` for `ends-ui.ts`, `model.ts` for `rows-ui.ts`, the engine for others.

## Words

- Every engine call passes `uiLang()` (`i18n.ts`).
- The board's own words come from `ui-strings.ts` through `ui()`. A new word goes into every language's table;
  `test/ui-strings.test.ts` checks the keys and placeholders.
- The language a rider picks is `wb:lang` in localStorage only.
- Screen readers hear the engine's spoken forms (`#foot-heard`, the sheet's caption, the row buttons), never the shown `·`,
  `+` or `©`.

## Drawing the page

- Set text through `textContent` only, and find elements with `$(id, Type)` in `dom.ts`.
- `render()` also redraws an open reminder sheet (`sheet.update()`), from the live clock, data and fix. Anything the sheet
  shows must come from `update()`, never be worked out once when it opens.
- A redraw that disables the focused `Set leave alert` moves the focus to the first offered boat, else to Close. Every
  delivered alert clears the sheet's `Boat horn set for …` line (`alertChanged`).
  [The alert](../../../../docs/platforms/web.md#foreground-alert-remind-me-to-leave).
- `main.ts` shows short terminal names in the route, and the native selects keep the full names.
- `activeCatalog` (`cache.ts`) is the terminal catalog of the version that answers today. It is read before every render.

## Timers

- No answer ticks. One `setTimeout` works it out again at `nextTextChange`, or at the next instant anything else on screen can
  change. [Recompute scheduling](../../../../docs/platforms/web.md#recompute-scheduling).
- Only two things count seconds, and each only while it is open: the Live boats status line (`drawStatus`), and the share
  sheet for a boat with an arrival (`watch`). Neither feeds the answer.
- A `requestAnimationFrame` loop never feeds a decision and stops when nothing moves. The track, the 3D map and the
  map's gestures have one each.
- Under Reduce Motion, in a hidden tab and with Wave motion off, the track's loop runs only for a step, a fade or a slide,
  never for the ambient.

## Storage and links

- Preferences live only in localStorage. Every key starts with `wb:`, and each one the board writes has a row in
  [inventory.md](../../../../docs/privacy/inventory.md). Reads are tolerant: a value this build can't read is dropped.
- A URL carries `from` and `to`, a boat with `to` and `due`
  ([share a boat](../../../../docs/flows/share-a-boat.md#open-the-link)), or the view a rider gave the map, and nothing else. A view
  centered on the rider never goes in it.
- The bundled timetable (`snapshot.ts`) is a [last fallback](../../../../docs/platforms/web.md#the-bundled-timetable-last-fallback).
  It is read only when nothing cached covers today and the API failed or hasn't answered within 2 s.
- Nothing is written at load. `prefsFirst` saves the preferences just before the first other rider key.
- Saved terminal ids are read through `retired[].replacedBy` (`resolveId` in `main.ts`) everywhere. That includes the armed
  alert's own terminals, and an open reminder sheet's, read again before each `compute()`.
- `wb:prefs` keeps the old `commutes` untouched for one release, so a rollback still reads them.
  [What is stored](../../../../docs/platforms/web.md#preferences-and-urls).

## The trip and its minutes

The rules are in [commute-model.md](../../../../docs/domain/commute-model.md), and what the board does with them in
[web.md](../../../../docs/platforms/web.md#preferences-and-urls).

- There are no saved commutes. The trip on screen is the engine's `chooseTrip`, run on a show, a tap, a new located terminal,
  a fix that turns the trip round or new data. A tick, a setting or a route answer never runs it.
- The trip's caption and `tripAnnouncement` are the engine's.
- A flip, a picker, a share link or a notification click is a pick that always wins (`wb:pick`) until it lapses.
- Every plan is the engine's `commutePlan`: the usual time, the pace, `Arrive early`, the boarding line and location. Never
  add minutes in UI code, and never show a leave-by the engine didn't give.
- Only a firm, current fix may give a later leave-by than the usual time does
  ([the rule](../../../../docs/domain/commute-model.md#the-candidate-the-hold-and-the-basis)). That is the engine's decision.
- Settings acts and saves at once, with no Save or Cancel.
- `Trips WhenBoat remembers` shows the trips and the pick in words. `Forget my trips` erases them and the last trip.

## Location

What each state shows is in [web.md](../../../../docs/platforms/web.md#from-where-you-are-location).

- All browser location goes through the `LocationProvider` in `location.ts`.
- The position, bands and holds live only in `HereSession`'s memory (`here-session.ts`, `here.ts`). They are never in storage,
  a cache, a cookie, the URL, the history, the console or a request.
- No request is made or chosen by position (`test/location.test.ts` checks the source, `e2e/privacy.spec.ts` the requests).
  There are two exceptions, both in the inventory:
  - `More exact times`, off until the rider says yes, sends and keeps points rounded to about 50 m (`router.ts`, `exact.ts`).
  - The Live boats maps load the tiles around the closest dock, or around the rider after a tap on `My location`.
- Only a tap may raise the browser's prompt: the ask card, the quiet `Use my location`, the Settings switch or button, or
  `Closest to me`. Call `getCurrentPosition` synchronously in the tap.
- Every other fix needs the board visible, the ask answered and the Permissions API `granted`, read again just before it asks.
- No fix is taken when the loaded table lists no terminals. The exception is the tap's one call while the grant isn't
  `granted`, the only way a browser asks.
- `render()` only reads the state, and `here.settle()` after drawing starts fixes. Call `here.quiet()` before a render that
  mustn't be a trigger, such as another tab's `storage` event or a notification click.
- A refusal is never commented on. The fallback line (`#loc-note`) shows only after the rider's own tap.
- What is kept from location is only what the memory list shows: `near`, the pick's `at`, and `est`.
- A terminal with no bike layer means the usual time for a rider who bikes, never a walk or drive figure.

## The route block

- **Journey line** ([web.md](../../../../docs/platforms/web.md#the-journey-line)). `drawJourney` draws the engine's `youLine`
  above FROM. Never compute a distance or a leg in UI code. `#you` and the dots after TO are `aria-hidden`; FROM is described
  by `#you-heard`.
- **Mode row** ([web.md](../../../../docs/platforms/web.md#the-mode-row-getting-there-on-the-board)). `#modes` is Settings'
  `Getting there` as four glyphs, remembered per terminal. A tap is Settings' own write for the trip's FROM (`chooseMode`,
  then `setWay`), never a separate setting.
  - It shows while something above FROM is counted: where the rider is, a saved place or their own time (`drawModes`). With
    location off, walk, bike and drive are greyed, and a tap on one opens the location sheet.
- **Directions** ([web.md](../../../../docs/platforms/web.md#directions-to-the-terminal)). One link moves between the end of the
  journey line and FROM's name (`drawDirections`). Its `href` is always the engine's `directionsLink`, with no script on the
  click. The map app to open is worked out in the page and never sent.
  - With no point in the travel table there is no link, and nothing says why. It never goes on the answer panel, the rows, the
    sheet or an alert.

## The rows and the timetable

- **Arrivals** ([web.md](../../../../docs/platforms/web.md#arrivals-on-the-rows-and-the-timetable)). A row shows the engine's
  `tableCells`, under column heads. `arrivalSpoken` is heard in the row's button, or from a `.vh` span in a row with none.
  UI code never adds an arrival to the panel, the sheet or an alert.
- A tap on a row goes through one click handler. Never stretch a button over a row with `::after`: WebKit doesn't position
  against a `<tbody>`, so the taps miss there (`e2e/row-tap.spec.ts` runs in WebKit for this).
- The boat the rider is on is one row above the main rows until its timetable arrival (`departedRow` in `model.ts`).
- **Connections** ([web.md](../../../../docs/platforms/web.md#connections-in-the-timetable)). The engine's line and note go in the
  full timetable only (`timetableConnections`), never on `#rows`, the answer, the reminder sheet or an alert. The rules are
  `CONNECTION_RULES` in `../config.ts`, pinned to the fixtures' `config`.
- **Scrolling** ([web.md](../../../../docs/platforms/web.md#the-timetable-beside-the-answer)). From 720 px the timetable scrolls by
  itself (`tt-scroll.ts`) and keeps the next boat centred until the rider scrolls. After that only a new trip moves it, and a
  tick never does. It is display only.
- **The boarding line** ([web.md](../../../../docs/platforms/web.md#driver-defaults-parking-and-the-boarding-line)). `main.ts`
  gives the engine the terminal's windows (`planLine`). They are bundled (`driver-defaults.ts`), so the note shows with location
  off too. The engine alone decides whether a sailing is in one and words the
  note. A window adds no minutes, and has no control. Never add or word the line in UI code.

## The track

The rail is in [web.md](../../../../docs/platforms/web.md#the-track-the-stable-rail-on-the-panels-foot).

- Draw it with SVG attributes and classes only: no `style=` and no `el.style`.
- The drawing, the caption and the label are `aria-hidden`. The boats and the buoy are one group, with one tab stop, of
  `rect role="button"` elements labelled with the marks' `spoken` sentences.
- Every word on it is the engine's: captions, sentences, the group's name and `Likely boarding`. Never rephrase them, or join
  them beyond the layout's dot.

## Live boats and the 3D Bay

- Live boats opens the [3D Bay](../../../../docs/design/studies/bay/README.md) when live reports arrive. A link with coordinates,
  the 2D button and a failed model load open the 2D map.
- Both maps share the tab's vessel reports. The reports never feed the answer, the rows or an alert.

## Route counts

Version 1 sends none ([telemetry.md](../../../../docs/privacy/telemetry.md)). While `TELEMETRY_AVAILABLE` (`../config.ts`) is off,
the board never calls `/v1/telemetry`, keeps no log and builds no switch or copy about counts. `test/client.test.ts` pins the
flag, and `e2e/data.spec.ts` checks for a request and a switch. If counts come back they are opt-in only, and the privacy policy,
the inventory and the store answers change first.
