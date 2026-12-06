// Optional routine heads-up (off by default): one quiet notification per
// commute window, ten minutes before the leave time of the first boat you can
// catch once the window opens. Only on commute days, only inside the window,
// on the low-importance "Heads-up" channel. Inexact by design. It never
// duplicates a one-off "Catch this boat" reminder for the same sailing: it is
// skipped when one is armed, and removed when one is armed after it posted.
// A tap opens that sailing, like a leave alert, without changing the route.
// A posted notification can't tick, so it says the absolute leave-by (the
// engine's glance text, `Leave 5:00` / `5:20 ferry to Alameda Seaplane`) and
// goes away when the boat leaves.
package dev.whenboat.app.reminders

import android.app.AlarmManager
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.net.toUri
import dev.whenboat.app.MainActivity
import dev.whenboat.app.Profile
import dev.whenboat.app.R
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.graph
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.ui.DeepLink
import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Commute
import dev.whenboat.core.engine.DateWindow
import dev.whenboat.core.engine.Direction
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.addDays
import dev.whenboat.core.engine.catchable
import dev.whenboat.core.engine.chooseDirection
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.evaluate
import dev.whenboat.core.engine.glanceText
import dev.whenboat.core.engine.inWindow
import dev.whenboat.core.engine.isoWeekday
import dev.whenboat.core.engine.localDate
import dev.whenboat.core.engine.zonedInstant
import java.time.Duration
import java.time.Instant
import java.time.LocalTime

object HeadsUp {
    private const val LEAD_MINUTES = 10L
    private val LEAD: Duration = Duration.ofMinutes(LEAD_MINUTES)
    private const val LOOKAHEAD_DAYS = 2L
    private const val NOTIFICATION_ID = 7001

    /** Next heads-up instant for [commute], or null. Pure. */
    fun nextFire(
        commute: Commute,
        snapshot: TimetableSnapshot,
        now: Instant,
    ): Instant? {
        val today = localDate(now, commute.timeZone)
        return (0L..LOOKAHEAD_DAYS)
            .map { addDays(today, it) }
            .filter { isoWeekday(it) in commute.days }
            .flatMap { day -> Direction.entries.mapNotNull { dir -> fireFor(commute, snapshot, day, dir, now) } }
            .filter { it > now }
            .minOrNull()
    }

    /** Ten minutes before the first boat catchable once [dir]'s window opens on [day]. */
    private fun fireFor(
        commute: Commute,
        snapshot: TimetableSnapshot,
        day: String,
        dir: Direction,
        now: Instant,
    ): Instant? {
        val w = commute.window(dir)
        val start = LocalTime.parse(w.start).let { zonedInstant(day, it.hour, it.minute, commute.timeZone) }
        val end = LocalTime.parse(w.end).let { zonedInstant(day, it.hour, it.minute, commute.timeZone) }
        val (from, to) = if (dir == Direction.Morning) commute.home to commute.work else commute.work to commute.home
        val first =
            snapshot
                .board(from, to, DateWindow(day, 1), now)
                ?.let { board -> catchable(board, start, Plan(w.accessMinutes, w.marginMinutes)).firstOrNull { it.leaveBy < end } }
        return first?.let { maxOf(start, it.leaveBy.minus(LEAD)) }
    }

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

