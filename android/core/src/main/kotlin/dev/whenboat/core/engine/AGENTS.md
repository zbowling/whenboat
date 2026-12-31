# The engine

Every answer, row, notification and spoken line on Android is worked out here, as pure Kotlin that any test can run.
Nothing here may import Android, read the system clock, touch a file or ask the network: the app hands in a board, a plan and an instant.
Models of what the service sends are next door in [model/Contract.kt](../model/Contract.kt); screens and storage are in [the app](../../../../../../../../app/src/main/kotlin/dev/whenboat/app/ui/AGENTS.md).
Start with [Answer.kt](Answer.kt), the leave-time engine, then [Trip.kt](Trip.kt) for which trip is on screen and [Reminder.kt](Reminder.kt) for alerts.

## Changing a rule

- The cases in `service/fixtures/` are the spec. Change `service/fixtures/build.mjs` first, run `make fixtures`, then make Kotlin, Swift and TypeScript pass. Never take an expectation from this code.
- Keep every fixture green in 12-hour and 24-hour time.
- What each function is called in Swift and TypeScript is in the feature skill's [platform map](../../../../../../../../../.agents/skills/whenboat-feature/references/platform-map.md). Rules for a region with several operators are in [leave-time.md](../../../../../../../../../docs/domain/leave-time.md#several-operators) and pinned by `service/fixtures/operators/cases.json`.
- A step with a `Flow:` comment changes together with its page in [docs/flows/](../../../../../../../../../docs/flows/README.md).
- [EngineCatalog.kt](EngineCatalog.kt) is generated from `service/fixtures/strings/`. Never edit it by hand.

## Words

- Every function that words something takes the language and the 12- or 24-hour clock, and fills a template from the catalog ([localization.md](../../../../../../../../../docs/localization.md#engine-strings-one-catalog-three-engines)).
- Never compare against or take apart English text. [Layout.kt](Layout.kt) splits a headline by reading the catalog's own template.
- In a regular expression, escape both braces (`\{\w+\}`), or the app crashes at launch with every test green ([why](../../../../../../../../AGENTS.md#words)).

## Location

- `Fix`, `Band`, `Held` and `Here` print redacted, so a position never reaches a log. Keep it so for any new type that holds one ([android.md](../../../../../../../../../docs/platforms/android.md#architecture)).
- The straight line to a terminal is a lower bound and a lookup key, never a travel time ([leave-time.md](../../../../../../../../../docs/domain/leave-time.md#access-estimates-optional)).

## Two versions of the same thing

- The rail under the answer is [TrackContinuum.kt](TrackContinuum.kt). [Track.kt](Track.kt) is the older model: the app takes only its `panelSpoken` and its resting `boarding` label from it.
- The live countdown and On my way read `liveContent` in [Live.kt](Live.kt). `liveCountdownText` in [GlanceText.kt](GlanceText.kt) is the older line, which only tests call.
