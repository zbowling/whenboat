// "Catch this boat": arms, reconciles and fires one-off leave reminders.
// Planning (key, alert instant, text) comes from :core planReminder, and what
// new data does to an armed reminder from :core reconcile; this class owns the
// side effects and the honesty rules:
//  - a confirmation is only shown after the OS accepted the alarm;
//  - the same key replaces, never duplicates;
//  - fresh earlier estimates move an alert earlier; delays never move it later;
//  - cancellations remove the alarm and explain, with alternatives to pick;
//  - an alert sounds once; the reminder stays (without an alarm) until its boat
//    leaves, so a cancellation after the alert still reaches the rider.
package dev.whenboat.app.reminders

import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.DateWindow
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.ReconcileKind
import dev.whenboat.core.engine.ReminderPlan
import dev.whenboat.core.engine.ReminderRequest
import dev.whenboat.core.engine.ReminderResult
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.fullTime
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.planReminder
import dev.whenboat.core.model.DepartureBoard
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.IOException
import java.time.Clock
import java.time.Instant
import dev.whenboat.core.engine.reconcile as reconcileReminder

sealed interface ArmOutcome {
    /** The OS accepted the alarm. */
    data class Armed(
        val reminder: ArmedReminder,
        /** The engine's `Boat horn set for 5:00 PM` / `Quiet alert set for 5:00 PM`. */
        val confirmation: String,
        val fireAtText: String,
        val exact: Boolean,
        val channel: ChannelState,
    ) : ArmOutcome {
        /** The engine confirmation may be shown as-is only when nothing undermines it. */
        val confirmed: Boolean get() = exact && channel == ChannelState.Enabled
    }

    data object NotificationsOff : ArmOutcome

    data class ChannelOff(
        val sound: ReminderSound,
    ) : ArmOutcome

    data class TooLate(
        val message: String,
        val alternatives: List<String>,
    ) : ArmOutcome

    data class Cancelled(
        val message: String,
        val alternatives: List<String>,
    ) : ArmOutcome

    data class Unknown(
        val message: String,
    ) : ArmOutcome

    data object ScheduleFailed : ArmOutcome

    /** The phone's storage is full: the reminder couldn't be saved, so its alarm was taken back. */
    data object StorageFull : ArmOutcome
}

sealed interface ReconcileAction {
    val key: String

    /** Nothing changed: no alert, no re-arm, no confirmation (also while the data doesn't verify the date). */
    data class Kept(
        override val key: String,
    ) : ReconcileAction

    /** The OS accepted the earlier alert. [confirmation] and [summary] are the engine's. */
    data class MovedEarlier(
        override val key: String,
        val from: Instant,
        val to: Instant,
        /** `Boat horn set for 4:57 PM` / `Quiet alert set for 4:57 PM`. */
        val confirmation: String,
        val summary: String,
        /** False when Android only accepted an inexact alarm (the confirmation then can't be shown as-is). */
        val exact: Boolean,
    ) : ReconcileAction

    data class Removed(
        override val key: String,
        val message: String,
        val alternatives: List<String>,
    ) : ReconcileAction

    /** A fresh earlier estimate pulled the deadline into the past: the alert was delivered once, now. */
    data class FiredNow(
        override val key: String,
    ) : ReconcileAction

    /** The boat left: removed without a "Leave now". */
    data class Departed(
        override val key: String,
    ) : ReconcileAction
}

/** Board covering a reminder's service date, built from local data. Null when unknown. */
typealias BoardLookup = (ArmedReminder) -> DepartureBoard?

/**
 * The board reconcile and the live countdown read for [r]: its pair, from its
 * service date for two days (trips past midnight), with the cached realtime.
 */
fun TimetableSnapshot.boardFor(
    r: ArmedReminder,
    now: Instant,
): DepartureBoard? = board(r.fromId, r.toId, DateWindow(r.serviceDate, 2), now)

/** The request a stored reminder was armed with. */
val ArmedReminder.request: ReminderRequest get() = ReminderRequest(sailingId, Plan(accessMinutes, marginMinutes), sound)

