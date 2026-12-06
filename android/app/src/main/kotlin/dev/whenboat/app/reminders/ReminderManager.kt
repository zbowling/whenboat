// "Catch this boat": arms, reconciles and fires one-off leave reminders.
// Planning (key, alert instant, text) comes from :core planReminder; this class
// owns the side effects and the honesty rules:
//  - a confirmation is only shown after the OS accepted the alarm;
//  - the same key replaces, never duplicates;
//  - fresh earlier estimates move an alert earlier; delays never move it later;
//  - cancellations remove the alarm and explain, with alternatives to pick.
package dev.whenboat.app.reminders

import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.ReminderPlan
import dev.whenboat.core.engine.ReminderRequest
import dev.whenboat.core.engine.ReminderResult
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.catchable
import dev.whenboat.core.engine.evaluate
import dev.whenboat.core.engine.fullTime
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.planReminder
import dev.whenboat.core.model.DateStatus
import dev.whenboat.core.model.DepartureBoard
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.IOException
import java.time.Clock
import java.time.Instant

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

    data class Kept(
        override val key: String,
    ) : ReconcileAction

    data class MovedEarlier(
        override val key: String,
        val from: Instant,
        val to: Instant,
    ) : ReconcileAction

    data class Removed(
        override val key: String,
        val message: String,
        val alternatives: List<String>,
    ) : ReconcileAction

    data class FiredNow(
        override val key: String,
    ) : ReconcileAction

    data class Unverifiable(
        override val key: String,
    ) : ReconcileAction

    /** The boat left before the (inexact) alarm arrived: removed without a "Leave now". */
    data class Departed(
        override val key: String,
    ) : ReconcileAction
}

/** Board covering a reminder's service date, built from local data. Null when unknown. */
typealias BoardLookup = (ArmedReminder) -> DepartureBoard?

/** The request a stored reminder was armed with. */
val ArmedReminder.request: ReminderRequest get() = ReminderRequest(sailingId, Plan(accessMinutes, marginMinutes), sound)

/** Up to this many later catchable sailings are offered when a reminder is removed. */
private const val MAX_ALTERNATIVES = 2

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
        store.update { st -> st.copy(reminders = st.reminders.filterNot { it.key == key }) }
    }

    suspend fun dismissNotice(key: String) {
        store.update { st -> st.copy(notices = st.notices.filterNot { it.key == key }) }
    }

    suspend fun clearAll() =
        lock.withLock {
            store.current().reminders.forEach { scheduler.cancel(it.key) }
            store.update { ReminderState() }
        }

    /** Brings every stored reminder in line with freshly loaded data. */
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
        if (board == null || !covers(board, r.serviceDate)) return ReconcileAction.Unverifiable(r.key)
        val plan = planReminder(board, r.request, now, clockFormat)
        return when (plan.result) {
            ReminderResult.Cancelled, ReminderResult.UnknownSailing -> {
                val alternatives = if (plan.result == ReminderResult.Cancelled) plan.alternatives else laterOptions(board, r, now)
                drop(r, plan.text.message.orEmpty(), alternatives, now)
                ReconcileAction.Removed(r.key, plan.text.message.orEmpty(), alternatives)
            }

            ReminderResult.TooLate -> {
                if (now >= departure(r, board, now)) {
                    removeLocked(r.key)
                    ReconcileAction.Departed(r.key)
                } else {
                    deadlinePassed(r, now)
                }
            }

            ReminderResult.Armed -> {
                moveEarlierIfNeeded(r, plan.fireAt!!)
            }
        }
    }

    private fun laterOptions(
        board: DepartureBoard,
        r: ArmedReminder,
        now: Instant,
    ): List<String> =
        catchable(board, now, r.request.plan)
            .filter { it.scheduled > parseInstant(r.scheduledDeparture) }
            .take(MAX_ALTERNATIVES)
            .map { it.sailing.id }

    /** A fresh earlier estimate pulled the deadline into the past: say so now. */
    private suspend fun deadlinePassed(
        r: ArmedReminder,
        now: Instant,
    ): ReconcileAction {
        if (r.fireAt <= now.toEpochMilli()) return ReconcileAction.Kept(r.key) // already due; the alarm delivers it
        fire(r)
        return ReconcileAction.FiredNow(r.key)
    }

    /** Fresh earlier estimates move the alert earlier; delays never move it later. */
    private suspend fun moveEarlierIfNeeded(
        r: ArmedReminder,
        planned: Instant,
    ): ReconcileAction {
        val stored = Instant.ofEpochMilli(r.fireAt)
        val result = if (planned < stored) scheduler.schedule(r.key, planned) else ScheduleResult.Failed
        if (result == ScheduleResult.Failed) return ReconcileAction.Kept(r.key)
        store.update { st ->
            st.copy(
                reminders =
                    st.reminders.map {
                        if (it.key == r.key) it.copy(fireAt = planned.toEpochMilli(), exact = result == ScheduleResult.Exact) else it
                    },
            )
        }
        return ReconcileAction.MovedEarlier(r.key, stored, planned)
    }

    /** After boot, a clock change or a permission change: put every alarm back. */
    suspend fun rearmAll(): Int =
        lock.withLock {
            val now = clock.instant()
            store.current().reminders.count { r ->
                when {
                    r.fireAt > now.toEpochMilli() -> rearm(r)

                    // Missed while the phone was off, but the boat hasn't left: alert now.
                    now < parseInstant(r.scheduledDeparture) -> false.also { fire(r) }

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
     * The alarm went off. Re-checks local data before posting. An inexact alarm
     * can arrive late; once the boat has left (its earliest expected departure),
     * the reminder is removed without telling the rider to leave for it, as a
     * reminder missed while the phone was off is.
     */
    suspend fun onAlarm(
        key: String,
        boardFor: BoardLookup,
        clockFormat: ClockFormat,
    ) = lock.withLock {
        val r = store.current().reminders.firstOrNull { it.key == key } ?: return@withLock
        val now = clock.instant()
        val board = boardFor(r)?.takeIf { covers(it, r.serviceDate) }
        val plan = board?.let { planReminder(it, r.request, now, clockFormat) }
        when {
            plan != null && (plan.result == ReminderResult.Cancelled || plan.result == ReminderResult.UnknownSailing) -> {
                drop(r, plan.text.message.orEmpty(), plan.alternatives, now)
            }

            now >= departure(r, board, now) -> {
                removeLocked(r.key)
            }

            else -> {
                fire(r)
            }
        }
    }

    /** The sailing's earliest expected departure: a fresh earlier estimate, else the timetable time. */
    private fun departure(
        r: ArmedReminder,
        board: DepartureBoard?,
        now: Instant,
    ): Instant =
        board
            ?.sailings
            ?.firstOrNull { it.id == r.sailingId }
            ?.let { evaluate(it, now, r.request.plan).effectiveDeparture }
            ?: parseInstant(r.scheduledDeparture)

    private suspend fun fire(r: ArmedReminder) {
        poster.postLeave(r, r.title, r.body)
        scheduler.cancel(r.key)
        store.update { st -> st.copy(reminders = st.reminders.filterNot { it.key == r.key }) }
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

    private fun covers(
        board: DepartureBoard,
        date: String,
    ): Boolean =
        board.dates
            .firstOrNull { it.date == date }
            ?.status
            .let { it == DateStatus.Service || it == DateStatus.NoService }
}
