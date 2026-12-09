# Adding a way of getting there (a travel mode)

> **Written on `main` on 2026-12-07; bike was then built this way (scope
> B) for build 4**, so bike is now the worked example
> ([travel-time.md "Bike"](../domain/travel-time.md#bike), owner questions
> B1 to B11, and the `bike-*` fixture cases) and the next new mode (a
> scooter) follows it. A worked case of
> [add-a-feature.md](add-a-feature.md) for one kind of change that is
> easy to get wrong. The owner decides first: [product.md](../product.md)
> says WhenBoat doesn't compare modes.
>
> **Since 1.1 (owner decision 2026-12-08) every choice is explicit**: the
> automatic `Walk or drive` (`auto`) was removed, so a new mode is a fifth
> plain choice, never a rule that picks between modes for the rider. Taking
> a mode *out* is the same list in reverse; `Walk or drive`'s removal is the
> worked case (fixtures and strings first, a once-only settings migration
> of the stored value on each platform, the glyph, the row's tests and
> screenshots). The way of getting there is remembered per terminal, so a
> stored `auto` became walk, with Drive at each terminal the rider drove to
> (`migration/cases.json` `gettingThere`).

## Pick the scope first

| Scope | What riders get | What it needs |
|---|---|---|
| **A. Typed minutes only** | A new `Getting there` choice (or the mode folded into `Bike, bus or another way`). The rider's typed or learned minutes; no estimate from location. | Spec, fixtures, the three engines' `GettingThere`, the footnote word, settings. No table change. |
| **B. Estimated** | An estimate from where you are, like walk and drive today. | Everything in A, plus a new travel-table layer built with GraphHopper (runs only on the owner's machine, so an agent can't build it), new lookup constants, a location-quality setting per platform, its data sources listed and a table-size check. All UNVERIFIED and for the owner. |

## Three different "mode" types

This is the main trap: three types share the word "mode".

| Type | Meaning | TypeScript | Swift | Kotlin |
|---|---|---|---|---|
| `GettingThere` (setting) | walk, bike (since build 4), drive, other (`auto` until 1.1: a stored one becomes walk, with Drive at each terminal the rider drove to) | `web/src/lib/engine/pace.ts` | `apple/WhenBoatKit/Sources/WhenBoatKit/Pace.swift` | `android/core/src/main/kotlin/dev/whenboat/core/engine/Pace.kt` |
| `TravelMode` (estimate) | walk, drive, bike (since build 4) | `web/src/lib/engine/travel.ts` | `apple/WhenBoatKit/Sources/WhenBoatKit/Travel.swift` | `android/core/src/main/kotlin/dev/whenboat/core/engine/Travel.kt` has **five** values (walk, bike, drive, transit, other) with an `estimated` flag: same name, different meaning |
| `AccessMode` (footnote word, legacy commutes, browse) | walk, bike, drive, transit, other | `web/src/lib/engine/types.ts`; the board's `Mode`, `MODES` and `BrowseMode` in `web/src/lib/client/prefs.ts` | `apple/WhenBoatKit/Sources/WhenBoatKit/Direction.swift` (still used by the live engine: `Plan.mode`, the footnote words) | a second copy in the app: `android/app/src/main/kotlin/dev/whenboat/app/settings/AppSettings.kt` |

Unknown `gettingThere` values fall back to walk in all three engines
(`service/fixtures/pace/cases.json`). Every settings UI renders the
engine's option list (`GETTING_THERE` in `service/fixtures/commute-pace.mjs`
pins it), so a new option appears in Settings, and in the main screen's
mode row ([design/mode-picker.md](../design/mode-picker.md)), with no UI
string work. It does need a **glyph on all three platforms**: the row has
no labels on screen, so the glyph is the whole visible choice (and a fifth
or sixth segment still fits at 320: 48 each). The glyph maps are exhaustive, so
the compiler finds them: Apple `TravelModeRow.symbol` (WhenBoatUI, also
Settings' glyph), Android `gettingThereGlyph` (`ui/TripSettings.kt`,
Settings and the row), and the web's `GLYPHS` in `web/src/pages/index.astro`
(a `Record<GettingThere, …>`, so `astro check` fails until it has one;
Android's line icon's own paths, drawn inline).

