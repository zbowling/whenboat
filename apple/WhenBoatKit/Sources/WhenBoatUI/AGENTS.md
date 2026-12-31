# The design system

The colors, type, wave, boat, rows and track that the app, the widgets, the menu bar and the watch all draw with.

A component takes the engine's words and values and lays them out. It never makes a
word or computes a time: that is [WhenBoatKit](../WhenBoatKit/AGENTS.md)'s. A screen
that needs `AppModel` goes in the app's [Views](../../../WhenBoat/Views/AGENTS.md).

Start with [Theme.swift](Theme.swift), the tokens, then
[Components.swift](Components.swift) and, for the boats on the wave,
[TrackFoot.swift](TrackFoot.swift). The design:
[tokens](../../../../docs/design/tokens.md),
[components](../../../../docs/design/components.md) and the
[`whenboat-design`](../../../../.agents/skills/whenboat-design/SKILL.md) skill.

## Tokens

- Colors and fonts come only from `Theme.swift` (`WB.*`, `Font.wb*`): Helvetica
  Neue, one sky panel, one blue accent, one boat on the wave.
- `WBVariant.current` picks WhenBoat's tokens or Woodstock's. A component that both
  apps draw takes a role (`accent`, `lead`, `dot`, `number`, `sea`, `wave`,
  `routeLine`, `boat`, `boatEdge`), never `WB.blue`. In WhenBoat each role is the
  token it replaced.
- `MarkPaths.swift` is generated from `web/brand` by `make assets`. Never edit it.

## Text

- **Joined parts:** lay out a string joined with ` · ` in `DotSeparatedText`, so no
  line starts or ends with the dot.
- **Tight type:** never write a negative `.tracking` or `.kerning`. Use
  `Text(_:innerTracking:)` ([TrackedText.swift](TrackedText.swift)). SwiftUI's own
  also takes the amount off the last glyph and clips the text to its frame, which
  cut the right edge off the `8` of `Leave here in 18 min`.
  - SwiftLint's `negative_tracking` refuses it. The one exemption is the system
    timer, `Text.leaveTimer`: it can't be attributed, and its -0.02 em stays within
    a tabular digit's side bearing.
  - `TrackedTextTests` renders every last digit at every number size, each headline
    word that ends a wrapped line, and the timer, cut at the frame's right edge, and
    expects the same pixels.
  - A glyph before a space or a line break keeps its advance too: the space takes
    the amount.

## The track

