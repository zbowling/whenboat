// Optional routine heads-up (off by default): one quiet notification per
// commute window, ten minutes before the leave time of the first boat you can
// catch once the window opens. Only on commute days, only inside the window,
// on the low-importance "Heads-up" channel. Inexact by design.
package dev.whenboat.app.reminders

import android.app.AlarmManager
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
import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.Commute
import dev.whenboat.core.engine.DateWindow
import dev.whenboat.core.engine.Direction
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.addDays
import dev.whenboat.core.engine.catchable
import dev.whenboat.core.engine.chooseDirection
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.inWindow
import dev.whenboat.core.engine.isoWeekday
import dev.whenboat.core.engine.localDate
import dev.whenboat.core.engine.zonedInstant
import java.time.Duration
import java.time.Instant
import java.time.LocalTime
import java.time.ZoneId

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

    suspend fun onFire(
        context: Context,
        profile: Profile,
    ) {
        val g = context.graph
        val s = profile.settings.current()
        val commuteSettings = s.defaultCommute
        val snapshot = profile.timetable.snapshot.value
        if (s.headsUp && commuteSettings != null) {
            val commute = commuteSettings.toCommute(snapshot.timeZone)
            val now = profile.now()
            val choice = chooseDirection(commute, now, null)
            val w = commute.window(choice.direction)
            val board = snapshot.mainBoard(choice.from, choice.to, now)
            if (board != null && inWindow(commute, choice.direction, now)) {
                val a =
                    computeAnswer(
                        board,
                        now,
                        Plan(w.accessMinutes, w.marginMinutes, w.placeLabel),
                        ZoneId.systemDefault().id,
                        g.clockFormat(s),
                    )
                if (a.state == AnswerState.Leave ||
                    a.state == AnswerState.LeaveNow
                ) {
                    post(context, a.text.headline, a.text.detail, choice.from, choice.to)
                }
            }
        }
        reschedule(context, profile, s)
    }

    private fun post(
        context: Context,
        title: String,
        body: String,
        from: String,
        to: String,
    ) {
        if (!AndroidNotificationGate(context).notificationsAllowed()) return
        Channels.ensure(context)
        val open =
            PendingIntent.getActivity(
                context,
                2,
                Intent(Intent.ACTION_VIEW, "whenboat://board?from=$from&to=$to".toUri(), context, MainActivity::class.java),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
        val n =
            NotificationCompat
                .Builder(context, Channels.HEADS_UP)
                .setSmallIcon(R.drawable.ic_stat_whenboat)
                .setColor(ContextCompat.getColor(context, R.color.accent))
                .setContentTitle(title)
                .setContentText(body)
                .setAutoCancel(true)
                .setContentIntent(open)
                .build()
        try {
            NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, n)
        } catch (_: SecurityException) {
            // Notifications withdrawn; heads-ups are optional.
        }
    }
}
