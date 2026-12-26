---
name: whenboat-design
description: Apply and check WhenBoat's calm v3 "Sky panel" design (Helvetica only, blue and white, one sky panel, one playful boat-on-a-wave) on iOS/iPadOS/macOS/watchOS, Android and web. Use this for ANY visual or interaction work in this repo: a new screen, component, widget, Live Activity, Mac menu bar, empty or error state, color or font change, spacing tweak, or screenshot review, even if the request only says "make it look nicer" or names one platform. Restraint is the core of this skill.
---

# WhenBoat design

The design is deliberately calm; a busy earlier version was dropped. Keep
it quiet while making each surface feel finished.

## 1. Read before you draw

1. `docs/design/README.md`: the screen, the calm rules, and links.
2. Then only the deeper page you need:
   - `tokens.md` for colors, type and geometry
   - `components.md` for states
   - `surfaces.md` for widgets, the Live Activity, the watch, the menu bar
     and Android extras
   - `motion-accessibility.md`
3. Look at `docs/design/studies/v3/calm-3.png` (light) and `calm-4.png`
   (dark). That's the target.

## 2. Use the tokens, never literals

| Platform | Tokens live in | Type |
|---|---|---|
| Apple | `apple/WhenBoatKit/Sources/WhenBoatUI/Theme.swift` (`WB.*`, `Font.wb*`) | Helvetica Neue via `Font.custom(_:size:relativeTo:)` so Dynamic Type works |
| Android | `android/app/src/main/kotlin/dev/whenboat/app/ui/theme/WhenBoatTheme.kt`; widget colors in `res/values*/colors.xml` | Arimo, bundled in `res/font/` (Helvetica metrics; Helvetica can't be bundled) |
| Web | CSS custom properties in `web/src/styles/tokens.css` (whenboat.com: `web/site/styles/site.css`) | `"Helvetica Neue", Helvetica, Arial, sans-serif` |

Woodstock by WhenBoat uses the same components with its Harbor-night
palette ([docs/design/woodstock.md](../../../docs/design/woodstock.md)).
Shared views read role tokens (`accent`, `lead`, `dot`, `number`, `sea`,
`wave`, `routeLine`, `boat`, `boatEdge` on Apple; `lead`, `dot`, `num`,
`sea`, `boat`, `boatEdge` on Android), never WhenBoat's blue directly,
unless the view is WhenBoat-only.

If a color or size you need isn't a token, the design probably doesn't need
it. Ask before adding one, and if you do add it, add it on all three
platforms and in `tokens.md`.

## 3. The calm checklist (run it on every screen)

- One surface color besides the page: the answer panel. Are there cards on
  cards? Remove them.
- One accent: blue. Is there a second accent color, or status shown by
  color alone? Fix it. The one exception is the parking lot's fill
  (`docs/design/tokens.md` "Fill"), always beside its words.
- One playful element: the boat on the wave, which on the app's answer
  panel is the track (boats, the buoy, the pier, the lingering boat and the
  tap wobble of the motion spec). Is there any other decoration, such as
  flags, wheels, stamps, chips, badges, patterns or gradients (but the parking fill)? Remove it.
- One typeface: Helvetica everywhere, except the logo.
- Strings come from the engine, verbatim. Did you rephrase, abbreviate or
  add copy? Revert it.
- Motion: the small moves (`docs/design/motion-accessibility.md`: pop in,
  pop out, glide, each under half a second, through the platform's one
  `Moves` file), plus the track's motion on the app's answer panel only
  (`docs/design/studies/motion/spec-draft.md`: ambient drift and bob,
  sail-offs, the playful wobble and splash). A hard cut on
  a tap or an arrival is a bug. Nothing moves under reduced motion, and the
  track not with Wave motion off; widgets, the Live Activity, the watch
  and the menu-bar label stay static.
- Accessibility sizes: the answer goes first, and nothing truncates.
- Contrast: only token pairs, which are all measured AA.

## 4. Verify by looking

Render the surface at the fixed instant (demo mode, Mon 2026-12-07 16:48
PT) in light, dark, 24-hour and the largest text size. Use the recipes in
`.agents/skills/whenboat-verify/references/acceptance.md`. **Open the PNGs
and compare them with the v3 studies.** Check alignment to the 24/16
gutters, whether any text clips or truncates, and whether the boat sits on
the crest. Then ask: could someone call this busy? Save the final
screenshots to `docs/screenshots/<platform>/`.

## 5. When the design itself changes

Update `docs/design/*` first (and `history.md` if the direction moves;
write it with [`whenboat-writing`](../whenboat-writing/SKILL.md)),
then the tokens on every platform, then the screenshots. Show the owner
real-sized before and after renders with identical content. Taste decisions
are theirs.
