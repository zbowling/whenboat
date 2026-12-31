# Apple scripts

Scripts that build, run, check and photograph the Apple apps on simulators, each explained in the comment it opens with.

Store screenshots and uploads aren't here: they belong to the
[release skill](../../.agents/skills/whenboat-release/SKILL.md). For an ordinary
change, run [`whenboat-verify`](../../.agents/skills/whenboat-verify/SKILL.md)
first.

Start with [run-ios.sh](run-ios.sh), then
[reminder-acceptance.sh](reminder-acceptance.sh), the fullest acceptance run.

## Simulators

- The acceptance and screenshot scripts create their own simulators and delete
  them afterwards. `KEEP=1` keeps them.
- Never reuse or change a simulator you didn't create. `run-ios.sh` launches on
  the one you name, so give it yours (with no name it takes `iPhone 17`).

## What each one checks

| Script | What it does |
|---|---|
| `run-ios.sh` | What `make run-ios` runs: builds, then launches in demo mode at the screenshot instant |
| `reminder-acceptance.sh` | The reminder's grant and deny flows, then the OS queue |
| `woodstock-acceptance.sh` | Woodstock's flows: the switch, AX5, an alert for the other way, no shuttle, the permission row, a horn alert |
| `location-acceptance.sh` | From where you are, both apps: demo screens, the real When In Use question and fix, and a search that finds the position stored nowhere |
| `directions-acceptance.sh` | Directions, both apps, on a new iPhone and iPad. The installed map apps are fake and nothing opens. Then screenshots in light, dark, AX5, Spanish and Traditional Chinese |
| `accessibility-audit.sh` | Both apps on a new iPhone 17 Pro: `performAccessibilityAudit` with every type, and label checks, on every screen, light and dark, at the default text size and AX5 |
| `track-screenshots.sh` | The track's key states, both apps, on a new iPhone and iPad, light and dark |
| `track-motion.sh` | The track in motion on a running clock (`-WBStartNow`), recorded and cut into stills |
| `live-activity-screenshots.sh` | Every state of the Live Activity on a new iPhone 17, on the Lock Screen and in the island, light and dark, and a check that Woodstock offers none. `ONLY=light`, `dark`, `switch` or `more` runs one set. It exits 1 if a state shows other words than asked |
| `timetable-screenshots.sh` | The timetable's own scroll area (`TimetableScrollTests`) on a new iPad and iPhone, light and dark |
| `ends-screenshots.sh` | Both ends of the trip (`EndsTests`) on a new iPhone and iPad, light and dark |
| `watch-picker-screenshots.sh` | The watch's swap and trip picker (`WhenBoatWatchUITests`) on new 46 and 42 mm watches |
| `check-localizations.sh` | Every string the apps show has a translation in es, zh-Hant, zh-Hans, tl, fil and vi (`xcodebuild -exportLocalizations`). CI runs it |
| `filament.sh` | Gets Filament for the [3D map](../BayEngine/AGENTS.md) |

## The accessibility audit

An issue fails the run unless `A11yFindings.notAnIssue` filters it as noise. A
real finding that has to wait goes in `A11yFindings.known`, as an expected
failure.

<!-- files -->

Up: [apple](../AGENTS.md)

## Files, by the doc they follow

### [The track continuum (the stable rail)](../../docs/design/track-continuum.md)

- [track-frames.swift](track-frames.swift): Stills from a recording, for a look at motion that screenshots can't show

<!-- /files -->
