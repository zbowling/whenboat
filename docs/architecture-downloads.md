# Architecture: downloads

The apps come with everything they need, and can download a newer copy of some
of it. That lets the 3D map, travel times, shuttle connections, words, feature
switches and some rules change without an app release.

- Endpoints and fields: [api-downloads.md](api-downloads.md)
- What each pack is for and how to change it:
  [content-packs.md](domain/content-packs.md)
- Publish and roll back:
  [operations.md](operations.md#publishing-a-content-pack)
- The rest of the system: [architecture.md](architecture.md)

The timetable isn't part of this. It has its own versions, sync and cache
([timetable-data.md](flows/timetable-data.md)).

## The picture

```mermaid
flowchart TB
  subgraph Repo
    S[Sources: models, tables, words, settings, rules] --> B[Build and check]
  end
  B --> A[Copy in each app]
  B --> W[Web board, with each deploy]
  B -->|publish by hand| R[("R2 bucket, under content/")]
  R --> P[whenboat-api, with an edge cache]
  subgraph Device
    A --> L{Higher revision that is whole}
    D[Download in the cache folder] --> L
    L --> U[In use until the app ends]
  end
  P -->|index, then missing files| D
```

One committed pack feeds every path. The copy in the app and the download have
the same format and the same reader, so every start of the app tests the format.

## The packs

| Pack | Holds | Looked for |
|---|---|---|
| Bay | 3D models, docks, boat models by name | When the 3D map has loaded |
| Region | Travel table, shuttle connections | After a timetable sync (Android: only one that worked) |
| App | Words, settings, rules as a script | After a timetable sync (Android: only one that worked) |

Things that must agree are in one pack, under one revision. Packs don't depend
on each other, so each has its own revision and any mix of them works.

## Publishing

1. **Build.** `make assets` writes the Bay pack's index, and
   `npm run content -- build` the other two. Both copy the results into the apps, and refuse
   changed contents under the same revision.
2. **Check.** CI fails when an index doesn't match its files or an app's copy.
3. **Publish**, by hand. The tool reads the published index. It writes nothing
   when the pack is unchanged, and refuses a revision that isn't higher.
4. **Files, then the index.** It writes the files the bucket lacks, and the
   index last. A reader never sees an index whose files aren't there.

In the bucket:

```
content/bay/2.json
content/regions/sfbay/1.json
content/app/1.json
content/files/{sha256}.deflate
```

An index is the only thing ever overwritten. Files are named by their contents,
so packs can share one, and publishing again uploads only what changed. Old
files stay.

## Serving

The API reads the bucket and keeps no list of packs, so publishing needs no
deploy. A cached copy in each Cloudflare location answers repeated requests:
an index for 5 minutes, a file for a year. A request that misses the cache
counts toward the [rate limit](api.md#rate-limit).

## On the device

### Load

The first time it needs a pack, the app reads both copies' indexes. It uses the
download when its revision is higher and every file is intact, and its own copy
otherwise. For the Bay pack that is when the 3D map first opens.

The pack in use stays the same until the app ends, so nothing changes while
someone is looking at it.

### Update

```mermaid
sequenceDiagram
  participant App
  participant API
  participant Cache as Cache folder
  App->>API: GET index
  API-->>App: revision and files
  Note over App: Stop unless the revision is higher
  loop Each file neither copy has
    App->>API: GET files/{sha256}.deflate
    App->>App: Inflate, check length and SHA-256
    App->>Cache: Save under its hash
  end
  App->>App: Read the whole pack as it will be used
  App->>Cache: Save the index, last
  App->>Cache: Remove files no pack needs
  Note over App: Used from the next start
```

- **It resumes.** Files saved before an interruption are kept, and the next
  look fetches only the rest.
- **The index is the switch.** Until it is saved, the previous copy is the one
  that loads. Each file and the index are written whole or not at all.
- **One at a time.** Saving the index and removing files happen under a lock,
  which checks the revision again. A slow, older download can't replace a newer
  one.
- **The pack in use keeps its files**, because the app may read them again.

### Where the copies are

| | In the app | Downloads |
|---|---|---|
| iPhone, iPad, Mac | `Resources/Bay`, `Resources/Content`, `Resources/Travel` | The caches folder: `bay`, `region`. The app pack is in the App Group's caches, `app-pack`, where the widgets read it too |
| Android | `assets/bay`, `assets/content`, `assets/travel` | The cache folder: `bay`, `region`, `app-pack` |

The system may empty a cache folder. The app then uses its own copy and
downloads again at the next look.

Woodstock has the same code and packs. The Apple Watch and the web board
download no pack: the watch uses what is built into its app, and the board gets
the same contents with each deploy. The Quest app downloads no
Bay pack.

### Rules as a script

The app pack can hold JavaScript for decisions the apps already know how to
ask for. It runs in the system's own engine, with JSON in and JSON out, and the
app checks the answer before using it. [The rules](domain/content-packs.md#the-rules)
say what a script may decide.

| | Engine | Time limit | A script that never ends |
|---|---|---|---|
| iPhone, iPad, Mac | JavaScriptCore, in the app's process | 1 s | The app stops waiting, but the script keeps a processor core busy until the app closes |
| Android | The WebView's sandbox, a separate process | 5 s, with the sandbox's start | The sandbox is closed |

Run a script on both platforms before publishing it.

## When something goes wrong

Every failure ends with the app using a copy it has already checked.

| What happens | Result |
|---|---|
| No network, or any answer but a 200 | The copy in use stays. The app looks again after a later sync, or the next time the 3D map loads |
| A file is cut short or altered | Its hash doesn't match. It isn't saved, and the index isn't either |
| The index has a wrong value | The whole pack is refused |
| The index has a new field, setting or kind of connection | That part is left out and the rest is used |
| The system empties the cache folder | The app's own copy is used |
| An app update brings a higher revision than the download | The app's own copy is used |
| A model can't be drawn, on iPhone, iPad and Mac | The map draws the app's own models |
| A script fails, is too slow or gives an answer that can't be used | The built-in rule decides, and the script isn't asked again until the next start |
| A published pack is wrong | Publish the old contents under a higher revision. A device gets them the next time it looks, and uses them from the start after that |

## Limits by design

- **No answer depends on a download.** "Leave here in" is the same on every
  surface, including the watch and widgets.
- **New screens need an app release.** A pack changes what a screen shows, not
  which screens there are.
- **Formats only grow.** No pack asks for a minimum app version. A change that
  would break older readers gets a new format number and address, and the old
  one keeps being served.
- **A request says nothing about the rider.** Every app asks for the same
  addresses, with no parameters, whatever its settings.
- **The hashes catch damage, not a wrong publish.** An index isn't signed. What
  the apps trust is HTTPS to the API and who can write to the bucket.
- **Metered data is left alone.** The apps don't look in Low Data Mode (iPhone,
  iPad, Mac), or on a metered network with Data Saver on (Android).

## Sizes

Revision 1 of each pack, as sent:

| Pack | Index | Files |
|---|---|---|
| Bay | 6 KB | 3.6 MB, of which the land is 3.3 MB and each boat 10 to 40 KB |
| Region | under 1 KB | 192 KB |
| App | under 1 KB | None |

A changed boat model costs a device the index and that model. Any change to the
land costs the whole land. From revision 8 that is about 5 MB, for a 20 MB model.

## Code

| Part | Service | Apple | Android |
|---|---|---|---|
| Reading an index | [`lib/content/`](../service/src/lib/content/) | `BayPack`, `RegionPack`, `AppPack` in [WhenBoatKit](../apple/WhenBoatKit/Sources/WhenBoatKit/) | [`RegionPack.kt`, `AppPack.kt`](../android/app/src/main/kotlin/dev/whenboat/app/data/), [`BayPack.kt`](../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayPack.kt) |
| Loading and updating | | [`ContentStore.swift`](../apple/WhenBoatKit/Sources/WhenBoatKit/ContentStore.swift) | [`ContentStore.kt`](../android/app/src/main/kotlin/dev/whenboat/app/data/ContentStore.kt) |
| When to look | | [`AppModel+Content.swift`](../apple/WhenBoat/App/AppModel+Content.swift), [`BayView.swift`](../apple/WhenBoat/Views/BayView.swift) | [`AppGraph.kt`](../android/app/src/main/kotlin/dev/whenboat/app/AppGraph.kt), [`BaySource.kt`](../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BaySource.kt) |
| Running a rule | | [`RuleScript.swift`](../apple/WhenBoatKit/Sources/WhenBoatKit/RuleScript.swift) | [`SandboxRules.kt`](../android/app/src/main/kotlin/dev/whenboat/app/data/SandboxRules.kt) |
| Serving | [`api/files.ts`](../service/src/api/files.ts) | | |
| Building and publishing | [`tools/content.ts`](../service/tools/content.ts), [`content-files.ts`](../service/tools/lib/content-files.ts), [`pack.mjs`](../web/brand/bay/pack.mjs) | | |

The three readers pass the same cases in
[`service/fixtures/content/`](../service/fixtures/content/). Step by step, with
links from the code: [app-content.md](flows/app-content.md),
[timetable-data.md](flows/timetable-data.md#use-the-newest-region-pack) and
[live-boats.md](flows/live-boats.md#use-the-newest-3d-models).
