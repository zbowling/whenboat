# Siri, Shortcuts and Spotlight (phase 1)

The engine is built (fixtures `service/fixtures/siri/cases.json`; the
Swift, Kotlin and TypeScript engines pass them), and the Apple intents use
it: [../platforms/apple.md](../platforms/apple.md#app-intents-siri-shortcuts-spotlight-controls).
Checked in `swift test` and on an iPhone 17 simulator (iOS 27.2) through
Apple's AppIntentsTesting, not on a device or by voice. Android and the web
use none of these strings, but their engines pass the same fixtures, so
any assistant surface there starts from the same words.

Siri is another way to ask the [core question](../product.md): "when do I
leave?" Every word Siri says comes from the engine (invariant 2), from the
timetable on the device, with no network and no location.

## What riders can say (Apple)

| Phrase (WhenBoat) | Intent | Answer |
|---|---|---|
| "When should I leave for my ferry in WhenBoat?" | `WhenToLeaveIntent` | [answer dialog](#the-answer-dialog) for the trip the app would show |
| "Next ferries in WhenBoat" | `NextFerriesIntent` | [next-ferries dialog](#the-next-ferries-dialog) |
| "Next ferry from ‹terminal› in WhenBoat" | `NextFerriesIntent` with only From (a `TerminalEntity` phrase parameter) | [one terminal named](#one-terminal-named): the answer dialog for the chosen pair, plus the `also` sentence |
| "Remind me for the next boat in WhenBoat" | `RemindMeToLeaveIntent` | the planner's confirmation, [with the route](#reminders) |
| "Cancel my boat alert in WhenBoat" | `CancelReminderIntent` | [asks, then confirms](#cancelling-an-alert) |
| "Switch direction in WhenBoat" | `SwitchDirectionIntent` | the answer dialog for the flipped trip |

| Phrase (Woodstock) | Intent | Answer |
|---|---|---|
| "When's the next shuttle in Woodstock?" | Woodstock's own when-to-leave intent | [the shuttle dialog](#woodstock-the-next-shuttle) |
| "Remind me for the next shuttle in Woodstock" | Woodstock's remind intent | asks [which way](#woodstock-which-way-to-remind), then the planner's confirmation, [with the route](#reminders) |

The phrases work on iPhone and iPad, and the same App Shortcuts are
compiled into the Mac app (Spotlight, the Shortcuts app and Siri on macOS;
not tried by voice on a Mac). The Siri tip and the Shortcuts link in
Settings are iOS-only SwiftUI views, so the Mac's Settings has neither.

Apple allows ten App Shortcuts per app and **one optional parameter per
phrase** (HIG, App Shortcuts). WhenBoat uses five (the one-terminal phrases
are phrases of Next ferries' shortcut), Woodstock two; every phrase names
the app (`AppShortcutsTests`). The phrases say "ferry"
or "boat"; Woodstock's say "shuttle". Engine answers keep the noun `ferry`
in both apps until the shuttle noun is decided
([woodstock.md](../design/woodstock.md#pending-owner-decisions)).

## Rules and strings

Every string below is pinned in `service/fixtures/siri/cases.json`, in
12 h and 24 h where it has a time. The engines are
`web/src/lib/engine/voice.ts`, `android/core/.../engine/Voice.kt` and
`apple/WhenBoatKit/Sources/WhenBoatKit/Voice.swift`. The names below are
TypeScript's; Kotlin's `Voice` object uses the same names, and Swift's:

| TypeScript / Kotlin | Swift |
|---|---|
| `routeLine` | `Labels.routeLine(from:to:)` |
| `answerDialog` | `Voice.answer(_:from:to:demo:also:)` |
| `nextFerriesDialog` (Kotlin reads the answer's own rows) | `Voice.nextFerries(answer:rows:board:now:style:demo:)` (rows from `Engine.rows`) |
| `rowSentence` | `Voice.rowSentence(departure:now:timeZone:style:spokenStatus:)` |
| `terminalChoice` | `Voice.terminalChoice(fixed:end:options:remembered:)` |
| `reminded` | `Voice.reminded(from:to:text:)` |
| `cancelChoice` | `Voice.cancelChoice(_:now:style:)` (`Voice.ArmedAlert(ArmedReminder)`) |
| `sailingEntity` | `Voice.sailingEntity(departure:leaveBy:now:timeZone:from:to:style:)` |
| `shuttleDialog` | `Voice.shuttle(_:at:demo:)` |
| messages | `Voice.needsTimetable(appName:)`, `.notificationsOff(appName:)`, `.minutesNeeded(appName:)`, `.sameTerminal(_:)`, `.noRoute(from:to:)`, `.noTimetable(_:end:)`, `.pickTerminal(appName:)`, `.sailingGone`, `.noAlert`, `.demo` |

### The route

`routeLine(from, to)`: shown `San Francisco → Alameda Seaplane`, heard
`San Francisco to Alameda Seaplane` (the terminals' short names). It is the
Live Activity's route line, so Siri never has to read "→" aloud. Woodstock
uses the data's short names too (`Alameda Bohol Circle to Jack London Water
Shuttle`). The reminder's own words (the sheet's card, the notification) use
the dock labels (design/woodstock.md, "Dock labels"); Siri's route line
keeps the data's names.

### The answer dialog

`answerDialog(answer, from, to, demo, also)` → `{ full, supporting }`, for
`IntentDialog(full:supporting:)`:

- `full` (heard when there's no screen): `{route heard}. {answer.spoken}`,
  then ` {also}` when given, then ` Demo timetable.` when `demo`.
- `supporting` (with the snippet on screen): `{route heard}. {the spoken
  answer's first sentence}.`, then ` {also}` when given (the snippet shows
  only the pair, so the other destinations are heard and read here), then
  ` Demo timetable.` when `demo`. The first
  sentence is the headline in words: `Leave here in 12 minutes`, `Leave now`,
  `Leave at 6:50 AM`, `No more boats today`, `Timetable expired`.
- `demo` is the board's `schedule.synthetic` (invariant 6: the snippet shows
  `Demo timetable`; the voice says it too).

Example (h12): full `San Francisco to Alameda Seaplane. Leave here in 12 minutes.
Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM.`;
supporting `San Francisco to Alameda Seaplane. Leave here in 12 minutes.` With
`also` ("Next ferry from San Francisco"), both end with `Boats from San
Francisco also go to Oakland and Vallejo.`

Intents never pass location (`here` is nil), so an answer is always the
typed answer the widgets show.

### The next-ferries dialog

`nextFerriesDialog(answer, rows, from, to, now, demo)` → `{ full, supporting }`:

- A row as a sentence (`rowSentence`): `{departure with day period} ferry{day},
  {row heard}`: `5:20 PM ferry, leave by 5:00 PM`, `5:20 PM ferry, cancelled`,
  `7:10 AM ferry tomorrow, leave by 6:50 AM`, `7:00 AM ferry on Mon, …`. The
  day is the row's day label (labels `rowDays`): ` tomorrow`, ` on Mon`,
  ` on Mon Dec 14`, nothing today. The rows are the main screen's
  (scenarios `rows`: every sailing still in port, in board order).
- `full`: `{route heard}. {first three row sentences, joined with ". "}.`
- `supporting`: `{route heard}. {first row sentence}.`
- With no rows: the answer dialog's `full` and `supporting` (without `also`).
- ` Demo timetable.` at the end of both when `demo`.

### One terminal named

A phrase can name one terminal, so the engine picks the other end:
`terminalChoice(fixed, end, options, remembered)` → `{ pick, others, also,
message }`.

- `end` is `from` ("Next ferry from Larkspur") or `to` (a Shortcut with only
  To set). `options` are the terminals the catalog pairs with `fixed`
  (`TerminalChoice.destinations`, or the terminals listing `fixed` as a
  destination for `to`), each with `sailings`: how many sailings the
  device's timetable lists for that pair departing on today's and the next
  six terminal-local dates.
- **Pick (owner question 1 below):** `remembered` (the rider's usual other
  end for `fixed`) when it is one of
  `options`, even with no sailings (its own answer then says so honestly);
  otherwise the option with the most sailings, ties by name in code-unit
  order (the pickers' order). `pick` is null only when `options` is empty.
- **Others:** the remaining options with at least one sailing, most sailings
  first, ties by name.
- **also**, for `from`: none with no others; `Boats from San Francisco also
  go to Oakland.`; `… to Oakland and Vallejo.`; with three or more,
  `… to Oakland, Vallejo and 2 more.` For `to`: `Boats to San Francisco also
  come from Oakland.` (same pattern). Short names.
- **message** (no options): `There's no timetable for boats from Larkspur on
  this device.` (`to`: `… boats to Larkspur …`). Not "no service": missing
  data never is.

The intent then answers for the pair with the answer dialog and `also`.

**Where `remembered` comes from (Apple, `IntentAnswers.remembered`).**
Intents never read the trip memory, which stays in the app
(`TripFileTests`), so the intent reads what the widgets read: the trip
decision's legs (the latest first), then the setup's pair. A leg or pair
the same way first (from `fixed` for `from`), then the way back: from work,
the usual other end is home. Not fixture-pinned (no other engine has the
decision file); `IntentAnswersTests` pins it, with the `sailings` count.

**NextFerriesIntent with one end, the same end twice, or a gone
terminal.** Before phase 1 it fell back to the rider's own trip when only
one end was set or both ends were the same. Now:

- only From, or only To: `terminalChoice`, then the answer dialog;
- From equals To: `sameTerminal(t)`: `From and To are both San Francisco.
  Choose two different terminals.`
- both set but the catalog doesn't pair them: `noRoute(from, to)`: `The
  timetable on this device has no boats from Larkspur to Vallejo.`
- a terminal the timetable no longer lists (a Shortcut made before a
  rename, a stale Spotlight result): `terminalGone`, `That terminal is no
  longer in the timetable.`, never `Open WhenBoat once…` when a timetable
  is there;
- neither: the rider's trip; [with no trip known](#no-trip-known),
  `pickTerminal`.

### Reminders

`reminded(from, to, text)`: `{route heard}. {text}`, with a final `.` added
unless `text` already ends with one. `text` is what the planner or scheduler
said (`Boat horn set for 5:00 PM`, the cancelled message). Siri says it only
after the OS accepted the alert (leave-time.md "Reminders"). With no boat to
remind for, the intent says the answer dialog instead (the engine's spoken
`No more boats today. Next: …`, never the shown text without day periods).

**No leave time.** When the boat's answer is `untimed` (location off with no
minutes set, too far, or a trip never timed), there are no minutes to work an
alert out from. The intent then opens the app on that boat's reminder sheet and
sets nothing by itself, as Android's `Remind me for the next boat` does. The
rider picks the minutes there
([travel-time.md](travel-time.md#re-fixing-and-surfaces)). It is the same for
the boat of the trip shown, a boat chosen in Shortcuts on any pair, Woodstock's
remind phrase and the control, which can show no dialog. Before iOS 18.2 an
intent can't choose to open the app, so it says `minutesNeeded(appName)`.

**A chosen boat the timetable doesn't list.** `missingSailing(board,
serviceDate, now)` is all the intent says, and no alert is set. The rule is the
reminder sheet's ([leave-time.md](leave-time.md#catch-this-boat-one-off-reminders)):
a boat is gone only on a verified date.

- On a `service` or `noService` date: `That sailing is no longer in the
  timetable.`
- On any other date the boat may still run, so the sentence is the date's own
  line: `No verified timetable for tomorrow yet.`
- A boat dated before yesterday is gone, whatever the board says: all of that
  date's boats have left. A Shortcut can keep a boat for weeks.
- A sailing id that can't be read, or one that names a terminal the timetable
  doesn't list, is gone too.

Pinned by `siri/cases.json` `missingSailings`.

### No trip known

The trip an intent answers for is the one the widgets show: the trip
decision's leg, else the setup's pair, else a setup the app hasn't moved over
yet; Woodstock has its one route. With none of them (`TripSurface.known` is
false) no intent answers for a pair nobody chose:

- `When to leave`, `Next ferries` with neither end named, `Remind me to leave`
  with no boat chosen and `Switch direction` say `pickTerminal(appName)`: `Open
  WhenBoat and pick your terminal.`
- No alert is set, and `Switch direction` writes no trip.
- A phrase or a Shortcut that names a terminal, a pair or a boat still answers.
- With no timetable on the device either, `needsTimetable` comes first.

### Cancelling an alert

`cancelChoice(alerts, now)` → `{ key, ask, text }`. `alerts` are the armed
reminders (`key`, `scheduledDeparture`, `timeZone`, `from`, `to`).

- Eligible: alerts whose saved departure is after `now` (a departed one is
  about to be ended by reconcile and isn't "your boat alert").
- Removed: the eligible alert with the earliest departure, ties by key in
  code-unit order. Siri first asks `ask` (`Remove the leave alert for the
  5:20 PM ferry from San Francisco to Alameda Seaplane?`, the same day
  words, never the count of others; `requestConfirmation`, so a misheard
  request never drops an alert). Only after a yes does the intent remove it
  through the scheduler's existing remove path (the same as the sheet's
  `Remove reminder`, which also ends its countdown) and say `text`.
- `text`: `Leave alert removed for the 5:20 PM ferry from San Francisco to
  Alameda Seaplane.`, with the day as alternatives have it (` tomorrow`,
  ` on Mon`, ` on Mon Dec 14`, by the departure's terminal-local date)
  after `ferry`. Then, when others remain eligible, ` 1 more leave alert is
  still set.` or ` 2 more leave alerts are still set.`
- None eligible: key null, ask null, `No leave alert is set.` (nothing is asked).

### The sailing entity

`sailingEntity(departure, leaveBy, now, timeZone, from, to)` → `{ title,
subtitle }` for `SailingEntity`'s display (Shortcuts' ferry picker):

- title `5:20 PM ferry` (h24 `17:20 ferry`);
- subtitle `today · San Francisco → Alameda Seaplane · leave by 5:00 PM`. The
  day is the departure's day label (`today`, `tomorrow`, `Sat`,
  `Mon Dec 14`). When the leave-by falls on another terminal-local date than
  the departure, its own day label comes first: `tomorrow · … · leave by
  today 11:45 PM` (as the Live Activity's next-day line).
- with no leave time (`leaveBy` null: location off with no minutes set, too
  far, or a trip never timed) the subtitle ends at the route: `today · San
  Francisco → Alameda Seaplane`. No arrival takes the leave-by's place.
- a boat saved in a Shortcut that the timetable no longer lists keeps its
  route, over the sentence `Remind me to leave` says about it
  ([on a verified date or not](#reminders)). It never becomes another boat.

### Failure messages

| Function | Text |
|---|---|
| `needsTimetable(appName)` | `Open WhenBoat once to download the timetable.` (`Open Woodstock once …`) |
| `pickTerminal(appName)` | `Open WhenBoat and pick your terminal.` ([no trip known](#no-trip-known)) |
| `notificationsOff(appName)` | `Notifications are off for WhenBoat, so no alert was set.` |
| `minutesNeeded(appName)` | `No alert was set. Open WhenBoat and pick your minutes.` ([no leave time](#reminders), before iOS 18.2) |
| `SAILING_GONE` | `That sailing is no longer in the timetable.` ([on a verified date](#reminders)) |
| `NO_ALERT` | `No leave alert is set.` |
| `TERMINAL_GONE` | `That terminal is no longer in the timetable.` |
| `WHICH_WAY` | `Which way are you going?` (Woodstock's remind intent) |
| `sameTerminal`, `noRoute`, `noTimetable` | above |

The reminder sheet in both apps says `notificationsOff` too, when an alert
couldn't be set.

### Woodstock: the next shuttle

`shuttleDialog(directions, at, demo)` → `{ full, supporting }`. `directions`
are both directions' answers, each with its from and to, in the order the
app shows them (the remembered direction first; `Towards Oakland` on first
launch). Woodstock riders catch whichever boat comes next and often don't
say which way, so:

- When `at` names one of the two docks (the side the rider is on), only the
  direction **from** it: the answer dialog for that direction.
- Otherwise both, in the given order: `full` is the two answer dialogs'
  `full` joined with a space (each starts with its route, so both are named);
  `supporting` likewise with the two `supporting`.
- ` Demo timetable.` once at the end of both when `demo`.

Today `at` is always null from Siri: intents read no location
(`HereChecksTests`), and the remembered direction says where the rider went
last, not where they are. The rule is ready for a known side without a
privacy change (for example a later "…to Oakland" phrase).

With no screen Siri reads `full`: both directions in full, about 40 words
(owner question 7).

### Woodstock: which way to remind

"Remind me for the next shuttle" arms one boat, so it needs one way. The
way the app shows is where the rider went last, not where they are, so it
is never assumed: `IntentAnswers.shuttleWay(at:)` gives the way **from** the
dock the rider is `at` when known (towards the side they're not on), and
otherwise Siri asks `WHICH_WAY` (`Which way are you going?`) between the
two ways (`requestDisambiguation`), each titled with its heard route line
(`Alameda Bohol Circle to Jack London Water Shuttle`), the shown one first.
A Shortcut can set the way (`Direction`) and skips the question. Intents
pass `at` = null today, so Siri always asks.

## Spotlight

Terminals are indexed (`IndexedEntity`) and open the app on that terminal
(`OpenIntent`): from it to `terminalChoice`'s pick for `from`, shown for a
moment like a tapped alert's pair (never a pick; `Back to my trip`
returns). Indexed only for the real timetable, never in demo mode, again
when the catalog's terminals change. Only terminals: public catalog data. Never sailings,
departure times, trips, reminders or history (a stale indexed time could be
read as an answer without the engine's rounding). The index stays on the
device.

## Privacy

Nothing new leaves the device. Siri, Spotlight and Shortcuts requests are
handled by Apple under Apple's policy ([../privacy/inventory.md](../privacy/inventory.md)).
No intent reads location or the trip memory: `terminalChoice`'s
`remembered` comes from the trip decision and the setup's pair already on
the device (as the widgets read them); nothing is counted or logged.

## Owner questions

1. **One terminal named** (research question 4): the default above (the
   rider's usual other end, else the most-served, naming up to two others)
   is built as the recommendation. Alternatives: list every destination,
   or have Siri ask "Which boat?".
2. **Woodstock wording:** answers use the data's short names (`Alameda
   Bohol Circle to Jack London Water Shuttle`) and the noun `ferry`. Dock
   labels (`Alameda Landing`) or `shuttle` in engine strings are pending
   decisions in woodstock.md.
3. **Cancel picks the next alert only.** Cancelling every alert at once
   could surprise a rider with alerts on two days.
4. **A Woodstock app-name synonym** (research: "Woodstock" is a common word
   Siri may mishear), for example `INAlternativeAppNames` "Woodstock
   Shuttle". Not added.
5. **Opening a terminal from Spotlight** shows the pair for a moment; making
   it the rider's pick is the alternative.
6. **The Mac control opens the app** (a menu-bar app) to arm the alert, so
   permission, the horn sound and reconcile are the app's; running it in the
   widget extension was not verified and is avoided.
7. **Woodstock's spoken answer is long**: with no screen, both directions
   in full (about 40 words, each with its `Next option`). Hear it by voice;
   the alternative is each direction's headline only.
8. **Cancel asks first** (`Remove the leave alert for …?`). Built because
   Apple's guidance is to confirm a destructive action and a misheard
   request would otherwise drop an alert silently; dropping the question
   makes cancel one step.
9. **Woodstock's remind always asks which way** (no location in intents).
   The alternative is assuming the way the app shows, which is where the
   rider went last and can arm the wrong boat.

## Next steps (not phase 1)

- Android assistant (App Actions are going away with Assistant; AppFunctions
  needs a privacy decision), the watch's own Siri phrases, and
  `SnippetIntent` (a bell inside the Siri card, iOS 26).
- Dialog-level intent tests: AppIntentsTesting (iOS 27) runs the intents
  and queries Spotlight, but returns an intent's value, not its dialog; the
  words are pinned in `swift test` instead (`IntentAnswersTests`).
- "Last boat tonight" and "first boat tomorrow" phrases, fixtures first.

<!-- files -->

## Code that follows this page

- **Apple:** [Entities.swift](../../apple/WhenBoat/Intents/Entities.swift), [IntentAnswers.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/IntentAnswers.swift), [IntentSupport.swift](../../apple/Shared/App/IntentSupport.swift), [SharedIntents.swift](../../apple/Shared/App/SharedIntents.swift), [Snippets.swift](../../apple/WhenBoat/Intents/Snippets.swift), [Voice.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Voice.swift), [WhenToLeaveIntent.swift](../../apple/WhenBoat/Intents/WhenToLeaveIntent.swift)
- **Android:** [Voice.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Voice.kt)
- **Web:** [voice.ts](../../web/src/lib/engine/voice.ts)

<!-- /files -->
