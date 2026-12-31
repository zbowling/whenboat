// Seams between reminder logic and Android, so the logic runs in JVM tests
// with fakes and on devices with AlarmManager / NotificationManager.
// Rules: docs/flows/reminder.md.
package dev.whenboat.app.reminders

import dev.whenboat.core.engine.ReminderSound
import java.time.Duration
import java.time.Instant

enum class ScheduleResult { Exact, Inexact, Failed }

interface AlarmScheduler {
    fun canScheduleExact(): Boolean

    /** Replaces any alarm with the same [key]. */
    fun schedule(
        key: String,
        fireAt: Instant,
    ): ScheduleResult

    fun cancel(key: String)
}

enum class ChannelState { Enabled, Silent, Blocked }

interface NotificationGate {
    fun notificationsAllowed(): Boolean

    fun channelState(sound: ReminderSound): ChannelState

    /**
     * The rider restricted WhenBoat's battery use: Android then holds its
     * alarms until the app is opened, so no alert can sound on time.
     */
    fun backgroundRestricted(): Boolean = false
}

/** Posts notifications. The receiver uses the real one; tests record calls. */
interface ReminderPoster {
    /** [at]: when it is delivered, which the notification shows (never the planned alert instant). */
    fun postLeave(
        reminder: ArmedReminder,
        title: String,
        body: String,
        at: Instant,
    )

    /** [lasts]: Android takes it down by itself after this long, so it can't be read on another day. Null: never. */
    fun postNotice(
        reminder: ArmedReminder,
        message: String,
        lasts: Duration?,
    )

    /** Takes down what [postNotice] posted for the reminder with this notification id. */
    fun withdraw(notificationId: Int)

    /**
     * A new timetable renamed the trip of a reminder whose alert has already
     * sounded: if that alert is still showing, a tap now opens the renamed
     * sailing. Silent (never a second sound), and an alert the rider has
     * dismissed stays dismissed.
     */
    fun retarget(reminder: ArmedReminder)
}
