# Live boats: where the boats are

**The rider's question.** "Where's my boat?" The Live boats tab shows each
boat under its route. Positions change no answer, leave time or reminder.
The same reports name the timetable's likely boats
([likely-boat.md](likely-boat.md)).

```mermaid
flowchart LR
  T[Tab on screen] --> A[Ask the WhenBoat API]
  T --> O[Open on you and your dock]
  R[Tap the answer's likely boat] --> T
  L --> F[Pick that boat]
  A --> P[One poller asks the operator's feed]
  P --> S[Show the sky as it is]
  P --> J[Join each boat to its sailing]
  P --> W[Work it out where the boat reports none]
  W --> G
  J --> K[Keep the sailing until the boat docks]
  K --> G[Group by route]
  G --> L[One line per boat]
  G --> F[Facts of the picked boat]
  F --> C[Follow it on the 3D map]
  A --> D[Keep boats clear of the docks]
```

Response and limits: [api.md, `vessels`](../api.md#endpoints). Fixtures for the
list and its status line: `service/fixtures/live-map/rows.json`.

## Steps

### Ask the feed once for everyone

One poller calls the operator's feed, at most every 10 seconds and only while
riders are asking. No client calls the feed itself.
[Rules](../api.md#endpoints).
Not on: Web, Apple, Android. Clients call the WhenBoat API only.

<!-- code -->
- Service: `demand`, `glance`, `poll` in [vessel-poller.ts](../../service/src/ingest/vessel-poller.ts); `pollAis`, `pollVehicles` in [poll.ts](../../service/src/lib/live/poll.ts)
<!-- /code -->

### Join each boat to its sailing

A boat's trip is looked up in the published timetable, which gives its route,
its ends and its next stop. Reports that are too old are left out.
[Rules](../api.md#endpoints).
Not on: Web, Apple, Android. The service sends each boat with its sailing.

<!-- code -->
- Service: `buildVessels` in [vessels.ts](../../service/src/lib/live/vessels.ts)
<!-- /code -->

### Keep the sailing until the boat docks

The feed can name a boat's return trip up to a minute before the boat has
docked. A boat under way to the first stop of the sailing it reports is still
coming in when it last lay still at another dock. It then keeps the sailing
before that one in its run (the day file's `block`), until it is nearly still.
The poller records where each boat last lay still, and forgets it after a gap
of 3 minutes between reports. With no record, the boat is taken to be coming
in until the reported sailing is due to leave. This applies only when the
sailing before ends at that dock, is no more than 20 minutes past its arrival
and is reported by no other boat.
Not on: Web, Apple, Android. The service sends each boat with its sailing.

<!-- code -->
- Service: `recordStops`, `arrivingOn` in [arriving.ts](../../service/src/lib/live/arriving.ts); `buildVessels` in [vessels.ts](../../service/src/lib/live/vessels.ts)
<!-- /code -->

### Recognize a crossing the timetable doesn't have

The water shuttle sometimes crosses and comes back between two sailings, and
the feed names the next sailing all along. A boat that last lay at the dock
that sailing leaves from, is now closer to another of its docks, and has more
than 5 minutes until it leaves gets no trip: it is `Not on a timetable
sailing`. On the way back it shows the sailing before
([above](#keep-the-sailing-until-the-boat-docks)), whose due time has passed.
Not on: Web, Apple, Android. The service sends no trip.

<!-- code -->
- Service: `extraCrossing` in [arriving.ts](../../service/src/lib/live/arriving.ts); `buildVessels` in [vessels.ts](../../service/src/lib/live/vessels.ts)
<!-- /code -->

### Work out the sailing of a boat that reports none

Golden Gate Ferry's boats broadcast where they are, never which sailing they
run. A moving boat is put on a sailing of the routes its class runs when it
is between two docks that sailing calls at in turn, heading for the second,
and within 10 minutes of where the timetable has it. When two sailings fit
within 5 minutes of each other it gets neither, and one sailing goes to one
boat, the best fit. A docked boat gets no trip, only the next step.
[Rules](../data-pipeline.md#boats-known-by-ais).
Not on: Web, Apple, Android. The service sends each boat with its sailing.

<!-- code -->
- Service: `aisVessels` in [ais.ts](../../service/src/lib/live/ais.ts)
<!-- /code -->

### Name the sailing a docked boat waits for

A docked boat that reports no trip, alone at its terminal, gets that
terminal's next sailing within 30 minutes. It says what leaves next, not that
this boat runs it. A sailing that loops back to the same terminal is named by
its next stop. [Rules](../api.md#endpoints).
Not on: Web, Apple, Android. The service sends it as `nextSailing`.

<!-- code -->
- Service: `matchNextSailings` in [vessels.ts](../../service/src/lib/live/vessels.ts)
<!-- /code -->

### Recognize special event service

The timetable has no sailings for the boats that carry riders to and from a
game or a concert. A boat on no sailing that is nearly still within 150 m of a
dock used for those only (`vessels.eventDocks`: Pier 48 and Oracle Park) is on
special event service, and so is one the poller saw there in the last 90
minutes, until it ties up at a yard or a published sailing takes over. The
poller runs while riders are asking, so a boat nobody watched at the dock
isn't known once it has left. Nor is a boat known by AIS (Golden Gate
Ferry's), since the poller records docks from the operator's feed only. A boat
on its way to the event isn't known either: nothing in the feed says where it
is going.
Not on: Web, Apple, Android. The service sends it as `event`.

<!-- code -->
- Service: `recordEvents`, `markEvents` in [events.ts](../../service/src/lib/live/events.ts)
<!-- /code -->

### Poll while the tab is open

A client asks every 15 seconds while the tab is on screen, and stops when it
isn't. Nothing else holds a request up: the rider's place is looked up beside
it. Old positions are taken away, never shown as live
([rules](../api.md#endpoints)). When a request fails, the last report stays for
2 minutes after it came, and only while its newest position is 5 minutes old or
less (`keeps`).

A rider can come back to a report past either limit. The status line then says
`Updating…` with no live dot, never that positions aren't available. A quick
answer replaces the old report in place, so the pick and the list's scroll stay.
With none after about a second, the boats go until one comes, and the docks
stay.

<!-- code -->
- Web: `keepsReport`, `refresh` in [live-boats.ts](../../web/src/lib/client/live-boats.ts)
- Apple: `keeps`, `fetch` in [Vessels.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Vessels.swift)
- Android: `fetchVessels` in [Vessels.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/Vessels.kt); `keepsReport` in [LiveBoatsScreen.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/LiveBoatsScreen.kt)
<!-- /code -->

### Open on the rider and their dock

With location on, the map opens on the rider and their closest dock
(Woodstock: both docks), in 3D and 2D. 2D loads its map from a server, so it
is centered on the dock, never the rider, in one of five sizes. A rider too
far from every dock, or with location off, gets the usual opening. Once the
rider moves the map or taps `Whole bay`, it stays theirs until the tab opens
again. [Rules](../design/studies/bay/README.md#where-the-map-opens).
The Mac has no location, and the Quest panel has only 2D.

<!-- code -->
- Web: `liveOpening` in [live-opening.ts](../../web/src/lib/client/live-opening.ts)
- Apple: `of` in [LiveOpening.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/LiveOpening.swift)
- Android: `liveOpening` in [LiveOpening.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/LiveOpening.kt)
<!-- /code -->

### Use the newest 3D models

The 3D map draws the copy that came with the app, or a download with a higher
revision whose files are all intact. The models, the docks and the way boats
lie at them always come from the same copy.
[Rules](../domain/content-packs.md).
Not on: Web. The board ships its models with each deploy.

<!-- code -->
- Apple: `read` in [BayPack.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BayPack.swift); `load` in [BayStore.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BayStore.swift)
- Android: `read` in [BayPack.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayPack.kt); `load` in [BayStore.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayStore.kt)
<!-- /code -->

### Draw the city as finely as it shows

Far out, the 3D map in the apps is the land alone. Closer in, each block of
the laser-scanned city takes the place of the land's own buildings there. Then
the block's tiles take its place, and then a finer model of each tile: the app
has those beside a ferry dock, and
[downloads the others](#download-the-near-models-of-what-is-close). A model is wanted when the one in use would be off by more than 6 points
on the screen. The nearest come first, while the picture has triangles left.
What is drawn stays until all that replaces it is here, so no hole opens.
The Bay Bridge has its real size close in and grows on the way out.
Not on: Web. The board draws the same tiles, picked by a [library](../design/studies/bay/tiles/README.md#on-the-web).

<!-- code -->
- Apple: `plan` in [BayCity.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BayCity.swift)
- Android: `plan` in [BayCity.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayCity.kt)
<!-- /code -->

### Download the near models of what is close

A tile can have any number of models, each finer than the one before. Where a
finer one would show and the app doesn't have it, it downloads the file of the
whole block, about 3 km across, and keeps it for the next time. One is
downloaded at a time, the nearest to the camera first, and only while the
view still needs it. The request names the file and nothing of the rider. After
a failure the app waits a minute. Offline, the simpler models stay.
[Rules](../domain/content-packs.md#finer-models).
What the walls of a block's buildings are is a small file of its own, asked for
first. Without it the walls have plain windows.
The board reads the same files. It loads a few at a time, keeps them in the
browser's cache, and shows the far model of a tile until its file comes.

<!-- code -->
- Web: `loadQuarter` in [bay-finer.ts](../../web/src/lib/client/bay-finer.ts)
- Apple: `want` in [BayDetail.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BayDetail.swift)
- Android: `want` in [BayDetail.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayDetail.kt)
<!-- /code -->

### Light the map

The 3D map is in daylight at any hour, unless the rider picks another light.
`Light on the 3D map` in Settings keeps dawn, daylight, dusk or night, or
follows the time: the sun over the Bay at this moment, wherever the rider is. A picked light places the sun where
`fx/live-map/sun.json` says; the clouds and the weather stay as they are.
Pictures of a boat to share have the same light. The choice changes no answer
and stays on the device.

<!-- code -->
- Web: `sunFor` in [bay-light.ts](../../web/src/lib/client/bay-light.ts)
- Apple: `MapLight` in [BayLight.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BayLight.swift)
- Android: `class` in [BayLight.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayLight.kt)
<!-- /code -->

### Show the sky as it is

The 3D map draws a few clouds in any weather, unless the rider turns on `Real
weather on the 3D map` in Settings. Its clouds and light then follow the cloud
cover last reported at San Francisco International Airport. The poller asks the National Weather Service
at most every 15 minutes, beside the boats and never holding them up. Under a
closed sky the sun is weak, the water gray and the clouds thin, so the map
stays readable, and the boats keep their colors. With no report from the last
2 hours the map draws a few clouds. The airport is credited only while its
report is drawn. Pictures of a boat to share follow the switch too. The sky changes no answer.
[Rules](../api.md#endpoints).
Not on: Apple, Android. Their 3D maps draw a few clouds in any weather.

<!-- code -->
- Web: `bootLiveBoats` in [live-boats.ts](../../web/src/lib/client/live-boats.ts); `drawNow` in [live-model.ts](../../web/src/lib/client/live-model.ts)
- Service: `pollSky` in [poll.ts](../../service/src/lib/live/poll.ts); `skyNow` in [sky.ts](../../service/src/lib/live/sky.ts)
<!-- /code -->

### Check for newer 3D models

Once the 3D map has loaded, the app asks WhenBoat's API whether there is a
newer copy, and saves it for the next start. It fetches only the files that
changed. Any failure leaves the copy in use. It doesn't ask while the device
is saving data. [Rules](../domain/content-packs.md#when-the-apps-look).
Not on: Web. The board ships its models with each deploy.

<!-- code -->
- Apple: `update` in [BayStore.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BayStore.swift)
- Android: `update` in [BayStore.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayStore.kt)
<!-- /code -->

### Group boats by route

Riders look for a route, not a hull. Boats are listed under their route,
routes by name, then the ones on special event service, and boats on no route
come last. A route is its id, so a boat on it and one waiting for it at the
dock are in one group. Names compare by character code, which gives every
device the same order (`groups`). When the report has boats of
several operators, a quiet line under each heading names the operator, and the
boats on neither are listed for each one. Woodstock has one route and
one boat, so it shows that boat with no list
([rules](../design/woodstock.md#live-boats)).

<!-- code -->
- Web: `byRoute` in [live-boats.ts](../../web/src/lib/client/live-boats.ts)
- Apple: `byRoute` in [Vessels.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Vessels.swift)
- Android: `byRoute` in [LiveBoatsScreen.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/LiveBoatsScreen.kt)
<!-- /code -->

### Say what a boat is doing

One line per boat: docked and when it leaves, under way and when it is due,
arrived, or waiting. Special event service names its dock: `At Pier 48 ·
special event service`, then `From Pier 48 · special event service`. A boat on
neither is `Not on a timetable sailing`. A line about reaching a terminal with gates ends with the
one the timetable gives: `To San Francisco · due 5:33 · Gate F`. The cases are
`lines`.

<!-- code -->
- Web: `vesselLine` in [live-boats.ts](../../web/src/lib/client/live-boats.ts)
- Apple: `of` in [Vessels.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Vessels.swift)
- Android: `vesselLine` in [LiveBoatsScreen.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/LiveBoatsScreen.kt)
<!-- /code -->

### Follow the picked boat

A pick in 3D glides in to the boat, and the map stays on it as it moves. A tap
that unselects it glides back to the view from before the pick. The rider can
turn, tilt and zoom around the boat; a pan lets go of it. `Keep the view on
this boat`, a pushpin beside the map's other buttons, makes a drag turn the map
around the boat, and comes back to it after a pan.
[Rules](../design/studies/bay/README.md#following-a-picked-boat).

A boat that leaves the report leaves the map where it is and lets go of the
pushpin. If it comes back, it is marked again and the map doesn't move. A boat
past the edge of the 3D map is shown on the 2D one.

<!-- code -->
- Web: `focusBoat` in [live-model.ts](../../web/src/lib/client/live-model.ts)
- Apple: `focus` in [BayScene.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BayScene.swift)
- Android: `focus` in [BayScene.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayScene.kt)
<!-- /code -->

### Keep boats clear of the docks

The 3D map draws docks and boats larger than the land, so a boat coming in
can report a place that is under a dock as drawn. A boat with no berth is
drawn at the nearest place clear of every float and its ramp. Between two
reports it goes around the end of a float that is in the way. Its facts and
its berth still come from the place it reported.
[Rules](../../service/fixtures/README.md) (`live-map/berths.json`, `clear`
and `pilot`).
Not on: Service.

<!-- code -->
- Web: `update` in [live-model.ts](../../web/src/lib/client/live-model.ts)
- Apple: `moor` in [BayScene.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BayScene.swift)
- Android: `moor` in [BayScene.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayScene.kt)
<!-- /code -->

### Say how old a boat's report is

The status line gives the age of the newest report of all. A boat last seen 2
minutes ago or more says so at the end of its own line: `To San Francisco ·
due 2:45 · seen 4 min ago`. Golden Gate Ferry's often do
([why](../data-pipeline.md#boats-known-by-ais)). Seconds and minutes are whole,
rounded down (`seen`, `ages`).

<!-- code -->
- Web: `withAge`, `reportAge` in [live-boats.ts](../../web/src/lib/client/live-boats.ts)
- Apple: `minutesSinceSeen` in [Vessels.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Vessels.swift)
- Android: `withAge` in [LiveBoatsScreen.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/LiveBoatsScreen.kt)
<!-- /code -->

### Say what the boat is

Each row has the most people and bikes the boat carries. The picked boat
shows large, [on the water](../design/components.md#boat-on-the-water), over
what is known of it: people, bikes and service speed, then its class and the
year it began service, then what its name means. Woodstock's one boat always
shows them. The service sends the facts with the position, from the region's
fleet list ([sources](../data-pipeline.md#boat-facts)). A fact with no source
is left out, and a boat outside the list has none and stays small. The words
are the engine's, pinned by `service/fixtures/labels/cases.json` `boatFacts`.

<!-- code -->
- Web: `boatFacts` in [labels.ts](../../web/src/lib/engine/labels.ts)
- Apple: `boatFacts` in [BoatFacts.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BoatFacts.swift)
- Android: `boatFacts` in [BoatFacts.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/BoatFacts.kt)
- Service: `buildVessels` in [vessels.ts](../../service/src/lib/live/vessels.ts)
<!-- /code -->

### Find the boat from the answer

A tap on the answer's `Likely boat: Argo`
([likely-boat.md](likely-boat.md#name-it-on-the-answer)) opens this tab on
that boat. The first live report that lands after the tap decides, never the one
already on screen:

- **The boat is in it.** It is picked, centred on the map and scrolled to in
  the list, as if the rider had tapped it. Boats are matched by name, without
  capitals or a leading `MV`.
- **It isn't.** A likely boat can be known from its run while it reports no
  position. Under the status the tab says `The Argo isn't reporting where it
  is right now.` The map stays where it opened. The line goes once the boat
  reports, but the map doesn't jump to it then.

Picking a boat or leaving the tab ends the search. The boat of
[a shared link](share-a-boat.md#open-the-link) is found the same way.
Woodstock never names a boat on the answer, so it never searches.

<!-- code -->
- Web: `seek` in [live-boats.ts](../../web/src/lib/client/live-boats.ts); `findBoat` in [labels.ts](../../web/src/lib/engine/labels.ts)
- Apple: `FindsSoughtBoat` in [LiveBoatsStatus.swift](../../apple/WhenBoat/Views/LiveBoatsStatus.swift); `findBoat` in [Labels.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Labels.swift)
- Android: `findBoat` in [AppViewModel.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/AppViewModel.kt); `findBoat` in [Table.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Table.kt)
<!-- /code -->
