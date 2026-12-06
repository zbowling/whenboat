// Seams between reminder logic and Android, so the logic runs in JVM tests
// with fakes and on devices with AlarmManager / NotificationManager.
package dev.whenboat.app.reminders

import dev.whenboat.core.engine.ReminderSound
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
}

/** Posts notifications. The receiver uses the real one; tests record calls. */
interface ReminderPoster {
    fun postLeave(
        reminder: ArmedReminder,
        title: String,
        body: String,
    )

    fun postNotice(
        reminder: ArmedReminder,
        message: String,
    )
}
