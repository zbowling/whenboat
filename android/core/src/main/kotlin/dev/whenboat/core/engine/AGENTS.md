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

<!-- files -->

Up: [android](../../../../../../../../AGENTS.md)

## Files, by the doc they follow

### [Architecture](../../../../../../../../../docs/architecture.md)

- [Time.kt](Time.kt): Reads and writes instants, counts dates, and gives the date and wall-clock time an instant has in the terminal's zone

### [Components](../../../../../../../../../docs/design/components.md)

- [Layout.kt](Layout.kt): Layout splits of the engine's own words, read back from the catalog's templates so they hold in every language and never change a word: joining the parts with…
- [Table.kt](Table.kt): The timetable as a table: a row's cells, the day over the rows and the Likely boat cell's words

### [Directions to the terminal](../../../../../../../../../docs/design/directions.md)

- [Directions.kt](Directions.kt): Directions to the terminal: the point, the link each map app opens, and the words

### [The track continuum (the stable rail)](../../../../../../../../../docs/design/track-continuum.md)

- [TrackContinuum.kt](TrackContinuum.kt): The track continuum, the stable rail: every sailing in the window keeps its place by time alone, a mode switch moves only the buoy, and every boat and the buoy…

### [Advisories (owner-written banners)](../../../../../../../../../docs/domain/advisories.md)

- [Advisory.kt](Advisory.kt): Advisory banners: which notice a view shows

### [Arrive by a time](../../../../../../../../../docs/domain/arrive-by.md)

- [Arrive.kt](Arrive.kt): The boat that gets a rider somewhere by a time they set

### [The commute model: where you are, where you're going and your time to the terminal](../../../../../../../../../docs/domain/commute-model.md)

- [CommuteRules.kt](CommuteRules.kt): The commute model's small shared rules, pinned by service/fixtures/pace/cases.json `usualLine`, `rowTravel` and `refixAt`
- [Journey.kt](Journey.kt): The journey line: one quiet line above FROM, `You · 0.6 mi away · 15 min walk`
- [Migration.kt](Migration.kt): Saved commutes to the commute model: `tripFromCommutes`, pinned by service/fixtures/migration/cases.json with the web's and Apple's twins
- [Near.kt](Near.kt): Where you are: which terminal a fix is at, which of two is plainly nearer, and the closest terminal across the whole travel table
- [NearHold.kt](NearHold.kt): The hold on the closest terminal: one-shot fixes jitter, so between close terminals location needs two precise fixes agreeing at least 20 s apart before it…
- [Pace.kt](Pace.kt): The time to the terminal: the rider's pace as a percentage on the estimate, never below the floor; the way of getting there; and the usual time, learned from…
- [PaceText.kt](PaceText.kt): The commute model's travel strings: the footnote's travel segment, one number, the one the leave time used; and the answer state `atTerminal`
- [Trip.kt](Trip.kt): Which trip is on screen: one pure function decides FROM and TO from a trip in progress, a live manual pick, the located terminal with today's way back and…
- [TripDecision.kt](TripDecision.kt): What widgets and the tile follow: the trip the app would show with no location, now and at each instant a clock rule turns it, with the usual time to each…
- [TripMemory.kt](TripMemory.kt): The trip memory: what "remember earlier trips on the device" means, exactly

### [Connections: the water shuttle and the Oakland ferry](../../../../../../../../../docs/domain/connections.md)

- [Connections.kt](Connections.kt): Shuttle-to-ferry connections: which ferry a water-shuttle row is for, as one visible and one heard line for the full timetable

### [Content packs](../../../../../../../../../docs/domain/content-packs.md)

- [FeatureSettings.kt](FeatureSettings.kt): What an app pack can switch off or tune
- [RuleScript.kt](RuleScript.kt): Rules that came as a script in the app pack

### [Leave-time rules](../../../../../../../../../docs/domain/leave-time.md)

- [Answer.kt](Answer.kt): The leave-time engine
- [AnswerParts.kt](AnswerParts.kt): What the engine adds to an answer besides its lines: the main screen's row status, the footnote's segments and the location side of nextTextChange
- [Direction.kt](Direction.kt): The two legs of a saved commute, and which one the time of day picks
- [Estimate.kt](Estimate.kt): Optional manual access-time helpers
- [Footnote.kt](Footnote.kt): The footnote under the answer, as segments from the engine: the plan, at most one location segment, the platform's own operator segment (a placeholder here)…
- [Labels.kt](Labels.kt): One wording on every platform for a timetable date with nothing to list, for a sailing offered instead of another, and for the day of a row whose boat departs…
- [Speech.kt](Speech.kt): One merged sentence for screen readers instead of the visual fragments, with day periods spelled out so it is unambiguous when heard
- [Untimed.kt](Untimed.kt): No time to the terminal: location is off and the rider hasn't set one, so the answer counts down to the boat and never says when to leave

### [Live Activity: the leave countdown and "On my way"](../../../../../../../../../docs/domain/live-activity.md)

- [Live.kt](Live.kt): The Live Activity's content and Android's live update

### [Terminal parking](../../../../../../../../../docs/domain/parking.md)

- [Parking.kt](Parking.kt): What a rider reads about parking at a terminal
- [UsualParking.kt](UsualParking.kt): How full a lot usually is: the level for a minute, and for each boat of the timetable

### [Route alerts: a notification when a route has a problem](../../../../../../../../../docs/domain/route-alerts.md)

- [RouteAlerts.kt](RouteAlerts.kt): Route alerts: the routes a rider can pick, the ids and topics they stand for, and the route a notification opens
- [RouteBell.kt](RouteBell.kt): The bell beside a route: what a tap does to the Route alerts switch and its picks, and its words