## Hard-coded walk/drive branches

A grep finds over a hundred places that assume walk and drive are the
only estimated modes.
Kotlin's `when` blocks are exhaustive, so the compiler finds those (`Pace.kt`
`gives`, `app/live/LiveTripMode.kt`). **Swift ternaries and TypeScript
comparisons are not**; search for `== .walk ?`, `== .drive ?`,
`=== "drive"` and `mode == .drive`. Known sites that would quietly send a
new mode down the walk or drive path:

- `apple/WhenBoatKit/Sources/WhenBoatKit/Travel.swift`: `layer(_:)` (twice)
  and the footnote word
- `apple/WhenBoatKit/Sources/WhenBoatKit/HereLocation.swift`: accuracy per
  mode
- `apple/WhenBoatKit/Sources/WhenBoatKit/Near.swift`: `noNetPad`
- `apple/WhenBoatKit/Sources/WhenBoatKit/HereController+Trip.swift`:
  `accessMode`
- `apple/WhenBoat/App/AppModel+Live.swift` (`liveMode`) and
  `apple/Shared/App/SharedIntents.swift`: the On my way and Live Activity
  mode
- `apple/WhenBoat/Services/CoreLocationProvider.swift`:
  `.automotiveNavigation` vs `.fitness`
- `web/src/lib/client/prefs.ts`: the browse mode
- `service/src/lib/travel/format.ts` (fixed `walk` and `drive` layers,
  `checkTable`) and `service/tools/lib/travel-build.ts` (`PROFILES`)
- Two that bike's journey line hit (build 4): its leg
  word (`if Drive "drive" else "walk"` in Kotlin's `Journey.kt`, the raw
  mode name in Swift and TypeScript, where the footnote says `bike ride`)
  and the fix's limits (`youLocation` held a cyclist to the walk's 300 m
  and 3 m/s; the callers passed `.drive : .walk`). Any new surface that
  reads a mode: use the engine's mode word (`modeWord`, `TravelMode.word`)
  and the mode's own limits (`TRAVEL_LIMITS`, `TravelConstants.layer`,
  `TravelTuning.maxRadiusMeters` / `movingAboveMps`), never a ternary.

## A new enum value is a shape change for older readers

- Swift `TripEstimate.mode` (`TripMemory.swift`) sits inside the trip list,
  which `TripDevice.swift` decodes with `try?` as a whole. An older build
  that meets an unknown mode drops **all** trip memory.
- `TripLeg.mode` travels in the trip decision to the watch, which decodes
  the whole decision with `try?` (`apple/WhenBoatWatch/WatchApp.swift`). An
  older watch would drop the decision.
- The travel table carries `apiVersion` (`TRAVEL_API_VERSION` in
  `service/src/lib/travel/constants.ts` and `web/src/lib/engine/travel.ts`).
  A new layer that older apps can't read needs a version bump, and older
  apps then treat the whole table as missing (`noTable`, so typed minutes
  only; `travel/cases.json` pins `apiVersion` 2 → `noTable`). Bumping it
  turns off walk and drive estimates in every older build too.

Do one of: decode unknown values tolerantly (with a fixture that proves
it), or store the new value under a new key. Settings schemas: Swift 6
(`Settings.swift`), Kotlin 10 (`AppSettings.kt`), web prefs 9 (`prefs.ts`);
removing a value needs a step that rewrites it (as `auto` → per-terminal
choices).

## Steps

