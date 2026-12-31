# App content: words and settings without an update

**The rider's question.** "Why does it say it better today? I didn't update
anything." The apps come with their words and settings, and use a newer app
pack when they have one.

**What goes in.** The app pack that came with the app, and one downloaded
from WhenBoat's API.

```mermaid
flowchart LR
  B[Pack in the app] --> N{Higher revision}
  D[Downloaded pack] --> N
  N --> W[Words over the built-in ones]
  N --> S[Settings over the built-in ones]
  N --> R[Rules as a script, with the built-in ones behind them]
  A[WhenBoat's API] -->|after a sync, for the next start| D
```

Rules: [content-packs.md](../domain/content-packs.md#the-app-pack). Fixtures:
`service/fixtures/content/app.json` and `rules.json`.

## Steps

### Use the newest app pack

The app reads its own copy and the downloaded one, and uses the higher
revision until it ends. On iPhone, iPad and Mac the widgets read the same two.
The watch has neither, and uses the words and settings built into it.
Not on: Web. The board ships both with each deploy.

<!-- code -->
- Apple: `read`, `load` in [AppPack.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/AppPack.swift)
- Android: `read`, `load` in [AppPack.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/AppPack.kt)
<!-- /code -->

### Lay the words over the built-in ones

A template replaces the one with the same key and language when it takes the
same values. One the app couldn't fill is left out, and the built-in one
stays. A new key, such as the meaning of a new boat's name, takes no values.
Not on: Web. The board ships its words with each deploy.

<!-- code -->
- Apple: `lay` in [I18n.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/I18n.swift)
- Android: `lay` in [I18n.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/I18n.kt)
<!-- /code -->

### Lay the settings over the built-in ones

A setting switches a feature off or changes a number within limits the app
holds itself. Anything else is left out, and the built-in value stays. No
setting changes an answer.
Not on: Web. The board has no settings from a pack.

<!-- code -->
- Apple: `init` in [AppPack.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/AppPack.swift)
- Android: `with` in [FeatureSettings.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/FeatureSettings.kt)
<!-- /code -->

### Switch a setting

An operator sets a switch through the admin API. The API lays it over the
published pack's settings and publishes the index again, under a higher
revision. Two switches set at once are both kept.
[Rules](../domain/content-packs.md#switching-a-setting).
Not on: Web, Apple, Android. The apps only read the result.

<!-- code -->
- Service: `putFlag` in [admin-flags.ts](../../service/src/push/admin-flags.ts)
<!-- /code -->

### Ask a downloaded rule

When the pack has a script, the app asks it for a decision it knows how to use,
today the question after a trip. The built-in rule decides when the script
fails, takes too long or gives an answer the app can't use.
[Rules](../domain/content-packs.md#the-rules).
Not on: Web. The board ships its rules with each deploy.

<!-- code -->
- Apple: `answer` in [RuleScript.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/RuleScript.swift)
- Android: `answer` in [SandboxRules.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/SandboxRules.kt)
<!-- /code -->

### Check for a newer app pack

After a sync that worked, in the open app or in the background, the app asks
WhenBoat's API whether there is a newer app pack, and saves it for the next
start. Any failure leaves the copy in use.
It doesn't ask while the device is saving data.
[Rules](../domain/content-packs.md#when-the-apps-look).
Not on: Web. The board ships its words with each deploy.

<!-- code -->
- Apple: `update` in [AppPack.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/AppPack.swift)
- Android: `update` in [AppPack.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/AppPack.kt)
<!-- /code -->