### [Siri, Shortcuts and Spotlight (phase 1)](../../../../../../../../../docs/domain/siri.md)

- [Voice.kt](Voice.kt): What Siri, Shortcuts and Spotlight say

### [Suspended boats](../../../../../../../../../docs/domain/suspensions.md)

- [Suspension.kt](Suspension.kt): Boats an operator's alert calls suspended

### [The router: travel times for a place a rider sets](../../../../../../../../../docs/domain/travel-router.md)

- [Routed.kt](Routed.kt): The router's answer for a place the rider set: the point asked about, and a routed path as minutes

### [Travel time from where you are](../../../../../../../../../docs/domain/travel-time.md)

- [Exact.kt](Exact.kt): The router's answer for where the rider is: when it is asked, and how an answer narrows the travel table's band
- [Here.kt](Here.kt): The in-memory location state the answer may take: the current band, the hold that keeps a leave-by from moving back and forth, and the reminder sheet's default
- [PlanLine.kt](PlanLine.kt): Driver defaults: the boarding-line windows, when the footnote notes the line may be long
- [Straight.kt](Straight.kt): Too far from here: what a fresh fix says when the travel table gives no estimate
- [TooFarFlag.kt](TooFarFlag.kt): The too-far flag: the one short value the app saves for the surfaces that never see a location (the widget, the tile, the live countdown)
- [Travel.kt](Travel.kt): Travel time from where you are: a fix → a band of minutes, from the bundled travel table, with no network request

### [The age range: what the app may offer](../../../../../../../../../docs/flows/age.md)

- [AgeRule.kt](AgeRule.kt): The rider's age group, from the app store's answer, and what the app may offer them

### [The glance: widgets and other surfaces that can't tick](../../../../../../../../../docs/flows/glance.md)

- [GlanceText.kt](GlanceText.kt): Text for surfaces that cannot tick every minute (home-screen widgets, the tile, the heads-up, the live countdown): they show the absolute leave-by time and…

### [How full the boat usually is](../../../../../../../../../docs/flows/how-full.md)

- [Busy.kt](Busy.kt): How full a boat usually is, from past counts

### [Live boats: where the boats are](../../../../../../../../../docs/flows/live-boats.md)

- [BoatFacts.kt](BoatFacts.kt): A boat's own facts in Live boats: capacity, speed, class, year and name
- [LiveOpening.kt](LiveOpening.kt): Where the Live boats map opens when the app knows where the rider is

### [Cars in the ferry lots](../../../../../../../../../docs/flows/parked-cars.md)

- [Lots.kt](Lots.kt): How busy a ferry terminal's parking lot looks on the 3D Bay

### [The reminder: a horn before it's time to go](../../../../../../../../../docs/flows/reminder.md)

- [Reminder.kt](Reminder.kt): "Catch this boat" planning and reconciling

### [Share a boat: show someone where it is](../../../../../../../../../docs/flows/share-a-boat.md)

- [BoatShare.kt](BoatShare.kt): What a rider shares from Live boats: the words on the picture, the message and the link, and what that link says later

### [Helping improve WhenBoat: what a rider can share](../../../../../../../../../docs/flows/sharing.md)

- [SharingRule.kt](SharingRule.kt): One kind of data a rider can choose to share

### [The store review: when to ask for a rating](../../../../../../../../../docs/flows/store-review.md)

- [ReviewAsk.kt](ReviewAsk.kt): When the app may ask for a store rating: after something went well for a rider who has used it for a while, and rarely

### [The terminal picker](../../../../../../../../../docs/flows/terminal-picker.md)

- [TerminalLanes.kt](TerminalLanes.kt): The bends of the lines on the terminal picker's map, so a ferry's line stays on the water
- [TerminalMapLayout.kt](TerminalMapLayout.kt): Where each dot and name goes on the terminal picker's map: which terminals share a dot, and what it is called
- [TerminalPicker.kt](TerminalPicker.kt): The terminal picker's sheet: the list's sections, a row's second line, what the map opens on, and which dots and names fit on it

### [Time to the terminal: the minutes behind every leave-by](../../../../../../../../../docs/flows/time-to-terminal.md)

- [PaceHold.kt](PaceHold.kt): The candidate, the hold and the basis with a pace, and the leave-by with the buffer

### [Timetable data: an answer with no signal](../../../../../../../../../docs/flows/timetable-data.md)

- [Board.kt](Board.kt): Offline board building: cached day files + optional realtime → DepartureBoard

### [The track: how close it is, as a picture](../../../../../../../../../docs/flows/track.md)

- [Track.kt](Track.kt): Boat progress: the answer panel's track

### [After an On my way trip](../../../../../../../../../docs/flows/trip-check.md)

- [TripCheck.kt](TripCheck.kt): After a trip started with `On my way`: one notification that asks whether the rider made the boat, and reminds a rider who drove to pay for parking on a day it…

### [The first launch: what new riders see, and what an update shows](../../../../../../../../../docs/flows/welcome.md)

- [Welcome.kt](Welcome.kt): The first launch after the trip is set up, the sheet after an update, and Your ferries, the routes a rider pinned

### [Adding or changing a feature on every surface](../../../../../../../../../docs/guides/add-a-feature.md)

- [MutableClock.kt](MutableClock.kt): A \[Clock\] that only moves when told to, for tests

### [Localization](../../../../../../../../../docs/localization.md)

- [Format.kt](Format.kt): Display strings, built by hand from the engine catalog (not with locale formatters) so every platform renders them identically
- [I18n.kt](I18n.kt): The engine's language input

<!-- /files -->
