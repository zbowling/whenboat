// The live countdown while a leave alert is set (docs/design/surfaces.md,
// "Android extras"): one ongoing, silent notification with `Leave by 5:00 ·
// 5:20 ferry`, the route, and a system chronometer counting down to leave-by.
// On Android 16 it uses ProgressStyle (the boat waiting at the start of the
// route line) and asks to be promoted to a Live Update, whose status-bar chip
// shows the mark and the timer, never the app name. Earlier versions get the
// same ongoing notification and chronometer without the style.
//
// It starts when the alert is set, or three hours before leave-by for a later
// alert, and it ends at departure (setTimeoutAfter), when the rider removes the
// alert, or when the horn alert or a cancellation notice takes its place: those
// use the reminder's notification id (ArmedReminder.notificationId, which a
// renamed trip's re-key keeps) without the countdown's tag, and remove
// the countdown before they post, so the rider sees one notification at a time
// and a countdown cleanup can never remove an alert. Only the soonest alert
// gets a countdown. Text: :core liveCountdownText (the per-sailing line the
// `live` fixtures pin, with leave-by never later than the alert).
package dev.whenboat.app.reminders

import android.app.AlarmManager
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.service.notification.StatusBarNotification
import androidx.annotation.RequiresApi
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.graphics.drawable.IconCompat
import androidx.core.net.toUri
import dev.whenboat.app.MainActivity
import dev.whenboat.app.Profile
import dev.whenboat.app.R
import dev.whenboat.app.ui.DeepLink
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.LiveUpdateText
import dev.whenboat.core.engine.liveCountdownText
import dev.whenboat.core.engine.liveUpdateStartsAt
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.DepartureBoard
import java.time.Duration
import java.time.Instant

object LiveUpdate {
    /** One segment for the whole route line; the boat waits at its start until you leave. */
    private const val ROUTE_LENGTH = 100

    /** The countdown's notification tag: its id is the reminder's, shared with the alert, which has no tag. */
    internal const val TAG = "countdown"

    /** Which armed reminder has a countdown now, and when to look again if none does. Pure. */
    data class Plan(
        val show: ArmedReminder?,
        /** The next instant a countdown should start (only when nothing is shown). */
        val nextStart: Instant?,
    )

    fun plan(
        reminders: List<ArmedReminder>,
        now: Instant,
    ): Plan {
        // Due or past alerts are the horn's job now; never count down past leave-by.
        val soonest = reminders.filter { it.fireAt > now.toEpochMilli() }.minByOrNull { it.fireAt } ?: return Plan(null, null)
        val start = liveUpdateStartsAt(Instant.ofEpochMilli(soonest.fireAt))
        return if (start <= now) Plan(soonest, null) else Plan(null, start)
    }

    /**
     * Brings the countdown in line with [profile]'s armed reminders: posts or
     * updates the soonest one, removes any other, and schedules a non-waking
     * check for the next one's start. [wallTime] maps the profile's clock to
     * the device's (the demo's clock is pinned; the system's chronometer isn't).
     */
    suspend fun refresh(
        context: Context,
        profile: Profile,
        clock: ClockFormat,
        wallTime: (Instant) -> Instant,
    ) {
        val now = profile.now()
        val plan = plan(profile.reminderStore.current().reminders, now)
        val show = plan.show?.takeIf { AndroidNotificationGate(context).notificationsAllowed() }
        removeOthers(context, show?.notificationId)
        if (show != null) post(context, profile, show, clock, wallTime)
        scheduleStart(context, profile, plan.nextStart)
    }

    /** Settings → Reset, or leaving the demo with nothing armed. */
    fun cancelAll(context: Context) {
        removeOthers(context, keep = null)
        listOf("live", "demo").forEach { context.getSystemService(AlarmManager::class.java).cancel(startIntent(context, it)) }
    }

    private fun removeOthers(
        context: Context,
        keep: Int?,
    ) {
        val nm = context.getSystemService(NotificationManager::class.java)
        removeCountdowns(nm, nm.activeNotifications.toList(), keep)
    }

    /**
     * Cancels the countdowns in [active] except [keep]. [active] can lag behind
     * what was just posted: NotificationManager queues a post, so a leave alert
     * that has just replaced a countdown can still be listed as that countdown.
     * Only the countdown's own (tag, id) is ever cancelled, so the alert and the
     * cancellation notice, which share the id but not the tag, are never touched.
     */
    internal fun removeCountdowns(
        nm: NotificationManager,
        active: List<StatusBarNotification>,
        keep: Int?,
    ) {
        active
            .filter { it.tag == TAG && it.id != keep }
            .forEach { nm.cancel(TAG, it.id) }
    }

