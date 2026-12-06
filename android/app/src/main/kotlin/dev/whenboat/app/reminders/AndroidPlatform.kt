package dev.whenboat.app.reminders

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.net.toUri
import dev.whenboat.app.MainActivity
import dev.whenboat.app.R
import dev.whenboat.core.engine.ReminderSound
import java.time.Instant

/** AlarmManager-backed leave alerts, one PendingIntent per reminder key. */
class AndroidAlarmScheduler(
    private val context: Context,
    private val profile: String,
) : AlarmScheduler {
    private val am = context.getSystemService(AlarmManager::class.java)

    override fun canScheduleExact(): Boolean = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()

    private fun pending(key: String): PendingIntent =
        PendingIntent.getBroadcast(
            context,
            0,
            Intent(context, ReminderReceiver::class.java)
                .setAction(ReminderReceiver.ACTION_LEAVE)
                .setData(
                    Uri
                        .Builder()
                        .scheme("whenboat-alarm")
                        .authority(profile)
                        .appendPath(key)
                        .build(),
                ).putExtra(ReminderReceiver.EXTRA_KEY, key)
                .putExtra(ReminderReceiver.EXTRA_PROFILE, profile),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

    override fun schedule(
        key: String,
        fireAt: Instant,
    ): ScheduleResult {
        val pi = pending(key)
        val at = fireAt.toEpochMilli()
        if (canScheduleExact()) {
            try {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
                return ScheduleResult.Exact
            } catch (_: SecurityException) {
                // Permission revoked between the check and the call: fall through to inexact.
            }
        }
        return try {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
            ScheduleResult.Inexact
        } catch (_: RuntimeException) {
            ScheduleResult.Failed
        }
    }

    override fun cancel(key: String) {
        am.cancel(pending(key))
    }
}

class AndroidNotificationGate(
    private val context: Context,
) : NotificationGate {
    override fun notificationsAllowed(): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            return false
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled()
    }

    override fun channelState(sound: ReminderSound): ChannelState {
        Channels.ensure(context)
        val ch =
            context.getSystemService(NotificationManager::class.java).getNotificationChannel(Channels.forSound(sound))
                ?: return ChannelState.Blocked
        return when {
            ch.importance == NotificationManager.IMPORTANCE_NONE -> {
                ChannelState.Blocked
            }

            sound == ReminderSound.Horn && (ch.sound == null || ch.importance < NotificationManager.IMPORTANCE_DEFAULT) -> {
                ChannelState.Silent
            }

            else -> {
                ChannelState.Enabled
            }
        }
    }
}

class AndroidReminderPoster(
    private val context: Context,
) : ReminderPoster {
    private fun allowed(): Boolean = AndroidNotificationGate(context).notificationsAllowed()

    private fun openSailing(r: ArmedReminder): PendingIntent =
        PendingIntent.getActivity(
            context,
            r.key.hashCode(),
            Intent(Intent.ACTION_VIEW, "whenboat://sailing/${Uri.encode(r.sailingId)}".toUri(), context, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

    override fun postLeave(
        reminder: ArmedReminder,
        title: String,
        body: String,
    ) {
        if (!allowed()) return
        Channels.ensure(context)
        val n =
            NotificationCompat
                .Builder(context, Channels.forSound(reminder.sound))
                .setSmallIcon(R.drawable.ic_stat_whenboat)
                .setColor(ContextCompat.getColor(context, R.color.accent))
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setWhen(reminder.fireAt)
                .setShowWhen(true)
                .setAutoCancel(true)
                .setContentIntent(openSailing(reminder))
                .build()
        notify(reminder.key.hashCode(), n)
    }

    override fun postNotice(
        reminder: ArmedReminder,
        message: String,
    ) {
        if (!allowed()) return
        Channels.ensure(context)
        val n =
            NotificationCompat
                .Builder(context, Channels.LEAVE_QUIET)
                .setSmallIcon(R.drawable.ic_stat_whenboat)
                .setColor(ContextCompat.getColor(context, R.color.accent))
                .setContentTitle(context.getString(R.string.notice_title))
                .setContentText(message)
                .setStyle(NotificationCompat.BigTextStyle().bigText(message))
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setAutoCancel(true)
                .setContentIntent(openSailing(reminder))
                .build()
        notify(reminder.key.hashCode(), n)
    }

    private fun notify(
        id: Int,
        n: android.app.Notification,
    ) {
        try {
            NotificationManagerCompat.from(context).notify(id, n)
        } catch (_: SecurityException) {
            // Permission withdrawn after the check; nothing to post.
        }
    }
}
