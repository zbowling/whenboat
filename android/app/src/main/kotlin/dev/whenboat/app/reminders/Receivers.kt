// Takes in what Android sends the reminders, from a leave alert falling due to a restart or a
// clock change that means setting them again. Rules: docs/flows/reminder.md.
package dev.whenboat.app.reminders

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import dev.whenboat.app.StorageErrors
import dev.whenboat.app.graph
import dev.whenboat.app.widget.WidgetUpdater
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

private val receiverScope = CoroutineScope(SupervisorJob() + Dispatchers.Default + StorageErrors)

/**
 * Runs [block] off the main thread while keeping the broadcast alive, once the
 * saved timetable has been read (a receiver can start the process).
 */
internal fun BroadcastReceiver.async(
    context: Context,
    block: suspend () -> Unit,
) {
    val pending = goAsync()
    receiverScope.launch {
        try {
            context.graph.ready()
            block()
        } finally {
            pending.finish()
        }
    }
}

/** Leave alerts and countdown looks (AlarmManager), and the countdown swiped away. */
class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(
        context: Context,
        intent: Intent,
    ) {
        val g = context.graph
        val profile = g.profileFor(intent.getStringExtra(EXTRA_PROFILE)) ?: return
        when (intent.action) {
            ACTION_LEAVE -> {
                val key = intent.getStringExtra(EXTRA_KEY) ?: return
                async(context) {
                    val s = profile.settings.current()
                    profile.reminders.onAlarm(key, g.boardLookup(profile), g.clockFormat(s))
                    // The horn took this countdown's place; the next alert may start its own.
                    g.refreshLiveUpdate(profile)
                }
            }

            ACTION_LIVE_UPDATE -> {
                async(context) { g.refreshLiveUpdate(profile) }
            }

            // The rider swiped the countdown away: it ends (and the alert that started it doesn't bring it back).
            ACTION_LIVE_DISMISSED -> {
                async(context) { g.endLiveUpdate(profile, intent.data?.lastPathSegment?.toIntOrNull()) }
            }
        }
    }

    companion object {
        const val ACTION_LEAVE = "dev.whenboat.app.action.LEAVE_ALERT"

        /** The retired commute heads-up's alarm, set by earlier builds: nothing happens when one fires ([HeadsUp]). */
        const val ACTION_HEADS_UP = "dev.whenboat.app.action.HEADS_UP"

        const val ACTION_LIVE_UPDATE = "dev.whenboat.app.action.LIVE_UPDATE"
        const val ACTION_LIVE_DISMISSED = "dev.whenboat.app.action.LIVE_DISMISSED"
        const val EXTRA_KEY = "key"
        const val EXTRA_PROFILE = "profile"
    }
}

/** Boot, clock and zone changes, app updates and exact-alarm permission changes. */
class SystemEventsReceiver : BroadcastReceiver() {
    override fun onReceive(
        context: Context,
        intent: Intent,
    ) {
        when (intent.action) {
            Intent.ACTION_BOOT_COMPLETED,
            Intent.ACTION_TIME_CHANGED,
            Intent.ACTION_TIMEZONE_CHANGED,
            Intent.ACTION_MY_PACKAGE_REPLACED,
            Intent.ACTION_LOCALE_CHANGED,
            "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED",
            -> {
                async(context) {
                    val g = context.graph
                    // A visible screen recomputes "today", the zone note and its next wake-up.
                    if (intent.action == Intent.ACTION_TIME_CHANGED || intent.action == Intent.ACTION_TIMEZONE_CHANGED) g.onClockChanged()
                    g.rearmAll()
                    g.afterDataChange()
                    WidgetUpdater.updateAll(context)
                }
            }
        }
    }
}