Spec: [track-continuum.md](../../../../docs/design/track-continuum.md). Detail:
[platforms/apple.md](../../../../docs/platforms/apple.md#boat-progress-the-answer-panels-track-iphone-ipad-mac).

- The engine places every sailing by time alone. `TrackFoot` and the other `Track…`
  files draw them.
- **A change of way moves only the buoy** (600 ms, sine). The boats' looks change as
  it crosses them, and the light hops at `Engine.continuumLightHop`. No boat moves,
  appears or vanishes (`TrackContinuumViewTests`).
- A tap or a resting pointer shows the engine's caption, tied to its glyph, in the
  reserved lane (`laneCaptions`). A tapped glyph also wobbles, never under Reduce
  Motion and never along the rail (`TrackPlay.swift`).
- **For VoiceOver** the foot is a group labelled `rail.groupLabel`, with one button
  for each drawn glyph that speaks `mark.spoken`, in the engine's order. It is never
  a value or a progress bar.
- Every word is the engine's.
- Motion never reads the injected clock for timing (`FrameClock`). Only a departed
  boat's drift and the answer's validity use it.
- Widgets, the Live Activity, the watch, Siri and the menu-bar label keep the static
  `WaveFoot` and `answer.spoken` (`TrackSourceChecks`).
- `-WBTrackStill YES` (Debug) freezes it and keeps a caption for screenshots
  (`apple/scripts/track-screenshots.sh`).

## The Live Activity's colors

Every color in it comes from one `LivePalette`, read from the environment, never a
`WB.*` token. A dynamic token can resolve in another appearance than the ground
behind it, and the words are then unreadable (`LivePaletteTests`;
[live-activity.md](../../../../docs/domain/live-activity.md#colors)).

<!-- files -->

Up: [apple](../../../AGENTS.md)

## Files, by the doc they follow

### [Setting both ends of the trip](../../../../docs/design/arrive-by.md)

- [RouteEndRow.swift](RouteEndRow.swift): One end of the trip on the main screen, where the rider leaves from or when they need to be there

### [Components](../../../../docs/design/components.md)

- [BusyPeople.swift](BusyPeople.swift): How full a boat usually is, drawn: people, the bike warning and the past trips
- [Components.swift](Components.swift): Calm v3 "Sky panel" components
- [DotSeparatedText.swift](DotSeparatedText.swift): An engine string whose parts are joined by ` · ` (`Leave work by 5:00 · 5:20 ferry`, `EVENING · OUTSIDE COMMUTE HOURS · FROM`), laid out so no line starts or…
- [ParkingFill.swift](ParkingFill.swift): How full a lot is, drawn: the bar and the hour chart
- [RouteViews.swift](RouteViews.swift): Two stops joined by a dashed ferry line (hollow FROM dot, filled TO dot), with the direction caption on the FROM label and the round flip button
- [Rows.swift](Rows.swift): One upcoming sailing: departure, the engine's row words (`leave 5:00`, `cancelled`, `leave now · might make it`, …), optional bell
- [SailingTable.swift](SailingTable.swift): The timetable as a table: Leave, Departs, Arrives and, when a listed row has one, Likely boat

### [Directions to the terminal](../../../../docs/design/directions.md)

- [DirectionsButton.swift](DirectionsButton.swift): The directions button: one quiet `ink2` glyph the size of the text beside it, at the right end of the journey line's row or after the FROM name's first line

### [Getting there on the main screen (the mode row)](../../../../docs/design/mode-picker.md)

- [TravelModeRow.swift](TravelModeRow.swift): The mode row: Settings' `Getting there` choices as four glyphs in the engine's order, each segment at most 64 pt wide, between the journey line and FROM…

### [Motion and accessibility](../../../../docs/design/motion-accessibility.md)

- [Moves.swift](Moves.swift): The small moves: what appears pops in, what goes away pops out, and what is left glides to its new place

### [Tokens](../../../../docs/design/tokens.md)

- [MarkPaths.swift](MarkPaths.swift): The boat mark's outlines
- [Theme.swift](Theme.swift): The design tokens in Swift: colors, type, space, and the parts of each that Woodstock changes
- [TrackedText.swift](TrackedText.swift): Tightens the space between a text's characters without cutting off the last one

### [The track continuum (the stable rail)](../../../../docs/design/track-continuum.md)

- [TrackCaption.swift](TrackCaption.swift): The caption lane's views: a tap's caption, `Likely boarding` at the berth, the still frame the render tests draw, the Core Text measurement that reserves the…
- [TrackDrawing.swift](TrackDrawing.swift): The track's drawing (the stable rail, docs/design/track-continuum.md §4 and §5): one `TrackFrame` on a `Canvas`
- [TrackFoot.swift](TrackFoot.swift): The answer panel's foot, drawn as the track continuum: the wave, every sailing in the window by time alone, the leave-by buoy, the plank pier, and the caption…
- [TrackFrame.swift](TrackFrame.swift): The track scene's values (the stable rail, docs/design/track-continuum.md §4): how a change is shown, a glyph and the buoy as `TrackScene` keeps them, the…
- [TrackMotion.swift](TrackMotion.swift): Boat progress on the answer panel's foot, the track continuum (the stable rail, docs/design/track-continuum.md §4): the motion model's values
- [TrackPlay.swift](TrackPlay.swift): The tap on the track (the stable rail, docs/design/track-continuum.md §4 and §5, keeping the motion spec's §17.1 numbers): a tap on a boat or the buoy shows…
- [TrackScene.swift](TrackScene.swift): The track's scene, the stable rail: the engine's successive rails turned into glyphs and tweens

### [Woodstock by WhenBoat](../../../../docs/design/woodstock.md)

- [Mark.swift](Mark.swift): The WhenBoat logo mark (supplied, web/brand/whenboat-wake.svg) as a native vector: crisp at every size, tintable, and usable in widgets, complications and the…

### [Advisories (owner-written banners)](../../../../docs/domain/advisories.md)

- [Advisory.swift](Advisory.swift): The advisory banner and the notices list

### [Live Activity: the leave countdown and "On my way"](../../../../docs/domain/live-activity.md)

- [LiveGlyphs.swift](LiveGlyphs.swift): The Live Activity's compact glyph: it says what the number beside it counts to, so the meaning never changes without a visible sign
- [LivePalette.swift](LivePalette.swift): The Live Activity's colors: one set of plain sRGB values, chosen once per presentation from one reading of the appearance, and handed to every view in it with…

### [Route alerts: a notification when a route has a problem](../../../../docs/domain/route-alerts.md)

- [RouteBell.swift](RouteBell.swift): The bell after TO's name: route alerts for the route on screen, filled while they are on

### [Arrive by: the boat for a time](../../../../docs/flows/arrive-by.md)

- [ArriveProblem.swift](ArriveProblem.swift): Over the answer when no boat gets the rider there in time: why, and the boat they may be on

### [Apple: iPhone, iPad, Mac, widgets and watch](../../../../docs/platforms/apple.md)

- [TimetableCentering.swift](TimetableCentering.swift): Which row the full timetable centers, and when it moves
- [TopBand.swift](TopBand.swift): The strip beside a status area that covers only the top trailing corner: an iPhone Duo open and upright
- [TwoColumns.swift](TwoColumns.swift): The answer column, a 1 pt rule and the full timetable, side by side

### [Surface map: every place WhenBoat shows or speaks an answer](../../../../docs/surfaces.md)

- [SheetStop.swift](SheetStop.swift): Where the Live boats sheet rests over the map on a phone, as a share of the tab's height (Android's `SheetStop` and the web board's `live-sheet.ts` have the…

<!-- /files -->
