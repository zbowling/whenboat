# Reminders and the live countdown

Leave alerts, from the tap that sets one to the horn, and the countdown on the Lock Screen.
Which instant to alert at, and what to say, is `:core`'s; the sheet that sets an alert is in [ui/](../ui/AGENTS.md); the countdown while the rider is on the way is in [live/](../live/AGENTS.md).
Start with the flow, [The reminder](../../../../../../../../../docs/flows/reminder.md), then [ReminderManager.kt](ReminderManager.kt), which turns the engine's plans into alarms and notices, and [AndroidPlatform.kt](AndroidPlatform.kt), which sets and posts them.
The full rules are in [android.md](../../../../../../../../../docs/platforms/android.md#reminders-catch-this-boat).

## Say only what will happen

- `Boat horn set for …` shows only after AlarmManager accepted an exact alarm, on a horn channel that is on. Restricted battery use is never confirmed as on time.
- Every `Reminder set` (the panel's action, rows, timetable rows, the sheet, the tile) goes through `reminderDelivery`, which says `about 5:00 PM` or `notifications are off` when that is the truth.
- An inexact alert is a window that ends at its time, plus an idle backup. An exact alert has the same backup, which outlives a rider turning off `Alarms & reminders`.
- A reminder that can't be saved takes its alarm back.

## Before an alert is shown

- Everything Android hands over (the alarm, the backup, one missed while the phone was off) goes through `:core deliver` with the newest board. `drop` after the boat has left, so never `Leave now` for a boat that has gone. `remove` posts the notice. `show` posts the alert stamped with the moment it arrives, never the planned one.
- An alert sounds once. The reminder is then kept as `sounded`, with no alarm, until its boat leaves. Screens, the tile and the countdown read only `ReminderState.armed`.
- Every process start sets the alarms again (`AppGraph.rearmAll`).

## When the timetable changes

- New data goes through `:core reconcile` for every stored reminder, with its own saved minutes and sound. An alert never moves later and never sounds twice.
- A cancelled boat, a skipped stop or a sailing gone from a timetable that covers its day removes the reminder and says why, with other boats from the nine days the sheet offers (`TimetableSnapshot.boardFrom`). The notice ends with its boat's day at the latest.
- A move to an earlier time is confirmed only once AlarmManager has accepted it.
- The key is `{region}|{serviceDate}|{tripId}|{originId}`, and setting the same key again replaces the alarm. A renamed trip moves the reminder, its notices and its alarm to the new key silently, at the same instant. Only a reminder that stays set gets an alarm under the new key.

## Notifications

- An alert, its notice and its countdown share `ArmedReminder.notificationId`, which stays the same when the key changes. Never work it out from the current key. An alert still showing is pointed at the renamed boat silently (`ReminderPoster.retarget`).
- The countdown alone has the tag `countdown`; one with no alert has an id of its own. A trip has `LiveTrips.NOTIFICATION_ID` and no tag.
- The alert and the notice cancel the countdown before they post, and a refresh cancels only (`countdown`, id). A refresh reading an old list of notifications can then never remove an alert that is waiting to show.
- A tap on an alert or its notice opens the full timetable at the sailing's row, with no sheet, and picks that trip. After an alert that has sounded, the panel behind is about that boat again.
- Channels are created once and never deleted or made again, so what the rider changed stays. Only their name and description follow the app's language (`Channels.relabel`). The one exception is the retired `heads_up`, deleted at every start. All of them: [android.md](../../../../../../../../../docs/platforms/android.md#channels).
- The commute heads-up is retired. [HeadsUp.kt](HeadsUp.kt) only cancels an alarm an older build left.

## The live countdown

- One countdown at a time: the soonest leave-by of the alerts, unless the rider started one ([flow](../../../../../../../../../docs/flows/live-countdown.md#pick-one-alerts-countdown)). `LiveUpdate.refresh` asks at every alarm, change and return, and sets the alarm for the next alert's turn.
- A countdown the rider swiped away stays away: `ArmedReminder.countdownEnded`, until the alert is set again.
- Every word is `:core liveContent`'s, laid out by `LiveNotification.parts`. The system draws only the running digits and the bar.
- Without exact alarms, never post anything that stops being true before `endAt`: post the engine's fallback. `LiveNotificationTest` walks every post.
- What the countdown remembers (`follow`) is one file under `noBackupFilesDir`, and never holds a `cannot` roll or anything else worked out from location.
- The horn takes the countdown's place and gains `On my way`. When the rider dismisses the horn, the countdown comes back.

More: [android.md](../../../../../../../../../docs/platforms/android.md#live-countdown-live-update) and [live-activity.md](../../../../../../../../../docs/domain/live-activity.md#android-live-update).

<!-- files -->

Up: [android](../../../../../../../../AGENTS.md)

## Files, by the doc they follow

### [Live Activity: the leave countdown and "On my way"](../../../../../../../../../docs/domain/live-activity.md)

- [LiveNotification.kt](LiveNotification.kt): The engine's live content as an Android notification
- [LiveSession.kt](LiveSession.kt): The live countdown's one session: which boat it follows, with the minutes it plans with, and the engine's `follow` (the floors, the latched rolls)
- [LiveUpdate.kt](LiveUpdate.kt): The live countdown: one ongoing, silent notification whose every word is :core liveContent's, with a system chronometer, and on Android 16 a ProgressStyle bar…

### [Route alerts: a notification when a route has a problem](../../../../../../../../../docs/domain/route-alerts.md)

- [Channels.kt](Channels.kt): Notification channels

### [The reminder: a horn before it's time to go](../../../../../../../../../docs/flows/reminder.md)

- [AndroidPlatform.kt](AndroidPlatform.kt): Sets leave alerts with AlarmManager, posts them, and reads what the phone lets WhenBoat do
- [Platform.kt](Platform.kt): Seams between reminder logic and Android, so the logic runs in JVM tests with fakes and on devices with AlarmManager / NotificationManager
- [Receivers.kt](Receivers.kt): Takes in what Android sends the reminders, from a leave alert falling due to a restart or a clock change that means setting them again
- [ReminderManager.kt](ReminderManager.kt): "Catch this boat": arms, reconciles and fires one-off leave reminders
- [ReminderModels.kt](ReminderModels.kt): A "catch this boat" reminder the OS accepted
- [RemovalNotice.kt](RemovalNotice.kt): The boats a removed reminder's notice still offers, and how long the notice waits on the main screen

### [Android](../../../../../../../../../docs/platforms/android.md)

- [HeadsUp.kt](HeadsUp.kt): The retired commute heads-up: nothing schedules or posts one
- [ReminderStore.kt](ReminderStore.kt): Keeps the armed reminders on this phone

<!-- /files -->
