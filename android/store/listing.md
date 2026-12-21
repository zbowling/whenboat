# Google Play listing: WhenBoat

> **Superseded for 1.1:** the Play text for both apps in every language is
> in [../../docs/release/store-listing/](../../docs/release/store-listing/README.md)
> (`play/<app>/<locale>.json`). The notes for the owner at the end of this
> page still apply.

> **Out of date:** this draft describes saved commutes, morning and evening
> windows and the walk timer, which the trip picked for you replaced
> ([../../docs/domain/commute-model.md](../../docs/domain/commute-model.md)),
> and names San Francisco Bay Ferry as the only operator
> ([../../docs/state.md](../../docs/state.md) "Coverage").
> Rewrite it from the iOS copy in
> [../../docs/release/store-worksheet.md](../../docs/release/store-worksheet.md),
> in Android's words, before the Play submission.

## App name

WhenBoat

## Short description (≤ 80 characters)

When to leave for your ferry. One clear answer, offline, no account.

## Full description

WhenBoat answers one question for your usual ferry: when do you need to leave?

"Leave here in 12 min." Under that: when to leave work and which sailing that
gets you, plus the next option if you miss it. WhenBoat counts the minutes
it takes you to reach the terminal and the boarding margin you want, so the
time it shows is when to walk out the door, not when the boat departs.

**Made for commuters**
• Set up your commute once: home and work terminals, your days, and your
morning and evening windows.
• WhenBoat shows the right direction for the time of day. Flip it any time.
• Tell it how you get to the terminal: walking, biking, driving or transit. It
can estimate a walk from the path distance you enter, or you can time your
real walk with the built-in stopwatch. You always confirm the minutes.
• Optional: turn on "Use my location" and, while WhenBoat is open and during a
trip you start with On my way, it estimates your walk, bike ride or drive to
the terminal from where you are. Your location stays on your phone. WhenBoat
never sends or saves it.

**Catch this boat**
• Pick any sailing and get one alert when it's time to leave, with a boat-horn
sound or a quiet alert.
• If that sailing is cancelled, WhenBoat removes the alert, tells you, and
offers later boats to pick from. A delay never makes it tell you to leave
later.
• WhenBoat confirms a reminder only after Android has accepted it, and tells you
plainly if notifications or exact alarms are turned off.

**Works offline**
• WhenBoat saves up to two weeks of the published timetable on your phone and
refreshes it in the background. When you have a connection, live departure
estimates are used where the operator publishes them.
• It never guesses. If the saved timetable has run out, it says
"Timetable expired" instead of showing times it can't verify.

**Home-screen widget**
• Shows the time to leave, for example "Leave 5:00 · 5:20 ferry to Alameda
Seaplane". The widget shows a clock time, not a countdown, so it is never
out of date.

**Easy to read**
• Large, clear type that scales with your text-size setting. Built for
TalkBack, dark mode and high contrast, with 12- or 24-hour time.

**Private by design**
• No account, no ads, no tracking, no analytics. Location is optional and never
leaves your phone.

Currently covers San Francisco Bay Ferry routes. Timetable data comes from the
operator's published schedules. WhenBoat is an independent app and is not
affiliated with or endorsed by any ferry operator. Always check the operator
for service changes.

## Notes (not part of the listing)

- The listing describes only shipped features (see the note at the top). The application id (`com.whenboat.app`), API host
  (`api.whenboat.com`) and web host (`whenboat.com`, for Privacy, Terms
  and Support) are set in `android/gradle.properties`. Check the operator
  attribution text against the apps before publishing ("Timetable data
  from San Francisco Bay Ferry.", "Timetable data from Golden Gate
  Ferry.", and the two transcribed operators'
  [lines](../../docs/release/checklist.md#data-sources-and-names)).
- Store icon: `android/store/play-icon-512.png` (generated; don't hand-edit).
- Screenshots: `docs/screenshots/android/` show the debug **demo** timetable
  with its "Demo timetable" marker. Capture store screenshots from a release
  build with live data, or say that the times shown are examples.
- Data safety form: no data collected or shared. v1 sends no route counts
  (`whenboat.telemetryAvailable=false`, docs/platforms/android.md
  "Telemetry"); if a later version turns the opt-in counter on, declare
  optional anonymous route counts (two terminal ids, region, app version,
  platform) and describe the setting here. No location collected: the optional
  estimate uses it on the device, in memory only. No account.
