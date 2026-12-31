// The retired commute heads-up: nothing schedules or posts one. An earlier
// build may have left its alarm set, or one showing, when the app updates.
package dev.whenboat.app.reminders

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationManagerCompat
import androidx.core.net.toUri

object HeadsUp {
    private const val NOTIFICATION_ID = 7001

    /** The alarm as earlier builds set it. Android matches it by the action, the link and the request code, so they stay. */
    private fun pending(
        context: Context,
        profile: String,
    ): PendingIntent =
        PendingIntent.getBroadcast(
            context,
            1,
            Intent(context, ReminderReceiver::class.java)
                .setAction(ReminderReceiver.ACTION_HEADS_UP)
                .setData("whenboat-headsup://$profile".toUri())
                .putExtra(ReminderReceiver.EXTRA_PROFILE, profile),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

    fun cancel(context: Context) {
        val am = context.getSystemService(AlarmManager::class.java)
        listOf("live", "demo").forEach { am.cancel(pending(context, it)) }
    }

    /** Removes a posted heads-up for [sailingId]: a one-off reminder for that sailing replaces it. */
    fun dismissFor(
        context: Context,
        sailingId: String,
    ) {
        NotificationManagerCompat.from(context).cancel(sailingId, NOTIFICATION_ID)
    }
}
