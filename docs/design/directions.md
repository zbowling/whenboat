# Directions to the terminal

> **Design spec. Ships in 1.1. Built on all platforms, with the per-terminal
> way of getting there:** this page, the engine
> functions in all three engines (`directions.ts`, `Directions.swift`,
> `Directions.kt`), the fixtures (`service/fixtures/directions/cases.json`)
> and the catalog strings (`directions.*`, all six languages); **Apple**
> (iPhone, iPad and the Mac window, WhenBoat and Woodstock: the button, the
> sheet, the Settings row;
> [platforms/apple.md](../platforms/apple.md#directions-to-the-terminal));
> **Android** (WhenBoat and Woodstock: the button and the intent chain;
> [platforms/android.md](../platforms/android.md#directions-to-the-terminal));
> the **web board** (the link and the Settings row;
> [platforms/web.md](../platforms/web.md#directions-to-the-terminal)).
> Items marked "not checked" haven't been run on a device.

## The ask

A small directions button that opens the rider's map app with a route to
the terminal they leave from, in the way they get there (walk, bike,
drive, bus).

**Core moment** ([product.md](../product.md) §3): "when do I leave?" is
followed by "how do I get there?" A rider at an unfamiliar terminal (the
first trip, a visitor, a new route like Tiburon) needs the route, not just
the minutes. WhenBoat doesn't draw maps or route anyone: it hands the
terminal to the map app the rider already uses, and stays a clock.

**Principles kept:** one quiet glyph, no new screen, no map in the app,
nothing sent to WhenBoat, no account, no new permission. The answer, rows,
reminders and every engine string are unchanged.

## Decisions

| Question | Decision |
|---|---|
| Where | A small icon at the **right end of the journey line**, over the flip button. With no journey line (location off; always on the Mac), a small icon **next to the FROM terminal's name**. |
| Look | Calm: a secondary-ink glyph the size of the text beside it; no label, no color, no chip. 44 pt / 48 dp / 44 px targets. |
| iPhone and iPad | First tap asks `Open directions in` with only the installed apps; the pick is remembered on the device; Settings gets `Directions open in` (hidden when only Apple Maps is available). Only Apple Maps: open it, save nothing. |
| Apps | Apple Maps always; Google Maps when installed; Waze only when the way is Drive and Waze is installed. **No MapQuest** (no documented iOS link). |
| Mac | Apple Maps only, no picker, no Settings row. |
| Android | One tap: the Google Maps link in a non-browser app; else a `geo:` pin in any maps app; else the Google link in a browser. No chooser, nothing stored. |
| Web board | One link: Apple Maps on Apple devices, Google Maps elsewhere (from the user agent, in the page); switchable in Settings (stored in `wb:prefs`). |
| Modes | The FROM terminal's way, as the main screen's mode row shows it ([The way](#the-way-froms-own)): Walk → walking, Bike → cycling, Drive → driving, Custom time → transit. A leftover `auto` (`Walk or drive`, removed in 1.1 and migrated) or any unknown id → walking. |
| Turn-by-turn? | No: a **route preview** from where the map app finds you. No `dir_action=navigate`. (Waze's `navigate=yes` is its only directions form.) |
| Scope | The main screen only. Not widgets, the Live Activity, the watch, Siri, notifications, the reminder sheet or the timetable. |
| Privacy | Nothing goes to WhenBoat. Privacy page and inventory lines; store labels unchanged ([Privacy](#privacy)). |

## Where the button sits

One button per screen, for the FROM terminal of the trip on screen, in
exactly one of two places. Both are on the main screen, above the answer
panel, in WhenBoat and Woodstock.

### A. At the right end of the journey line (when the line shows)

When the engine returns a You line ([components.md, the journey
line](components.md#the-journey-line)), the
button is at the row's **right end**, centred in the flip button's column. It
stays there while the words change from `finding your location…` to the
distance and the time:

```
  •  You · 1.1 mi away · 39 min walk          ⟡    ← ⟡ = the directions glyph
  ┊
  ○  EVENING · FROM                          (↕)
  │  San Francisco Ferry Building
  ●  TO
```

| | Apple (iPhone, iPad) | Android | Web board |
|---|---|---|---|
| Glyph | SF Symbol `arrow.triangle.turn.up.right.diamond`, the You line's font (13 pt Helvetica, `relativeTo: .footnote`, capped at AX2 like the line), `ink2` | Material Symbols `directions` (outlined), 16 dp, `ink2`, scaled with font scale like the line (`with(LocalDensity)` from the line's sp), drawn as `WhenBoatIcons.Directions` | the same silhouette as inline SVG, `1em` of the line's 13 px font (scales with text), `currentColor` = `--ink2` |
| Place | a 44 pt column, 12 pt after the words' column | a 48 dp column, 8 dp after | the flip button's 44 px column, 12 px after; `1em` wide where the flip button moves under the names |
| Target | the whole line, at least 44 pt tall: up over the space above it and down to the mode row's targets; the line's layout height doesn't change | the whole line, at least 48 dp tall, up over the space above and 6 dp down, to the mode row's targets | the whole line, up to 44 px tall: up over the space above and 2 px down, to the mode row's targets. A row for where the rider leaves from ([arrive-by.md](arrive-by.md)) keeps its own taps above it, which leaves the line 24 px; hover turns the line `--ink` |
| Wrapping | The line breaks only between its ` · ` parts. The glyph stays level with the first line | same | same |
| Opacity | 100 % (the line's text is already `ink2`) | same | same |

The You line, its dot and leg stay hidden from assistive tech; the button
is the one thing on that line focus lands on ([Accessibility](#accessibility)).

### B. Next to the FROM name (no journey line)

Location off, a fix too old, an approximate grant, the rider at the
terminal, and always on the Mac: no You line, so the button follows the
FROM terminal's (or Woodstock dock's) name:

```
  ○  EVENING · FROM                          (↕)
  │  San Francisco Ferry Building  ⟡
  ●  TO
```

| | Apple (iPhone, iPad, Mac window, Woodstock) | Android | Web board |
|---|---|---|---|
| Glyph | the same symbol at the stop name's font (17 pt Medium, `relativeTo: .body`), `ink2` | 20 dp, `ink2`, scaled with font scale | `1em` of the 17 px name, `--ink2` |
| Layout | after the name's **first line**, first-text-baseline aligned: an HStack of the name (wraps, never truncates) and the button, 8 pt apart, then flexible space. A name that fills the column wraps earlier by the glyph's width | a `Row` with the same rule, 8 dp | inline-flex, 8 px, the name wraps before it |
| Target | 44 × 44 pt, centred, not growing the row | 48 × 48 dp | 44 × 44 px |
| Not in the way of | the swap button (its own column, unchanged) and the trip pickers: the target never covers the FROM caption or TO | same | same |

Woodstock's dock route uses the same rule next to the FROM dock's name.
The Mac menu-bar popover has **no** button (glance surface).

### When there's no button

- The travel table has no entry for the FROM terminal, or none is loaded
  (a terminal newer than the table; a failed load): no button, and
  nothing says
  why. The timetable carries no coordinates of its own, so there is
  nothing else to route to (see [The destination](#the-destination)).
- A fresh fix that gives no estimate in the rider's way (walk, bike or
  drive): too far, across the water, a toll bridge. Nothing says the rider
  can get there that way from here, so there's no button
  (directions/cases.json `hidden`). `Custom time` keeps it, and so
  does location off, approximate or a fix too old to count. A pair whose boats
  leave from another operator's gates keeps it too: there the missing estimate
  only means the table has other gates
  ([leave-time.md](../domain/leave-time.md#several-operators) rule 9), so no
  platform asks this rule for it.
- Demo mode: the button shows and works (the synthetic table's points).
- No trip on screen (setup, no service, an expired timetable): it follows
  the FROM name whenever the route block shows a FROM name.

## The way: FROM's own

The way of getting there is remembered per terminal (1.1,
[commute-model.md](../domain/commute-model.md); pace/cases.json
`gettingThereFor`), so directions read the **FROM terminal's** way, the
one the main screen's mode row shows for it, on every platform:

1. FROM is a terminal the rider reaches their own way (`ownTime`, a
   migrated bike or bus leg): `other` (Custom time), so transit,
   whatever its stored way says. The mode row, the journey line and the
   footnote say the same.
2. Else FROM's own choice (`terminals[from].gettingThere`).
3. Else the app-wide default (`gettingThere`).

An id this build doesn't know (a leftover `auto` included) is the walk, in
the engine functions below. A swap reads the new FROM's way.

| | Reads | Tests |
|---|---|---|
| Apple (iPhone, iPad, Mac, Woodstock) | `AppModel.shownGettingThere(from:)` | UI `DirectionsTests.testTheWayIsFromsOwn` |
| Android (both flavors) | `AppSettings.shownGettingThere(id)` (also the location side's `tripSide`) | `DirectionsTest.theWayIsFromsOwn` |
| Web board | `settingFor(from)` (prefs.ts `terminalSide`) | `web/e2e/directions.spec.ts` ("the way is FROM's own …", "… Custom time: transit …") |

Where the map app can't route that way it isn't offered or routes the
closest it can: Waze is offered only for Drive; Apple Maps cycles from iOS
14 and macOS 11 (the apps' minimum is higher); Google cycles
(`bicycling`); Android's `geo:` fallback is a pin with no mode.

## The destination

`directionsPoint(layers, gettingThere)`: the FROM terminal's access point
from the **travel table** ([travel-time.md, Format](../domain/travel-time.md#format)),
`terminals[slug]` (the slug's own entry, never a `slug@source` entry: at
the Ferry Building that's the Bay Ferry gates, a minute from Golden Gate
Ferry's).

| The way ([FROM's](#the-way-froms-own)) | Reads, first non-empty wins |
|---|---|
| `drive` | the drive point (`drive.pointsE6[0]`: the drop-off and parking access), then the first gate, then the first bike point |
| `bike` | the first bike point, then the first gate, then the drive point |
| `walk`, `other`, a leftover `auto`, anything unknown | the first gate (`walk.pointsE6[0]`), then the first bike point, then the drive point |

None: no button. The table's points are integer microdegrees, so the
coordinate is exact to six decimals. The apps read the bundled table
(iPhone, iPad, **and now the Mac**, which carried it unread until this);
the web board fetches `/data/sfbay-travel.deflate` (see
[Web board](#web-board)). Each platform reads the three `pointsE6` lists
once and keeps them in memory; the table is otherwise unchanged.

**Not used (recorded):** the terminal's own lat/lon. The API's `Terminal`
has no coordinates, and adding them is an `openapi.yaml` change, an
importer change and a snapshot rebuild. If that ever lands, it becomes the
last fallback in every row above.

## Modes and links

`directionsLink(app, gettingThere, point, name)` returns the link, or null
when the app can't route that way.

| WhenBoat | neutral `mode` | Apple `MKLaunchOptionsDirectionsMode…` | Apple web `mode=` | Google `travelmode=` | Waze |
|---|---|---|---|---|---|
| Walk (`walk`) | `walking` | `Walking` | `walking` | `walking` | not offered |
| Bike (`bike`) | `cycling` | `Cycling` (iOS 14+, macOS 11+) | `cycling` | `bicycling` | not offered |
| Drive (`drive`) | `driving` | `Driving` | `driving` | `driving` | `navigate=yes` |
| Custom time (`other`) | `transit` | `Transit` | `transit` | `transit` | not offered |
| leftover `auto`, unknown | `walking` | `Walking` | `walking` | `walking` | not offered |

| `app` | Used by | What opens |
|---|---|---|
| `appleMaps` | iPhone, iPad, Mac | No URL. `MKMapItem` at the point, `name` = the FROM terminal's full name, `openInMaps(launchOptions: [MKLaunchOptionsDirectionsModeKey: …])`. |
| `appleMapsWeb` | web board on Apple devices (or by choice) | `https://maps.apple.com/directions?destination={lat}%2C{lon}&mode={mode}` |
| `googleMaps` | iPhone and iPad (when chosen), Android (first and last), web board | `https://www.google.com/maps/dir/?api=1&destination={lat}%2C{lon}&travelmode={travelmode}` |
| `waze` | iPhone and iPad, Drive only | `https://waze.com/ul?ll={lat}%2C{lon}&navigate=yes` |
| `geo` | Android fallback | `geo:0,0?q={lat},{lon}({name})`, the name percent-encoded |

- **No origin, ever.** Every map app starts from where *it* finds the
  rider, under its own permission. WhenBoat never passes a position.
- **No tracking parameters**: no `utm_source`, no `dir_action`, no
  `destination_place_id`.
- Google and Apple's web URL show the destination as an address or a
  dropped pin (they take no label for a coordinate); Apple Maps in the
  apps shows the terminal's name; the `geo:` pin carries it as its label.

### Coordinates and encoding

- `{lat},{lon}`: sign, whole degrees, an **ASCII `.`**, exactly **six**
  digits, from integer arithmetic on the microdegrees. Never a number
  formatter: a German (`37,795090`) or Arabic (`٣٧٫٧٩٥٠٩٠`) device locale
  would break every link. Pinned by `coordinates` `german-locale` and
  `arabic-locale-digits` (Kotlin sets the JVM default locale for them).
- In URLs the comma is `%2C` (Google's documented form; Apple and Waze
  decode it the same). In `geo:` it stays a comma (Android's documented
  form).
- The `geo:` label: UTF-8 percent-encoding leaving only `A–Z a–z 0–9 - . _ ~`
  (uppercase hex, space `%20`, never `+`). Not `Uri.encode` (it keeps
  `( ) ' ! *`, and a `)` in a name would end the label) and not
  `encodeURIComponent` (same). Pinned by `geo-special-characters` and
  `geo-slash-apostrophe-plus`.
- Apple's item name is passed as is (`apple-special-characters-kept-as-is`).

## iPhone and iPad (WhenBoat and Woodstock)

### A tap

`Directions.tap(saved:gettingThere:googleMaps:waze:)` decides, in order:

1. **One choice** (no Google Maps; no Waze, or the way isn't Drive): open
   Apple Maps. Nothing is saved, so installing Google Maps later still gets
   one ask.
2. **The saved app is one of the choices:** open it.
3. **Saved Waze, Waze installed, the way isn't Drive:** open Google Maps if
   installed, else Apple Maps. Nothing asked or saved (Waze stays the
   driving choice).
4. **Otherwise** (nothing saved, or the saved app was removed): the sheet.

`Directions.choices(…)`: Apple Maps; Google Maps when installed; Waze when
installed and the way is Drive. Pinned by `choices.tap`.

### The sheet

A `confirmationDialog` titled **`Open directions in`** (`titleVisibility:
.visible`), one button per choice in that order, named by the catalog
(`Apple Maps`, `Google Maps`, `Waze`), plus the system `Cancel`. On iPad it
is the system popover anchored to the button. The pick is saved, then
opened. Cancel saves nothing. No message line, no icons, no "remember"
switch (it always remembers; Settings changes it).

### The Settings row

In Settings' timing section (`TimingSettingsSection`, where `Getting
there` and `Use my location` live), as its **last row**, whatever else
that section shows: **`Directions open in`**, a picker:

- `Ask next time` (nothing saved), then `Apple Maps`, then `Google Maps`
  (when installed), then `Waze` (when installed), from
  `Directions.settingsChoices`.
- **Hidden** when only Apple Maps is available (`settingsChoices` nil),
  the Fantastical rule. Under it, the footer line
  `directions.settingLine`: `The map app gets only where the boat leaves
  from and how you're getting there.`
- Shown whether or not location is on (the button shows either way).
- Reset clears it with every other setting.

Stored as `directionsApp` (`appleMaps` | `googleMaps` | `waze`, absent =
ask) in the settings file (`whenboat.settings`, the App Group), so it is
backed up and restored like the other settings, never sent anywhere. An
unknown value reads as nothing saved. A new optional key needs no schema
bump if `Settings` decodes it with `decodeIfPresent` (check
`SettingsCodec`; if every key is required, bump to schema 5 with a step
that leaves it absent).

### Detection

- `MapAppAvailability` (one small type in the app target, not
  WhenBoatKit): `googleMaps` = `UIApplication.shared.canOpenURL("comgooglemaps://")`,
  `waze` = `canOpenURL("waze://")`, read at each tap and when Settings
  appears (never cached across launches). `canOpenURL` is deprecated in
  iOS 27 but works; keeping it in one type means one deprecation warning
  and one place to change. If it ever stops working: offer Apple Maps and
  Google Maps always (the Google link falls back to Safari).
- `LSApplicationQueriesSchemes = [comgooglemaps, waze]` in `apple/project.yml`
  for the **WhenBoat** iOS app and **Woodstock** (`info.properties`), then
  `make apple-project`. Not the widgets, the watch or the Mac slice (the
  key is harmless there if XcodeGen can't split it per destination;
  not checked).
- Opening: Google and Waze through `openURL` with the `https` link (it
  opens the app through its universal link: Google's AASA maps
  `/maps/dir/*`, Waze's `/ul`; fetched 2026-12-08). The `comgooglemaps://`
  and `waze://` schemes are for detection only.

### Apple Maps

```swift
import MapKit

@MainActor
func openInAppleMaps(_ link: DirectionsLink) {
    let location = CLLocation(latitude: link.point.latitude, longitude: link.point.longitude)
    let item: MKMapItem
    if #available(iOS 26, macOS 26, *) {
        item = MKMapItem(location: location, address: nil)
    } else {
        item = MKMapItem(placemark: MKPlacemark(coordinate: location.coordinate))
    }
    item.name = link.name
    let mode: String = switch link.mode {
    case .cycling: MKLaunchOptionsDirectionsModeCycling
    case .driving: MKLaunchOptionsDirectionsModeDriving
    case .transit: MKLaunchOptionsDirectionsModeTransit
    default: MKLaunchOptionsDirectionsModeWalking
    }
    item.openInMaps(launchOptions: [MKLaunchOptionsDirectionsModeKey: mode])
}
```

Not the `maps.apple.com` URL: its directions form needs iOS 18.4 / macOS
15.4 (the apps support 18.0 / 15.0) and takes no name. In the EU and
Japan, a rider who picked another default navigation app may be sent
there by the system, without the mode (not checked for `openInMaps`); that
respects their own choice.

## Mac

The window's button (always placement B, the Mac never shows the journey
line) opens Apple Maps the same way, in FROM's own way (above). No sheet,
no Settings row, no detection, no queries schemes. Help tag (`.help`) =
the label. The menu-bar popover has none.

## Android (WhenBoat and Woodstock)

One tap, no sheet, nothing stored. In order, each `startActivity` in its
own `try`, catching `ActivityNotFoundException` (no `<queries>` needed):

1. `ACTION_VIEW` of the `googleMaps` URL with `CATEGORY_BROWSABLE` and, on
   API 30+, `FLAG_ACTIVITY_REQUIRE_NON_BROWSER`: Google Maps, or another
   non-browser app that claims the link. On API 29 the flag doesn't exist,
   so this may open a browser directly (accepted).
2. `ACTION_VIEW` of the `geo` URI: whatever maps app the rider has, with
   the system's own default ("Always") handling. A labelled pin, not a
   route (Android has no app-neutral directions intent).
3. `ACTION_VIEW` of the `googleMaps` URL with no flag: a browser.
4. Nothing handled it: nothing happens (no toast; there is nothing the
   rider can do about it).

No `createChooser` (it would ask every time and hide "make default"). No
`google.navigation:` (it starts turn-by-turn and has no transit). Not the
`NAVIGATE` intent (documented for Assistant, untested with Google Maps on
phones; not checked).

The click handler lives with the main screen (`ui/MainScreen.kt`'s route
block), the URLs come from `:core` `Directions.link`, and the activity
start is one small `openDirections(context, links)` that tests can fake.

**Built on Android (step 2, 2026-12-08, both flavors, Robolectric only):**
`ui/DirectionsUi.kt` (the point and links), `ui/DirectionsButton.kt` (the
glyph in both placements and the 48 dp target laid over it, since the
route is one TalkBack element), `ui/OpenDirections.kt` (the chain), wired
through `MainActions.onDirections`. On the journey line
the glyph has the flip button's column. Detail and tests:
[android.md](../platforms/android.md#directions-to-the-terminal).

## Web board

- One `<a href target="_blank" rel="noopener noreferrer">`, so
  `whenboat.app` is never sent as a `Referer`.
- The app: `webDirectionsApp(saved, navigator.userAgent)`: the rider's
  pick, else **Apple Maps** when the user agent contains `iPhone`, `iPad`,
  `iPod` or `Macintosh` (iPadOS Safari says Macintosh), else **Google
  Maps**. Read in the page, never sent or stored. Pinned by `web`.
- **Settings → Your timing** (`settings.timing`, the section with
  `Getting there`), its last row, shown with location on or off: a select
  **`Directions open in`** with `Automatic ({app})` (the board's
  `settings.automaticIs`, the app named by the catalog), `Apple Maps`,
  `Google Maps`. Stored as `directionsApp` (`appleMaps` | `googleMaps`) in
  `wb:prefs` only when the rider picks one; Automatic removes it; Reset
  clears it with every `wb:` key.
- **The point:** the board fetches `/data/sfbay-travel.deflate` once per
  page load when it first draws the button (from the same origin, the same
  file and HTTP cache as `Use my location`), whether or not
  location is on. Until it arrives (or if it fails) there's no button.
  This changes the inventory row for that request ([Privacy](#privacy)).
- No JavaScript on the click: the `href` is the link, so middle-click,
  long-press and "copy link" work.

**Built on the web board (step 2, 2026-12-08, headless Chromium only):**
`client/directions-ui.ts` (the markup and the app), `drawDirections` in
`client/journey-ui.ts` (both placements, on every render), the Settings row in
`SettingsDialog.astro` and `settings-ui.ts`, `prefs.directionsApp`, and one
travel-table loader shared with the location session (`travel-table.ts`).
Detail and tests:
[web.md](../platforms/web.md#directions-to-the-terminal).

## Woodstock

Same on both platforms: the button, the sheet, the Settings row (Apple),
the Android chain. The docks are in the travel table
(`jack-london-water-shuttle`, `alameda-bohol-circle`), and the dock route's
FROM name takes placement B. The words are the same in both apps (the
strings say "where the boat leaves from", not terminal or dock). Woodstock
Apple needs the same `LSApplicationQueriesSchemes`. Built on both
(2026-12-08); the outcome is in [woodstock.md](woodstock.md).

## Accessibility

| | Apple | Android | Web |
|---|---|---|---|
| Name | `directions.label`: `Directions to San Francisco Ferry Building` (the FROM terminal's full name) | `contentDescription` = the same | `aria-label` = the same |
| Hint | `directions.hint.opens` with the app to be opened (`Opens Google Maps`) when the tap will open one directly (`.open`), else `directions.hint.choose` (`Choose a map app`). Mac: `Opens Apple Maps` | `onClickLabel` = `directions.hint.mapApp`, an action (`open a map app`): TalkBack says "Double-tap to open a map app" (not checked on a device in each language) | a visually hidden span after the label: `directions.hint.opensNewTab` (`Opens Google Maps in a new tab`) |
| Role | Button (`.isButton`), Link trait not needed | `Role.Button` | a link (`<a>`) |
| Focus order | You line's button comes before FROM (A), or right after FROM (B); then TO, then swap | same | same, Tab order |
| Large text | The glyph scales with its text; at accessibility sizes the line wraps and the glyph stays on its first line | same at 200 % | same at 200 % zoom |
| Contrast | `ink2` on `bg`: 5.4 (light) / 7.3 (dark), measured AA ([tokens.md](tokens.md)) | same tokens | same tokens |
| Motion | None. No animation, no haptic | none | none |
| Keyboard | Mac: focusable, Space/Return opens | — | focusable link, Enter opens |

The route still reads as one element where it does today; the button is a
separate element after it.

## Strings

In the engine catalog (`service/fixtures/strings/*.json`, keys
`directions.*`, built 2026-12-08). Machine translations, unreviewed, like
every other language ([localization.md](../localization.md)). App names
are brands: English everywhere except Chinese, which uses Apple's and
Google's own Chinese names.

| Key | en | es | zh-Hant | zh-Hans | tl | vi |
|---|---|---|---|---|---|---|
| `directions.label` | Directions to {terminal} | Cómo llegar a {terminal} | 前往{terminal}的路線 | 前往{terminal}的路线 | Direksyon papunta sa {terminal} | Chỉ đường đến {terminal} |
| `directions.hint.choose` | Choose a map app | Elige una app de mapas | 選擇地圖 App | 选择地图 App | Pumili ng map app | Chọn ứng dụng bản đồ |
| `directions.hint.opens` | Opens {app} | Abre {app} | 開啟{app} | 打开{app} | Bubuksan ang {app} | Mở {app} |
| `directions.hint.opensNewTab` (web) | Opens {app} in a new tab | Abre {app} en una pestaña nueva | 在新分頁開啟{app} | 在新标签页中打开{app} | Bubuksan ang {app} sa bagong tab | Mở {app} trong thẻ mới |
| `directions.hint.mapApp` (Android, an action heard after "Double-tap to") | open a map app | abrir una app de mapas | 開啟地圖 App | 打开地图 App | buksan ang isang map app | mở ứng dụng bản đồ |
| `directions.sheetTitle` (iPhone, iPad) | Open directions in | Abrir indicaciones en | 用哪個 App 開啟路線 | 用哪个 App 打开路线 | Buksan ang direksyon sa | Mở chỉ đường bằng |
| `directions.setting` (iPhone, iPad, web) | Directions open in | Indicaciones en | 開啟路線的 App | 打开路线的 App | Bubukas ang direksyon sa | Mở chỉ đường bằng |
| `directions.settingAsk` (iPhone, iPad) | Ask next time | Preguntar la próxima vez | 下次再問 | 下次再问 | Itanong sa susunod | Hỏi lần sau |
| `directions.settingLine` (iPhone, iPad, web) | The map app gets only where the boat leaves from and how you're getting there. | La app de mapas solo recibe de dónde sale el barco y cómo llegas. | 地圖 App 只會收到開船地點和你的交通方式。 | 地图 App 只会收到开船地点和你的出行方式。 | Ang natatanggap lang ng map app ay kung saan aalis ang barko at kung paano ka pupunta. | Ứng dụng bản đồ chỉ nhận nơi tàu rời bến và cách bạn đến đó. |
| `directions.app.appleMaps` | Apple Maps | Apple Maps | Apple 地圖 | Apple 地图 | Apple Maps | Apple Maps |
| `directions.app.googleMaps` | Google Maps | Google Maps | Google 地圖 | Google 地图 | Google Maps | Google Maps |
| `directions.app.waze` | Waze | Waze | Waze | Waze | Waze | Waze |

The platforms read these through the engine (`Directions.words`,
`Directions.appName`, or `tr` for a plain lookup), never their own string
files; `Cancel` is the system's. The web's `Automatic ({app})` reuses its
existing `settings.automaticIs`.

## Privacy

- **What leaves the device, and to whom:** on a tap, the map app the
  rider picked (or the system's default maps app on Android) receives the
  terminal's public coordinates, the mode and (Apple Maps) the terminal's
  name. WhenBoat sends nothing itself and never passes a position; the map
  app works out the route from its own location, under its own permission
  and privacy policy. On the web the browser opens Apple's or Google's
  site or app, with no `Referer`.
- **Stored:** the iPhone and iPad choice (`directionsApp` in the settings
  file) and the web's (`directionsApp` in `wb:prefs`). On the device only.
- **New request (web only):** `/data/sfbay-travel.deflate` now loads on
  every board visit that draws the button, not only with the location
  switch on. Same origin, same file for everyone, no position. The
  inventory row for it changes from "Only while that switch is on" to
  include this, and its "tells Cloudflare the switch is on" note goes
  (every visit fetches it now).
- **Store labels unchanged:** App Privacy "collect" means sent off the
  device to WhenBoat or its partners; nothing is. Play Data safety: a
  user-initiated hand-off of public data the rider expects to share. Both
  are listed in
  [store-worksheet.md](../release/store-worksheet.md) as "no change".
- **On the privacy page** (`web/src/pages/privacy.md`, `### Directions`,
  added 2026-12-08):

  > **Directions.** If you tap the directions button, WhenBoat opens the
  > map app you chose (Apple Maps, Google Maps or Waze; on Android, your
  > maps app; on the web, Apple's or Google's site or app) with the
  > terminal's location and how you're getting there. WhenBoat sends
  > nothing itself and never passes on where you are; the map app works
  > out the route from your position under its own privacy policy. Your
  > choice of map app is stored only on your device.

  And in [privacy/inventory.md](../privacy/inventory.md) (added
  2026-12-08): a row in the
  on-device table for `directionsApp` (Apple settings file, `wb:prefs`;
  Android stores nothing), a note under Location that directions hand the
  terminal's coordinates (never the rider's) to the chosen app, the
  changed travel-table request row, and `LSApplicationQueriesSchemes`
  under permissions-like declarations (it grants nothing; it lets the app
  ask whether Google Maps or Waze is installed, and the answer never leaves
  the device).

## Engine and fixtures (built 2026-12-08)

| Function | TypeScript (`web/src/lib/engine/directions.ts`) | Swift (`WhenBoatKit/Directions.swift`) | Kotlin (`:core` `engine/Directions.kt`) | Fixture group |
|---|---|---|---|---|
| The point | `directionsPoint` | `Directions.point` | `Directions.point` | `points` |
| The coordinate | `directionsCoordinate` | `Directions.coordinate` | `Directions.coordinate` | `coordinates` |
| The link | `directionsLink` | `Directions.link` | `Directions.link` | `links` (every app × walk, bike, drive, other, auto; German locale; special characters) |
| The words | `directionsWords`, `directionsAppName` | `Directions.words`, `Directions.appName` | `Directions.words`, `Directions.appName` | `words` (all six languages) |
| A tap, the sheet's and Settings' apps | — | `Directions.tap`, `choices`, `settingsChoices` | — | `choices` (Swift only) |
| The web's app | `webDirectionsApp` | — | — | `web` (TypeScript only) |

Every function takes the way as a plain string (FROM's, [The
way](#the-way-froms-own)), so the removal of `auto` in 1.1 changes nothing
here (a leftover `auto` walks; pinned by `leftover-auto-is-walk`, `apple-auto`,
`google-auto`, `waze-auto`, `geo-auto`, `leftover-auto-is-not-drive`).

Tests: `web/test/directions.test.ts`,
`apple/WhenBoatKit/Tests/WhenBoatKitTests/DirectionsFixtureTests.swift`,
`android/core/src/test/kotlin/dev/whenboat/core/DirectionsFixtureTest.kt`.

## Tests with the screens (step 2)

Planned before the build; what each platform built and what it doesn't
test is in its platform page (linked at the top).

- **Apple:** a unit test for `MapAppAvailability` with a fake opener; the
  tap flow (`.open` opens without a sheet, `.ask` shows it, a pick saves,
  Cancel doesn't); Settings hides the row with only Apple Maps; the Info.plist
  of WhenBoat and Woodstock carries both schemes and the widgets don't
  (`ProjectConfigTests`); `HereChecksTests`-style source checks that no
  glance surface (widgets, Live Activity, watch, intents) references
  `Directions`; screenshots: placement A and B, light, dark, AX5, 320 pt,
  iPad popover, Woodstock, the Mac window.
- **Android:** a Robolectric test of the chain with a fake `startActivity`
  (non-browser success; first throws → `geo`; both throw → browser; all
  throw → nothing), the flag only on API 30+; Compose tests for placement
  A and B, the `contentDescription`, the 48 dp target; Roborazzi goldens
  re-recorded (WhenBoat and Woodstock, light, dark, 200 %), every changed
  PNG opened; `WoodstockSurfacesTest` unchanged.
- **Web:** unit tests for the link in the drawn markup (`href`, `target`,
  `rel`, `aria-label`); e2e for placement A and B, the Settings select
  (Automatic, a pick, Reset), the language switch relabelling it, and
  `privacy.spec.ts` with the travel table now fetched without location.
- **Every platform:** no button when the table lacks FROM; the button
  follows a swap of direction to the new FROM.

## Out of scope (v1)

Widgets, complications, the Live Activity and Dynamic Island, the watch,
Siri and App Shortcuts, notifications, the reminder sheet, the timetable,
the TO terminal, a long-press menu ("Open in…" one-off), MapQuest, Citymapper
and Transit, Google `place_id` labels, turn-by-turn.

## Sources

The research behind this page (URL forms, AASA checks, `canOpenURL`
limits, Android intents, store definitions), 2026-12-08: Apple's unified
Maps URLs and `MKMapItem` docs, Google Maps URLs and its iOS URL scheme,
Waze deep links, Android's common and Google Maps intents and package
visibility, and the App Privacy and Data safety definitions.

<!-- files -->

## Code that follows this page

- **Apple:** [AppModel+Directions.swift](../../apple/WhenBoat/App/AppModel+Directions.swift), [Directions.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Directions.swift), [DirectionsButton.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/DirectionsButton.swift), [DirectionsFlow.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/DirectionsFlow.swift), [DirectionsOpener.swift](../../apple/WhenBoat/Services/DirectionsOpener.swift)
- **Android:** [Directions.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Directions.kt), [DirectionsButton.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/DirectionsButton.kt), [DirectionsUi.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/DirectionsUi.kt), [OpenDirections.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/OpenDirections.kt)
- **Web:** [directions-ui.ts](../../web/src/lib/client/directions-ui.ts), [directions.ts](../../web/src/lib/engine/directions.ts), [journey-ui.ts](../../web/src/lib/client/journey-ui.ts)

<!-- /files -->
