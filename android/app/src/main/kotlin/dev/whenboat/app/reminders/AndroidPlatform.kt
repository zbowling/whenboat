package dev.whenboat.app.reminders

import android.Manifest
import android.app.ActivityManager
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
import dev.whenboat.app.MainActivity
import dev.whenboat.app.R
import dev.whenboat.app.Variant
import dev.whenboat.app.ui.DeepLink
import dev.whenboat.core.engine.ReminderSound
import java.time.Duration
import java.time.Instant

private const val INEXACT_WINDOW_MINUTES = 10L

/** How early an inexact leave alert may come: Android's smallest delivery window for inexact alarms (API 31+). */
val INEXACT_WINDOW: Duration = Duration.ofMinutes(INEXACT_WINDOW_MINUTES)

/**
 * AlarmManager-backed leave alerts, one PendingIntent per reminder key.
 *
 * Exact when the rider allows "Alarms & reminders". Otherwise Android only
 * promises a delivery window, and its default window opens at the trigger time
 * and can run an hour late, after the boat has gone. So an inexact alert is
 * set as a window that *ends* at leave-by (it may come up to 10 minutes early,
 * never late), plus an allow-while-idle backup at leave-by for a phone in Doze,
 * where windowed alarms wait for a maintenance window. Whichever arrives first
 * posts; the receiver drops the reminder once the boat has left.
 *
 * An exact alert gets the same backup at leave-by: revoking "Alarms &
 * reminders" removes the app's exact alarms and ends its process without a
 * broadcast, and the backup (inexact, so it survives) still alerts. When the
 * exact alarm fires first, posting cancels the backup.
 */
