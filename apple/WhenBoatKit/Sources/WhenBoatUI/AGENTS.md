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