1. **Spec.**
   - [commute-model.md](../domain/commute-model.md): "Getting there"
     (`mode()`, the labels table, the mode row), "Settings",
     "Stored shape",
     the usual time, `atFrom`.
   - B only: [travel-time.md](../domain/travel-time.md): the lookup
     constants (`maxAge`, `maxRadius`, `maxSpread`, `noNetPad`, the
     `moving` cutoff: walk above 3 m/s, bike above 12 m/s, drive none;
     a new mode needs its own), the format, precompute, the footnote and
     reach strings (`Can't walk to …`, `Can't bike to …`: a new mode needs
     its own form), and the accuracy table
     under "Opt-in and permissions".
   - [live-activity.md](../domain/live-activity.md) for On my way's words.
   - Decide whether the boarding-line allowance applies (`usualTakesLine`
     in `pace.ts` covers drive only).
2. **Fixtures.**
   - `service/fixtures/commute-pace.mjs`: `GETTING_THERE`, the `mode-*`,
     `usual-*`, footnote (`foot(…)`), `atFrom` and refresh cases.
   - `service/fixtures/build.mjs` itself, not a module: the `travel/`
     constants per mode and lookups (search `maxAgeSeconds`), the reach
     strings (`CANT`, `CANNOT_WALK_ROW`), the `here-*` scenarios, the
     reminders and `labels.footnotePlans`.
   - `live-content.mjs`, `commute-migration.mjs`.
   - Then `make fixtures` and `node service/fixtures/build.mjs --check`.
3. **Engines:** the three types above, then `travel.ts` / `near.ts` /
   `pace.ts`, `Travel*.swift` / `Near*.swift` / `Pace*.swift`, `Travel.kt`
   / `Near*.kt` / `Pace*.kt` / `Here.kt`, and every hard-coded branch.
4. **B only, the table:** routing config in `service/travel/`
   (`graphhopper.yml`, `*_lo.json`, `no_*.json`), `PROFILES` in
   `service/tools/lib/travel-build.ts`, `service/src/lib/travel/format.ts`,
   then `npm run travel -- build` on the owner's machine and `ship` to the three
   copies (`apple/WhenBoat/Resources/Travel/`,
   `android/app/src/main/assets/travel/`, `web/public/data/`). See
   [service/AGENTS.md](../../service/AGENTS.md).
5. **B only, location per mode:** `HereLocation.swift`,
   `CoreLocationProvider.swift` (`CLLocationUpdate` configuration),
   `android/app/src/main/kotlin/dev/whenboat/app/here/LocationSource.kt`
   (priority and quality), `web/src/lib/client/location.ts`.
6. **Surfaces.**
   - Settings: `apple/WhenBoat/Views/TimingSettingsSection.swift`,
     `android/app/src/main/kotlin/dev/whenboat/app/ui/TripSettings.kt`,
     `web/src/components/SettingsDialog.astro` and
     `web/src/lib/client/settings-ui.ts`.
   - The main screen's mode row: a glyph per platform (above); the row's
     tests count four segments (Apple `LocationTests.testGettingThereRow`,
     Android `TravelModeRowTest`, web `e2e/mode-row.spec.ts`) and need the
     new one. Re-record the `getting-there-*` screenshots.
   - The main screen footnote, the reminder sheet, On my way
     (`AppModel+Live.swift`, `app/live/LiveTripMode.kt`).
   - Woodstock: Apple reuses `TimingSettingsSection(companion: true)` (it
     is in Woodstock's `sources` in `apple/project.yml`), so a new option
     reaches WS automatically, and its mode row is the shared
     `GettingThereRow`. Android WS shows `TimingSection` when
     `tripModel` is on, which every stored settings file is; the legacy
     `LocationSection` with only Walk/Drive (`browse.mode`) is reached only
     by code-built `AppSettings()` in tests.
7. **Copy that lists the modes in words:** `web/src/pages/privacy.md`
   ("walk, bike, drive, or bus or another way", "whether it was a walk or
   a drive"), `web/src/pages/licenses.md` (B: the routing profile),
   [release/store-worksheet.md](../release/store-worksheet.md),
   [privacy/inventory.md](../privacy/inventory.md).
8. **Verify** with the recipe's steps 9 to 12 and its parity checklist.
