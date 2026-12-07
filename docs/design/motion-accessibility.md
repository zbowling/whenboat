# Motion and accessibility

## Motion
- **Only one animation:** when the answer switches to a different sailing,
  the panel's text cross-fades over 200 ms ease-in-out.
- **Reduce Motion** (iOS/macOS), animator scale 0 (Android) and
  `prefers-reduced-motion` (web) all mean no animation; the switch is
  immediate.
- **Never:** a splash screen, a bobbing boat, a moving wave, a per-second
  countdown in the app, or animated loading skeletons.
- System timers, in the Live Activity and Dynamic Island, are the OS's own
  and are allowed.

**Boat progress: studies in progress, see
[studies/motion/spec-draft.md](studies/motion/spec-draft.md).** That draft
proposes turning the panel's wave into a timetable countdown track (the
boat stepping once a minute toward a pier, a hedged `5:20 likely boarding`
label, and a very slow drifting wave as a "the clock is running" cue, with
a Wave motion switch and full Reduce Motion equivalents). Nothing in it is
approved or built. Until it is, the rules on this page stand.

## Text size
- Everything scales with Dynamic Type, Android font scale or browser zoom.
  Caps are in [tokens.md](tokens.md).
- **At accessibility sizes (AX1+)**, the answer panel comes **first**,
  directly under the masthead. The route follows it, capped at AX2.
- No truncation of terminal names at any size. Rows wrap their middle
  column.

## Screen readers
- The answer panel is one element. Its label is the engine's spoken
  summary, e.g. "Leave in 12 minutes. Leave by 5:00 PM for the 5:20 PM
  ferry. Next option: leave at 5:45 PM." Its trait is "updates frequently".
- The route is one element: "Evening. From … to …".
- Rows read "5:20 PM ferry, leave by 5:00 PM, reminder set for 5:00 PM".
- Icon-only buttons have labels: Settings, Switch direction, Dismiss.
- Timetable section headers are headings.

## Contrast
- Every text pair meets AA in light, dark and both increased-contrast sets
  ([tokens.md](tokens.md)).
- Status is never color alone: cancelled shows the word plus a strike;
  armed shows a filled bell plus "Reminder set".

## Other
- **Keyboard (Mac, iPad, web):** Space flips direction, ⌘R refreshes, ⌘T
  opens the timetable, Esc closes sheets. Focus returns to the control that
  opened a sheet.
- **RTL:** mirror the layout. The route line stays on the leading edge.
  Times stay left-to-right.
- **24-hour clock:** follows the system setting, overridable in Settings.
