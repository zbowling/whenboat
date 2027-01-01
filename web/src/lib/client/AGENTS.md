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
- Loading writes only the move from saved commutes and the deletion of the old copy (`old-commutes.ts`). `prefsFirst` saves a
  new visitor's preferences just before the first other rider key.
- Saved terminal ids are read through `retired[].replacedBy` (`resolveId` in `main.ts`) everywhere. That includes the armed
  alert's own terminals, and an open reminder sheet's, read again before each `compute()`.
- An older build's `commutes`, `defaultCommuteId` and `browse` in `wb:prefs` are read only by the move from them.
  [Moving and deleting saved commutes](../../../../docs/platforms/web.md#moving-and-deleting-saved-commutes).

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
- **Scrolling** ([web.md](../../../../docs/platforms/web.md#the-full-timetable)). The timetable is a sheet that scrolls by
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

<!-- files -->

Up: [web](../../../AGENTS.md)

## Files, by the doc they follow

### [WhenBoat API](../../../../docs/api.md)

- [api.ts](api.ts): Network access to the WhenBoat public API (read-only, no credentials)
- [basemap.ts](basemap.ts): Loads the API's own basemap into MapLibre for the 2D maps
- [contract.ts](contract.ts): The API's response shapes that the engine types don't already cover

### [Setting both ends of the trip](../../../../docs/design/arrive-by.md)

- [ends-ui.ts](ends-ui.ts): Both ends of the trip on the board: the lines above FROM and below TO, the "Leaving from" and "Arrive by" sheets and the pin
- [ends.ts](ends.ts): What a rider set for both ends of the trip: where they leave from, where they go after the ferry, and the time they need to be there
- [pin-map.ts](pin-map.ts): The map a rider drops a pin on

### [The shared boat card](../../../../docs/design/boat-card.md)

- [share-card.ts](share-card.ts): The picture a rider shares: the 3D scene, then the engine's words on the water
- [share-scene.ts](share-scene.ts): The picture on a shared card: one boat on the 3D Bay, close to, with the Bay behind it
- [share-shot.ts](share-shot.ts): Where the camera stands for a shared card, apart from Three.js so it can be tested

### [Components](../../../../docs/design/components.md)

- [model.ts](model.ts): Turns a board and an answer into what the page shows
- [rows-ui.ts](rows-ui.ts): The rows of the main screen's table and of the full timetable: a sailing's view model (model.ts) as table rows, with their column heads
- [theme.ts](theme.ts): Applies the rider's theme from Settings → Display: Automatic (the system's), Light or Dark

### [Directions to the terminal](../../../../docs/design/directions.md)

- [directions-ui.ts](directions-ui.ts): The board's directions link: one quiet glyph that opens Apple Maps or Google Maps with a route preview to the FROM terminal, in the rider's way of getting there
- [journey-ui.ts](journey-ui.ts): The journey line above FROM (or the line in its place, for an end the rider set) and the directions link beside it

### [Motion and accessibility](../../../../docs/design/motion-accessibility.md)

- [moves.ts](moves.ts): The board's small moves: what appears pops in, what goes away pops out, and what is left glides to its new place

### [The 3D Bay](../../../../docs/design/studies/bay/README.md)

- [bay-camera.ts](bay-camera.ts): Moves the 3D Bay's camera: what it looks at, from how far and from where
- [bay-file.ts](bay-file.ts): Loads a file of the map
- [bay-flick.ts](bay-flick.ts): How fast a hand moves as it lets go of the 3D Bay, and which wheel events are fingers on a trackpad or a screen
- [bay-hands.ts](bay-hands.ts): Moves the 3D Bay by mouse and fingers: 3d-tiles-renderer's controls pan, pinch, tilt and turn around the ground that is under them
- [bay-look.ts](bay-look.ts): Lights and draws the 3D Bay: the light of the hour, the mist that hides the table's edge, and the lamps and lit windows after dark
- [bay-shade.ts](bay-shade.ts): The ground of the 3D Bay, and the part of it a camera sees, which is where shadows must fall
- [bay-waves.ts](bay-waves.ts): Makes the 3D Bay's ripples: a small tile of waves that repeats without a seam
- [live-motion.ts](live-motion.ts): How a boat moves on the 3D Bay between two reports, which way it points and how long it is drawn

### [The Bay from laser scans](../../../../docs/design/studies/bay/tiles/README.md)

- [bay-bridge.ts](bay-bridge.ts): Draws the Bay Bridge from a model of its own, at its real size close in
- [bay-land.ts](bay-land.ts): Draws the 3D Bay's land from its tiles, and the map's own land wherever no tile is here yet
- [bay-tiles.ts](bay-tiles.ts): The files of the 3D Bay's tiles, built from laser scans, and which of the map's own triangles each tile stands in for
- [bay-tree.ts](bay-tree.ts): The 3D Bay's tiles as a 3D Tiles tree, for 3d-tiles-renderer to pick from by how large their error is on the screen

### [The track continuum (the stable rail)](../../../../docs/design/track-continuum.md)

- [track-foot.ts](track-foot.ts): The answer panel's foot as the stable rail: the wave, every boat on the timetable within the window at its own time, the lamp buoy (your cut-off), the plank…
- [track-motion.ts](track-motion.ts): The answer panel's track, the stable rail: the motion model

### [Advisories (owner-written banners)](../../../../docs/domain/advisories.md)

- [advisories.ts](advisories.ts): Advisory banners on the web board: what goes into the engine's selectAdvisories(), and the device-only dismissal keys
- [notices-ui.ts](notices-ui.ts): The advisory banner above the answer (and above the timetable on a phone), and the "Notices for this route" sheet it opens

### [Arrive by a time](../../../../docs/domain/arrive-by.md)

- [place-search.ts](place-search.ts): The address field over the pin's map

### [The commute model: where you are, where you're going and your time to the terminal](../../../../docs/domain/commute-model.md)

- [main.ts](main.ts): Runs the departure board
- [old-commutes.ts](old-commutes.ts): The start of a page's preferences: what an older version stored for saved commutes is moved into the times to each terminal, the remembered trips and the rest…
- [prefs.ts](prefs.ts): Rider preferences
- [settings-ui.ts](settings-ui.ts): Runs the Settings dialog
- [trips.ts](trips.ts): The device file of the commute model: the trip memory (`wb:trips`), the manual pick (`wb:pick`), the record of having asked for location (`wb:asked`) and how…

### [Content packs](../../../../docs/domain/content-packs.md)

- [bay-finer.ts](bay-finer.ts): The finer models of the 3D Bay's tiles, from the files that every platform reads: those beside the ferry docks come with the site, and the rest are downloaded…
- [bay-unpack.ts](bay-unpack.ts): Unpacks the finer models of the 3D Bay's tiles and cuts them in quarters
- [bay-worker.ts](bay-worker.ts): Unpacks the 3D Bay's finer models away from the page, so that the map keeps moving under the hand (bay-unpack.ts)
- [live-berths.ts](live-berths.ts): Where a boat lies at each dock on the 3D Bay

### [Share links and the App Clip](../../../../docs/domain/share-links.md)

- [route.ts](route.ts): Which pair the board shows, and a route's share link, which carries only `from` and `to`: never access time, place names or any preference

### [The router: travel times for a place a rider sets](../../../../docs/domain/travel-router.md)

- [router.ts](router.ts): Asks the service how long the way is between a place the rider pinned and a terminal

### [Travel time from where you are](../../../../docs/domain/travel-time.md)

- [dom.ts](dom.ts): Tiny DOM helpers
- [driver-defaults.ts](driver-defaults.ts): Driver defaults the board needs without the travel table: each terminal's usual park-and-walk minutes and its boarding-line windows, bundled from the region…
- [exact.ts](exact.ts): `More exact times`: the rider's yes or no, and the router's answers for the rounded points it was asked about
- [here-session.ts](here-session.ts): The board's one location session
- [here.ts](here.ts): The in-memory location state: the latest fix, its bands to the trip's terminals, the last usable band per terminal and mode (for `agrees`), the travel hold…
- [location.ts](location.ts): Where the rider is, once
- [reminder-ui.ts](reminder-ui.ts): The "Remind me to leave" sheet
- [travel-table.ts](travel-table.ts): The OpenStreetMap travel-time table the board reads for `Estimate from my location`: the same region-wide file for everyone, served by the board's own origin…

### [How full the boat usually is](../../../../docs/flows/how-full.md)

- [busy.ts](busy.ts): How full each boat usually is: when `/busy` is asked for, and how it is drawn

### [The likely boat: which one is coming](../../../../docs/flows/likely-boat.md)

- [boats.ts](boats.ts): The boat likely to run each sailing, for the timetable's Likely boat column

### [Live boats: where the boats are](../../../../docs/flows/live-boats.md)

- [bay-light.ts](bay-light.ts): What lights the 3D Bay at an instant: the sun over the Bay, never the viewer's own time zone, and the colors between the steps in web/brand/bay/look.json
- [live-boats.ts](live-boats.ts): The Live boats tab: where the operator's boats are now, from the API's `/vessels` (GTFS-realtime vehicle positions joined to the timetable)
- [live-map.ts](live-map.ts): Draws Live boats' 2D map: MapLibre over the API's own basemap (`/v1/basemap/`: a PMTiles extract of the Bay from OpenStreetMap, its styles and glyphs), so no…
- [live-model.ts](live-model.ts): Draws the Live boats report on the 3D Bay
- [live-opening.ts](live-opening.ts): Where the Live boats map opens when it knows where the rider is, and what the 3D map covers

### [Cars in the ferry lots](../../../../docs/flows/parked-cars.md)

- [bay-lots.ts](bay-lots.ts): The cars parked at the ferry terminals on the 3D Bay: scenery that fills through the morning and empties as the evening's boats land

### [Parking at the terminal](../../../../docs/flows/parking.md)

- [parking.ts](parking.ts): The parking line under the answer: when `/parking` is asked for, and the line with its details

### [The reminder: a horn before it's time to go](../../../../docs/flows/reminder.md)

- [alert.ts](alert.ts): Foreground "Remind me to leave" alert

### [Share a boat: show someone where it is](../../../../docs/flows/share-a-boat.md)

- [share-sheet.ts](share-sheet.ts): The sheet a rider shares a boat from: the picture, what it says, then the device's own share sheet, or the link and the picture where there is none

### [The terminal picker](../../../../docs/flows/terminal-picker.md)

- [terminal-map.ts](terminal-map.ts): The terminal picker's map: a dot and a name for each ferry terminal, lines where the ferries go, and the rider's own dot, which is only ever drawn here
- [terminal-sheet.ts](terminal-sheet.ts): The terminal picker: a sheet with a map of the ferry terminals and the list of their names

### [Time to the terminal: the minutes behind every leave-by](../../../../docs/flows/time-to-terminal.md)

- [location-sheet.ts](location-sheet.ts): The "Turn on location" sheet, opened by a greyed way of getting there and by the link under the route

### [Timetable data: an answer with no signal](../../../../docs/flows/timetable-data.md)

- [snapshot.ts](snapshot.ts): The timetable bundled with the site (public/data/{region}-snapshot.deflate, built by `make bundle-timetable` from the operator's real feed)
- [sync.ts](sync.ts): The timetable sync, apart from the page: which files to ask for, what each answer means, what the board reports afterwards, whether the bundled timetable has…

### [Localization](../../../../docs/localization.md)

- [i18n.ts](i18n.ts): The board's language: the first supported one among the browser's preferred languages, or the rider's pick in Settings → Display → Language, kept in…
- [ui-strings.ts](ui-strings.ts): The board's own words (UI chrome) in each language the engine catalog has

### [Web: the departure board and the public site](../../../../docs/platforms/web.md)

- [bay-page.ts](bay-page.ts): Runs the 3D Bay's own page (src/pages/map/sf.astro) with the scene and files Live boats draws, so it always shows the same map
- [cache.ts](cache.ts): Offline timetable cache in localStorage, mirroring what the native apps keep: the manifest (+ETag), the terminal catalog, immutable day files keyed by schedule…
- [page-version.ts](page-version.ts): Reloads a page left open across a deploy: the files it loads on demand are named by their content, and only the current deploy's are served, so its own are gone
- [tt-scroll.ts](tt-scroll.ts): The full timetable sheet's list: its own scroll area, the next boat centred when it opens

### [Data inventory](../../../../docs/privacy/inventory.md)

- [storage.ts](storage.ts): Reads and writes the board's localStorage

### [Telemetry: anonymous route counts](../../../../docs/privacy/telemetry.md)

- [telemetry.ts](telemetry.ts): Anonymous route counts (see /v1/telemetry in the API contract)

### [Surface map: every place WhenBoat shows or speaks an answer](../../../../docs/surfaces.md)

- [live-sheet.ts](live-sheet.ts): Moves the Live boats sheet on a phone: its handle drags it to any height, and it rests at the nearest of three stops (Apple's and Android's `SheetStop`)

<!-- /files -->