    fun reschedule(
        context: Context,
        profile: Profile,
        settings: AppSettings,
    ) {
        val am = context.getSystemService(AlarmManager::class.java)
        val pi = pending(context, profile.kind.key)
        val commute = settings.defaultCommute
        val snapshot = profile.timetable.snapshot.value
        if (!settings.headsUp || commute == null || profile.clockFrozen) {
            am.cancel(pi)
            return
        }
        val at = nextFire(commute.toCommute(snapshot.timeZone), snapshot, profile.now())
        if (at == null) am.cancel(pi) else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at.toEpochMilli(), pi)
    }

    /** What a heads-up firing at [now] says, for which sailing; null when it must stay silent. Pure. */
    data class Message(
        val sailingId: String,
        val title: String,
        val body: String,
        /** The boat's departure: the notification is withdrawn then. */
        val departs: Instant,
    )

    fun message(
        commute: Commute,
        snapshot: TimetableSnapshot,
        now: Instant,
        armedSailingIds: Set<String>,
        clock: ClockFormat,
    ): Message? {
        val choice = chooseDirection(commute, now, null)
        val w = commute.window(choice.direction)
        // Only on commute days, only inside the window.
        val board = snapshot.mainBoard(choice.from, choice.to, now)?.takeIf { inWindow(commute, choice.direction, now) }
        // The zone note isn't part of a heads-up, so the terminal's zone stands in for the device's.
        val a =
            board
                ?.let { computeAnswer(it, now, Plan(w.accessMinutes, w.marginMinutes, w.placeLabel), commute.timeZone, clock) }
                ?.takeIf { it.state == AnswerState.Leave || it.state == AnswerState.LeaveNow }
                // A one-off reminder for this sailing already covers it.
                ?.takeIf { it.primary?.sailingId !in armedSailingIds }
        val p = a?.primary ?: return null
        val g = glanceText(a, clock)
        return Message(
            p.sailingId,
            g.title,
            // The engine's `5:20 ferry`, joined with the destination as the widget shows it.
            board?.let { b -> g.ferry?.let { "$it to ${b.to.shortName}" } } ?: a.text.detail,
            evaluate(p.sailing, now, Plan(w.accessMinutes, w.marginMinutes)).retainUntil,
        )
    }

    suspend fun onFire(
        context: Context,
        profile: Profile,
    ) {
        val g = context.graph
        val s = profile.settings.current()
        val commuteSettings = s.defaultCommute
        val snapshot = profile.timetable.snapshot.value
        if (s.headsUp && commuteSettings != null) {
            val armed =
                profile.reminderStore
                    .current()
                    .reminders
                    .map { it.sailingId }
                    .toSet()
            val now = profile.now()
            message(commuteSettings.toCommute(snapshot.timeZone), snapshot, now, armed, g.clockFormat(s))
                ?.let { post(context, it, now) }
        }
        reschedule(context, profile, s)
    }

    /** Removes a posted heads-up for [sailingId]: a one-off reminder for that sailing replaces it. */
    fun dismissFor(
        context: Context,
        sailingId: String,
    ) {
        NotificationManagerCompat.from(context).cancel(sailingId, NOTIFICATION_ID)
    }

    private fun post(
        context: Context,
        m: Message,
        now: Instant,
    ) {
        if (!AndroidNotificationGate(context).notificationsAllowed()) return
        Channels.ensure(context)
        val open =
            PendingIntent.getActivity(
                context,
                2,
                Intent(Intent.ACTION_VIEW, DeepLink.sailingLink(m.sailingId), context, MainActivity::class.java),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
        val n =
            NotificationCompat
                .Builder(context, Channels.HEADS_UP)
                .setSmallIcon(R.drawable.ic_stat_whenboat)
                .setColor(ContextCompat.getColor(context, R.color.notification_accent))
                .setContentTitle(m.title)
                .setContentText(m.body)
                .setAutoCancel(true)
                .setTimeoutAfter(Duration.between(now, m.departs).toMillis().coerceAtLeast(1))
                .setContentIntent(open)
                .build()
        val nm = NotificationManagerCompat.from(context)
        try {
            // One heads-up at a time: a newer one replaces any still showing. Tagged by
            // sailing so arming a one-off reminder for it can remove it.
            context
                .getSystemService(NotificationManager::class.java)
                .activeNotifications
                .filter { it.id == NOTIFICATION_ID }
                .forEach { nm.cancel(it.tag, it.id) }
            nm.notify(m.sailingId, NOTIFICATION_ID, n)
        } catch (_: SecurityException) {
            // Notifications withdrawn; heads-ups are optional.
        }
    }
}