class AndroidAlarmScheduler(
    private val context: Context,
    private val profile: String,
) : AlarmScheduler {
    private val am = context.getSystemService(AlarmManager::class.java)

    override fun canScheduleExact(): Boolean = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()

    private fun pending(
        key: String,
        backup: Boolean = false,
    ): PendingIntent =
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
                        .apply { if (backup) appendPath("idle") }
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
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending(key, backup = true))
                return ScheduleResult.Exact
            } catch (_: SecurityException) {
                // Permission revoked between the check and the call: fall through to inexact.
            }
        }
        return try {
            am.setWindow(AlarmManager.RTC_WAKEUP, at - INEXACT_WINDOW.toMillis(), INEXACT_WINDOW.toMillis(), pi)
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending(key, backup = true))
            ScheduleResult.Inexact
        } catch (_: RuntimeException) {
            ScheduleResult.Failed
        }
    }

    override fun cancel(key: String) {
        am.cancel(pending(key))
        am.cancel(pending(key, backup = true))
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

    /** The system can still ask for notifications: API 33+ and the permission isn't granted. */
    fun canAsk(): Boolean =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED

    override fun backgroundRestricted(): Boolean = context.getSystemService(ActivityManager::class.java).isBackgroundRestricted

    /** Sounds whose alerts can't be heard now: every one with notifications off, or a blocked channel. */
    fun silencedSounds(): Set<ReminderSound> {
        if (!notificationsAllowed()) return ReminderSound.entries.toSet()
        return ReminderSound.entries.filter { channelState(it) == ChannelState.Blocked }.toSet()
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
    /** A leave alert was just posted (the tap splash keeps quiet around it). */
    private val onLeavePosted: () -> Unit = {},
    /** The profile key its alerts belong to (`live` or `demo`). */
    private val profile: String = "live",
) : ReminderPoster {
    private fun lookAgain(r: ArmedReminder): PendingIntent =
        PendingIntent.getBroadcast(
            context,
            r.notificationId,
            Intent(context, ReminderReceiver::class.java)
                .setAction(ReminderReceiver.ACTION_LIVE_UPDATE)
                .setData(
                    Uri
                        .Builder()
                        .scheme("whenboat-horn")
                        .authority(profile)
                        .appendPath(r.key)
                        .build(),
                ).putExtra(ReminderReceiver.EXTRA_PROFILE, profile),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

    private fun allowed(): Boolean = AndroidNotificationGate(context).notificationsAllowed()

    private fun openSailing(r: ArmedReminder): PendingIntent =
        PendingIntent.getActivity(
            context,
            r.notificationId,
            Intent(Intent.ACTION_VIEW, DeepLink.sailingLink(r.sailingId), context, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

    override fun postLeave(
        reminder: ArmedReminder,
        title: String,
        body: String,
        at: Instant,
    ) {
        if (!allowed()) return
        Channels.ensure(context)
        val n =
            NotificationCompat
                .Builder(context, Channels.forSound(reminder.sound))
                .setSmallIcon(R.drawable.ic_stat_whenboat)
                .setColor(ContextCompat.getColor(context, R.color.notification_accent))
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                // When it arrived: a late alert must not look like an on-time one.
                .setWhen(at.toEpochMilli())
                .setShowWhen(true)
                .setAutoCancel(true)
                .setContentIntent(openSailing(reminder))
                // Dismissed, the countdown comes back following the boat the engine names (decision 16).
                .setDeleteIntent(lookAgain(reminder))
                .apply {
                    // `On my way` (WhenBoat): an explicit, immutable intent to the app's own non-exported alias.
                    if (Variant.onMyWay && !reminder.fromPlace) {
                        addAction(
                            R.drawable.ic_stat_whenboat,
                            context.getString(R.string.on_my_way),
                            LiveUpdate.onMyWayIntent(context, profile, reminder.notificationId, reminder.key),
                        )
                    }
                }.build()
        notify(reminder, n)
        onLeavePosted()
    }

    override fun postNotice(
        reminder: ArmedReminder,
        message: String,
        lasts: Duration?,
    ) {
        if (!allowed()) return
        Channels.ensure(context)
        val n =
            NotificationCompat
                .Builder(context, Channels.LEAVE_QUIET)
                .setSmallIcon(R.drawable.ic_stat_whenboat)
                .setColor(ContextCompat.getColor(context, R.color.notification_accent))
                .setContentTitle(context.getString(R.string.notice_title))
                .setContentText(message)
                .setStyle(NotificationCompat.BigTextStyle().bigText(message))
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setAutoCancel(true)
                .setContentIntent(openSailing(reminder))
                .apply { lasts?.let { setTimeoutAfter(it.toMillis()) } }
                .build()
        notify(reminder, n)
    }

    override fun withdraw(notificationId: Int) = NotificationManagerCompat.from(context).cancel(notificationId)

    /**
     * Rebuilds the alert still on screen with the renamed sailing's tap
     * target; everything else (text, channel, the delivery time) is kept, and
     * only-alert-once keeps the update silent. Nothing is posted when it's
     * gone (dismissed, tapped, or replaced by a notice).
     */
    override fun retarget(reminder: ArmedReminder) {
        if (!allowed()) return
        val shown =
            context
                .getSystemService(NotificationManager::class.java)
                .activeNotifications
                .firstOrNull { it.tag == null && it.id == reminder.notificationId } ?: return
        val n =
            android.app.Notification.Builder
                .recoverBuilder(context, shown.notification)
                .setContentIntent(openSailing(reminder))
                .setOnlyAlertOnce(true)
                .build()
        try {
            NotificationManagerCompat.from(context).notify(reminder.notificationId, n)
        } catch (_: SecurityException) {
            // Permission withdrawn after the check; the alert keeps its old target.
        }
    }

    /** Takes the countdown's place: the countdown (same id, its own tag) is removed first. */
    private fun notify(
        r: ArmedReminder,
        n: android.app.Notification,
    ) {
        LiveUpdate.removeFor(context, r)
        try {
            NotificationManagerCompat.from(context).notify(r.notificationId, n)
        } catch (_: SecurityException) {
            // Permission withdrawn after the check; nothing to post.
        }
    }
}