    /** The horn alert or a cancellation notice is about to take this reminder's place. */
    fun removeFor(
        context: Context,
        r: ArmedReminder,
    ) {
        context.getSystemService(NotificationManager::class.java).cancel(TAG, r.notificationId)
    }

    private fun post(
        context: Context,
        profile: Profile,
        r: ArmedReminder,
        clock: ClockFormat,
        wallTime: (Instant) -> Instant,
    ) {
        val now = profile.now()
        val snapshot = profile.timetable.snapshot.value
        val departs = parseInstant(r.scheduledDeparture)
        val text = text(r, snapshot.boardFor(r, now), now, clock)
        Channels.ensure(context)
        val b =
            NotificationCompat
                .Builder(context, Channels.COUNTDOWN)
                .setSmallIcon(R.drawable.ic_stat_whenboat)
                .setColor(ContextCompat.getColor(context, R.color.notification_accent))
                .setContentTitle(text.title)
                .setContentText(text.route)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                // A system timer counts down; the app never redraws it per minute.
                .setShowWhen(true)
                .setWhen(wallTime(text.leaveBy).toEpochMilli())
                .setUsesChronometer(true)
                .setChronometerCountDown(true)
                // Ends by itself when the boat leaves, whatever else happens.
                .setTimeoutAfter(Duration.between(now, departs).toMillis().coerceAtLeast(1))
                .setRequestPromotedOngoing(true)
                // A leave time isn't private: the Lock Screen keeps the countdown even when it hides sensitive content.
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setContentIntent(openSailing(context, r))
        // Synthetic data is always marked (debug demo only).
        if (snapshot.synthetic) b.setSubText(context.getString(R.string.demo_marker))
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.BAKLAVA) b.setStyle(routeStyle(context))
        try {
            NotificationManagerCompat.from(context).notify(TAG, r.notificationId, b.build())
        } catch (_: SecurityException) {
            // Notifications withdrawn after the check; the alert itself reports that.
        }
    }

    /**
     * What the countdown says for [r] with the newest [board] for its pair: the
     * per-sailing line the `live` fixtures pin, never later than the alert
     * (:core liveCountdownText). GlanceSurfacesTest checks it against every
     * `live` case.
     */
    internal fun text(
        r: ArmedReminder,
        board: DepartureBoard?,
        now: Instant,
        clock: ClockFormat,
    ): LiveUpdateText = liveCountdownText(r.saved, board, now, clock, r.timeZone)

    /** The route line in the design's style: hollow FROM dot, filled TO dot, the boat at the start. */
    @RequiresApi(Build.VERSION_CODES.BAKLAVA)
    private fun routeStyle(context: Context): NotificationCompat.ProgressStyle =
        NotificationCompat
            .ProgressStyle()
            .setProgressSegments(
                listOf(
                    NotificationCompat.ProgressStyle
                        .Segment(
                            ROUTE_LENGTH,
                        ).setColor(ContextCompat.getColor(context, R.color.notification_accent)),
                ),
            ).setProgress(0)
            .setProgressStartIcon(IconCompat.createWithResource(context, R.drawable.widget_dot_from))
            .setProgressEndIcon(IconCompat.createWithResource(context, R.drawable.widget_dot_to))
            .setProgressTrackerIcon(IconCompat.createWithResource(context, R.drawable.widget_mark))

    private fun openSailing(
        context: Context,
        r: ArmedReminder,
    ): PendingIntent =
        PendingIntent.getActivity(
            context,
            r.notificationId,
            Intent(Intent.ACTION_VIEW, DeepLink.sailingLink(r.sailingId), context, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

    private fun startIntent(
        context: Context,
        profile: String,
    ): PendingIntent =
        PendingIntent.getBroadcast(
            context,
            2,
            Intent(context, ReminderReceiver::class.java)
                .setAction(ReminderReceiver.ACTION_LIVE_UPDATE)
                .setData("whenboat-live://$profile".toUri())
                .putExtra(ReminderReceiver.EXTRA_PROFILE, profile),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

    /** Non-waking and inexact: a countdown only matters once the rider looks at the phone. */
    private fun scheduleStart(
        context: Context,
        profile: Profile,
        at: Instant?,
    ) {
        val am = context.getSystemService(AlarmManager::class.java)
        val pi = startIntent(context, profile.kind.key)
        if (at == null || profile.clockFrozen) am.cancel(pi) else am.set(AlarmManager.RTC, at.toEpochMilli(), pi)
    }
}