class ReminderManager(
    private val store: ReminderStore,
    private val scheduler: AlarmScheduler,
    private val gate: NotificationGate,
    private val poster: ReminderPoster,
    private val clock: Clock,
) {
    private val lock = Mutex()

    suspend fun arm(
        board: DepartureBoard,
        request: ReminderRequest,
        clockFormat: ClockFormat,
    ): ArmOutcome =
        lock.withLock {
            val plan = planReminder(board, request, clock.instant(), clockFormat)
            when (plan.result) {
                ReminderResult.UnknownSailing -> {
                    ArmOutcome.Unknown(plan.text.message.orEmpty())
                }

                ReminderResult.Cancelled -> {
                    removeLocked(plan.key)
                    ArmOutcome.Cancelled(plan.text.message.orEmpty(), plan.alternatives)
                }

                ReminderResult.TooLate -> {
                    ArmOutcome.TooLate(plan.text.message.orEmpty(), plan.alternatives)
                }

                ReminderResult.Armed -> {
                    armLocked(board, request, plan, clockFormat)
                }
            }
        }

    private suspend fun armLocked(
        board: DepartureBoard,
        request: ReminderRequest,
        plan: ReminderPlan,
        clockFormat: ClockFormat,
    ): ArmOutcome {
        val allowed = gate.notificationsAllowed()
        val channel = gate.channelState(request.sound)
        val fireAt = plan.fireAt!!
        val result = if (allowed && channel != ChannelState.Blocked) scheduler.schedule(plan.key, fireAt) else ScheduleResult.Failed
        return when {
            !allowed -> {
                ArmOutcome.NotificationsOff
            }

            channel == ChannelState.Blocked -> {
                ArmOutcome.ChannelOff(request.sound)
            }

            result == ScheduleResult.Failed -> {
                ArmOutcome.ScheduleFailed
            }

            else -> {
                try {
                    record(
                        storedReminder(board, request, plan, exact = result == ScheduleResult.Exact),
                        confirmation = plan.text.confirmation.orEmpty(),
                        fireAtText = fullTime(fireAt, board.timeZone, clockFormat),
                        channel = channel,
                    )
                } catch (_: IOException) {
                    // An alarm with no saved reminder would fire into nothing: take it back, and keep
                    // the reminder that was saved before (if any) on its own alarm.
                    val saved = store.current().reminders.firstOrNull { it.key == plan.key }
                    if (saved != null) scheduler.schedule(saved.key, Instant.ofEpochMilli(saved.fireAt)) else scheduler.cancel(plan.key)
                    ArmOutcome.StorageFull
                }
            }
        }
    }

    private suspend fun record(
        reminder: ArmedReminder,
        confirmation: String,
        fireAtText: String,
        channel: ChannelState,
    ): ArmOutcome.Armed {
        store.update { st ->
            st.copy(
                reminders = st.reminders.filterNot { it.key == reminder.key } + reminder,
                notices = st.notices.filterNot { it.key == reminder.key },
            )
        }
        return ArmOutcome.Armed(reminder, confirmation, fireAtText, reminder.exact, channel)
    }

    private fun storedReminder(
        board: DepartureBoard,
        request: ReminderRequest,
        plan: ReminderPlan,
        exact: Boolean,
    ): ArmedReminder {
        val s = board.sailings.first { it.id == request.sailingId }
        return ArmedReminder(
            key = plan.key,
            region = board.region,
            serviceDate = s.serviceDate,
            tripId = s.tripId,
            sailingId = s.id,
            fromId = board.from.id,
            toId = board.to.id,
            timeZone = board.timeZone,
            scheduledDeparture = s.scheduledDeparture,
            fireAt = plan.fireAt!!.toEpochMilli(),
            accessMinutes = request.plan.accessMinutes,
            marginMinutes = request.plan.marginMinutes,
            sound = request.sound,
            exact = exact,
            title = plan.text.title.orEmpty(),
            body = plan.text.body.orEmpty(),
            createdAt = clock.instant().toEpochMilli(),
        )
    }

    suspend fun remove(key: String) = lock.withLock { removeLocked(key) }

    private suspend fun removeLocked(key: String) {
        scheduler.cancel(key)
        store.update { st ->
            st.copy(
                reminders = st.reminders.filterNot { it.key == key },
                notices = st.notices.filterNot { it.key == key && it.kind == NoticeKind.Moved },
            )
        }
    }

    suspend fun dismissNotice(key: String) {
        store.update { st -> st.copy(notices = st.notices.filterNot { it.key == key }) }
    }

    suspend fun clearAll() =
        lock.withLock {
            store.current().reminders.forEach { scheduler.cancel(it.key) }
            store.update { ReminderState() }
        }

    /**
     * Brings every stored reminder in line with freshly loaded data, with its
     * saved minutes and sound (:core reconcile, docs/domain/leave-time.md).
     */
    suspend fun reconcile(
        boardFor: BoardLookup,
        clockFormat: ClockFormat,
    ): List<ReconcileAction> =
        lock.withLock {
            val now = clock.instant()
            store.current().reminders.map { r -> reconcileOne(r, boardFor(r), now, clockFormat) }
        }

    private suspend fun reconcileOne(
        r: ArmedReminder,
        board: DepartureBoard?,
        now: Instant,
        clockFormat: ClockFormat,
    ): ReconcileAction {
        val out = reconcileReminder(r.saved, board, now, clockFormat)
        return when (out.action) {
            ReconcileKind.Keep -> {
                ReconcileAction.Kept(r.key)
            }

            ReconcileKind.Departed -> {
                removeLocked(r.key)
                ReconcileAction.Departed(r.key)
            }

            ReconcileKind.Remove -> {
                val message = out.text.message.orEmpty()
                drop(r, message, out.alternatives, now)
                ReconcileAction.Removed(r.key, message, out.alternatives)
            }

            ReconcileKind.FireNow -> {
                fire(r, out.text.title ?: r.title, out.text.body ?: r.body, now)
                ReconcileAction.FiredNow(r.key)
            }

            ReconcileKind.MoveEarlier -> {
                moveEarlier(r, out.fireAt!!, out.text.confirmation.orEmpty(), out.text.summary.orEmpty(), now)
            }
        }
    }

    /**
     * Replaces the alarm with the earlier one. The move (and its confirmation)
     * exists only once the OS accepted it; otherwise the old alarm stays.
     */
    private suspend fun moveEarlier(
        r: ArmedReminder,
        to: Instant,
        confirmation: String,
        summary: String,
        now: Instant,
    ): ReconcileAction {
        val result = scheduler.schedule(r.key, to)
        if (result == ScheduleResult.Failed) return ReconcileAction.Kept(r.key)
        val exact = result == ScheduleResult.Exact
        val notice =
            ReminderNotice(
                r.key,
                r.sailingId,
                r.fromId,
                r.toId,
                confirmation,
                emptyList(),
                now.toEpochMilli(),
                kind = NoticeKind.Moved,
                detail = summary,
            )
        store.update { st ->
            st.copy(
                reminders = st.reminders.map { if (it.key == r.key) it.copy(fireAt = to.toEpochMilli(), exact = exact) else it },
                notices = st.notices.filterNot { it.key == r.key } + notice,
            )
        }
        return ReconcileAction.MovedEarlier(r.key, Instant.ofEpochMilli(r.fireAt), to, confirmation, summary, exact)
    }

    /** After boot, a clock change or a permission change: put every alarm back. */
    suspend fun rearmAll(): Int =
        lock.withLock {
            val now = clock.instant()
            store.current().reminders.count { r ->
                val departed = now >= parseInstant(r.scheduledDeparture)
                when {
                    // Already sounded: kept without an alarm until its boat leaves.
                    r.sounded -> false.also { if (departed) removeLocked(r.key) }

                    r.fireAt > now.toEpochMilli() -> rearm(r)

                    // Missed while the phone was off, but the boat hasn't left: alert now.
                    !departed -> false.also { fire(r, r.title, r.body, now) }

                    else -> false.also { removeLocked(r.key) }
                }
            }
        }

    private suspend fun rearm(r: ArmedReminder): Boolean {
        val result = scheduler.schedule(r.key, Instant.ofEpochMilli(r.fireAt))
        val exact = result == ScheduleResult.Exact
        if (exact != r.exact) {
            store.update { st -> st.copy(reminders = st.reminders.map { if (it.key == r.key) it.copy(exact = exact) else it }) }
        }
        return result != ScheduleResult.Failed
    }

    /**
     * The alarm went off. Re-checks local data before posting (:core
     * reconcile). An inexact alarm can arrive up to 10 minutes early or, while
     * the phone is idle, late; once the boat has left (its earliest expected
     * departure), the reminder is removed without telling the rider to leave
     * for it, as a reminder missed while the phone was off is. An alert sounds
     * once: the idle backup of an alert already delivered posts nothing.
     */
    suspend fun onAlarm(
        key: String,
        boardFor: BoardLookup,
        clockFormat: ClockFormat,
    ) = lock.withLock {
        val r =
            store
                .current()
                .reminders
                .firstOrNull { it.key == key }
                ?.takeUnless { it.sounded } ?: return@withLock
        val now = clock.instant()
        val out = reconcileReminder(r.saved, boardFor(r), now, clockFormat)
        when (out.action) {
            ReconcileKind.Departed -> removeLocked(r.key)

            ReconcileKind.Remove -> drop(r, out.text.message.orEmpty(), out.alternatives, now)

            // Due (or an inexact alarm a little early): deliver it.
            ReconcileKind.Keep, ReconcileKind.FireNow, ReconcileKind.MoveEarlier -> fire(r, r.title, r.body, now)
        }
    }

    /**
     * Delivers the alert once, now. The reminder stays, marked sounded and
     * without an alarm, so new data can still tell the rider about a
     * cancellation until the boat leaves. A "moved earlier" notice has done its job.
     */
    private suspend fun fire(
        r: ArmedReminder,
        title: String,
        body: String,
        now: Instant,
    ) {
        poster.postLeave(r, title, body)
        scheduler.cancel(r.key)
        store.update { st ->
            st.copy(
                reminders =
                    st.reminders.map {
                        if (it.key == r.key) it.copy(sounded = true, fireAt = minOf(it.fireAt, now.toEpochMilli())) else it
                    },
                notices = st.notices.filterNot { it.key == r.key && it.kind == NoticeKind.Moved },
            )
        }
    }

    private suspend fun drop(
        r: ArmedReminder,
        message: String,
        alternatives: List<String>,
        now: Instant,
    ) {
        scheduler.cancel(r.key)
        val notice = ReminderNotice(r.key, r.sailingId, r.fromId, r.toId, message, alternatives, now.toEpochMilli())
        store.update { st ->
            st.copy(
                reminders = st.reminders.filterNot { it.key == r.key },
                notices = st.notices.filterNot { it.key == r.key } + notice,
            )
        }
        poster.postNotice(r, message)
    }
}
