package dev.whenboat.app.reminders

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import dev.whenboat.app.graph
import dev.whenboat.app.widget.WidgetUpdater
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

private val receiverScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

/** Runs [block] off the main thread while keeping the broadcast alive. */
internal fun BroadcastReceiver.async(block: suspend () -> Unit) {
    val pending = goAsync()
    receiverScope.launch {
        try {
            block()
        } finally {
            pending.finish()
        }
    }
}

/** Leave alerts and routine heads-ups, delivered by AlarmManager. */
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
                async {
                    val s = profile.settings.current()
                    profile.reminders.onAlarm(key, g.boardLookup(profile), g.clockFormat(s))
                }
            }

            ACTION_HEADS_UP -> {
                async { HeadsUp.onFire(context, profile) }
            }
        }
    }

    companion object {
        const val ACTION_LEAVE = "dev.whenboat.app.action.LEAVE_ALERT"
        const val ACTION_HEADS_UP = "dev.whenboat.app.action.HEADS_UP"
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
            "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED",
            -> {
                async {
                    val g = context.graph
                    g.live.reminders.rearmAll()
                    g
                        .profileFor("demo")
                        ?.takeIf { it !== g.live }
                        ?.reminders
                        ?.rearmAll()
                    g.afterDataChange()
                    WidgetUpdater.updateAll(context)
                }
            }
        }
    }
}
