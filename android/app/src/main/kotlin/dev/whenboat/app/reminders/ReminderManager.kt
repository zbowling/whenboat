// "Catch this boat": arms, reconciles and fires one-off leave reminders.
// Planning (key, alert instant, text) comes from :core planReminder, and what
// new data does to an armed reminder from :core reconcile; this class owns the
// side effects and the honesty rules:
//  - a confirmation is only shown after the OS accepted the alarm;
//  - the same key replaces, never duplicates;
//  - fresh earlier estimates move an alert earlier; delays never move it later;
//  - cancellations remove the alarm and explain, with alternatives to pick;
//  - an alert sounds once; the reminder stays (without an alarm) until its boat
//    leaves, so a cancellation after the alert still reaches the rider;
//  - a delivered alarm goes through :core deliver: never `Leave now` for a boat
//    that has left, however late Android was, and stamped with when it arrived;
//  - a sailing a new timetable renamed (same date and departure) keeps its
//    reminder under the new key, silently (:core reconcile's re-key).
package dev.whenboat.app.reminders

import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.data.boardFrom
import dev.whenboat.app.settings.currentPair
import dev.whenboat.app.variant.variantNamedBoard
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.DeliverKind
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.ReconcileKind
import dev.whenboat.core.engine.ReconcileText
import dev.whenboat.core.engine.Rekey
import dev.whenboat.core.engine.ReminderPlan
import dev.whenboat.core.engine.ReminderRequest
import dev.whenboat.core.engine.ReminderResult
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.deliver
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
        /** Battery use is restricted: Android holds the alarm until the app is opened. */
        val restricted: Boolean = false,
    ) : ArmOutcome {
        /** The engine confirmation may be shown as-is only when nothing undermines it. */
        val confirmed: Boolean get() = exact && channel == ChannelState.Enabled && !restricted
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
 * The board an armed [r] is checked against: its pair, from its service date,
 * with the cached realtime. The live countdown has its own (`LiveUpdate.board`).
 * The pair is read as the timetable names it now ([currentPair]): a reminder
 * armed before a terminal was renamed still holds the retired id, and a board
 * asked for by that id is empty. :core reconcile then finds the boat on this
 * board by its day and departure and re-keys the reminder to it, and
 * [ReminderManager] moves its terminals with the key, as Apple and the web
 * do.
 */
fun TimetableSnapshot.boardFor(
    r: ArmedReminder,
    now: Instant,
): DepartureBoard? {
    val (from, to) = currentPair(r.fromId, r.toId)
    return boardFrom(from, to, r.serviceDate, now)
}

/** The request a stored reminder was armed with. */
val ArmedReminder.request: ReminderRequest get() = ReminderRequest(sailingId, Plan(accessMinutes, marginMinutes), sound)

class ReminderManager(
    private val store: ReminderStore,
    private val scheduler: AlarmScheduler,
    private val gate: NotificationGate,
    private val poster: ReminderPoster,
    private val clock: Clock,
    /** The engine's language, read at each use (`locale/AppLanguage.kt` currentEngineLanguage). */
    private val lang: () -> String = { ENGLISH },
) {
    private val lock = Mutex()

    /** Flow: docs/flows/reminder.md#arm-it-with-the-system */
    suspend fun arm(
        board: DepartureBoard,
        request: ReminderRequest,
        clockFormat: ClockFormat,
        /** The trip starts at a saved place ([ArmedReminder.fromPlace]). */
        fromPlace: Boolean = false,
    ): ArmOutcome =
        lock.withLock {
            // Its words name the terminals as the app does (Woodstock's dock labels); the board as built is what is kept.
            val plan = planReminder(variantNamedBoard(board), request, clock.instant(), clockFormat, lang())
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
                    armLocked(board, request, plan, clockFormat, fromPlace)
                }
            }
        }

    private suspend fun armLocked(
        board: DepartureBoard,
        request: ReminderRequest,
        plan: ReminderPlan,
        clockFormat: ClockFormat,
        fromPlace: Boolean,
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
                        storedReminder(board, request, plan, exact = result == ScheduleResult.Exact).copy(fromPlace = fromPlace),
                        confirmation = plan.text.confirmation.orEmpty(),
                        fireAtText = fullTime(fireAt, board.timeZone, clockFormat, lang()),
                        channel = channel,
                        restricted = gate.backgroundRestricted(),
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
        armed: ArmedReminder,
        confirmation: String,
        fireAtText: String,
        channel: ChannelState,
        restricted: Boolean,
    ): ArmOutcome.Armed {
        // Re-arming replaces: the reminder keeps the notification id its countdown and alert already use.
        val reminder =
            store
                .current()
                .reminders
                .firstOrNull { it.key == armed.key }
                ?.let { armed.copy(notificationId = it.notificationId) }
                ?: armed
        endingNotices { st ->
            st.copy(
                reminders = st.reminders.filterNot { it.key == reminder.key } + reminder,
                notices = st.notices.filterNot { it.key == reminder.key },
            )
        }
        return ArmOutcome.Armed(reminder, confirmation, fireAtText, reminder.exact, channel, restricted)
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
            leadMinutes = plan.leadMinutes,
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

    suspend fun dismissNotice(key: String) = endingNotices { st -> st.copy(notices = st.notices.filterNot { it.key == key }) }

    /** Deletes the notices that no longer [hold][holds]. */
    suspend fun endNotices(holds: (ReminderNotice) -> Boolean) {
        if (store.current().notices.all(holds)) return
        endingNotices { st -> st.copy(notices = st.notices.filter(holds)) }
    }

    /**
     * An update that may end removal notices: what each posted goes with it. An alert set again for the same boat
     * has the same notification id, so once it has sounded it stays.
     */
    private suspend fun endingNotices(change: (ReminderState) -> ReminderState) {
        val before = store.current().notices
        val after = store.update(change)
        val sounded = after.reminders.filter { it.sounded }.map { it.notificationId }
        val kept = after.notices.map { it.notificationId }
        before.mapNotNull { it.notificationId }.filterNot { it in sounded || it in kept }.forEach(poster::withdraw)
    }

    suspend fun clearAll() =
        lock.withLock {
            store.current().reminders.forEach { scheduler.cancel(it.key) }
            endingNotices { ReminderState() }
        }

    /**
     * Brings every stored reminder in line with freshly loaded data, with its
     * saved minutes and sound (:core reconcile, docs/domain/leave-time.md).
     * Flow: docs/flows/reminder.md#reconcile-with-new-data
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
        stored: ArmedReminder,
        board: DepartureBoard?,
        now: Instant,
        clockFormat: ClockFormat,
    ): ReconcileAction {
        val out = reconcileReminder(stored.saved, board?.let(::variantNamedBoard), now, clockFormat, lang())
        // The same sailing under a new trip id: carry on under the new key, then apply the rules.
        // Only a reminder still waiting (kept, or moved earlier) needs its alarm under the new key.
        val waits = out.action == ReconcileKind.Keep || out.action == ReconcileKind.MoveEarlier
        val r = out.rekey?.let { rekey(stored, it, board, alarm = waits) } ?: stored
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
                drop(r, message, out.alternatives, board, now)
                ReconcileAction.Removed(r.key, message, out.alternatives)
            }

            ReconcileKind.FireNow -> {
                fire(r, out.text.title ?: r.title, out.text.body ?: r.body, now)
                ReconcileAction.FiredNow(r.key)
            }

            ReconcileKind.MoveEarlier -> {
                moveEarlier(r, out.fireAt!!, out.text, now)
            }
        }
    }

    /**
     * Replaces the alarm with the earlier one, and the words saved with it. The
     * move (and its confirmation) exists only once the OS accepted it;
     * otherwise the old alarm and its words stay.
     */
    private suspend fun moveEarlier(
        r: ArmedReminder,
        to: Instant,
        text: ReconcileText,
        now: Instant,
    ): ReconcileAction {
        val confirmation = text.confirmation.orEmpty()
        val summary = text.summary.orEmpty()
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
                reminders =
                    st.reminders.map {
                        if (it.key == r.key) {
                            it.copy(fireAt = to.toEpochMilli(), exact = exact, title = text.title ?: it.title, body = text.body ?: it.body)
                        } else {
                            it
                        }
                    },
                notices = st.notices.filterNot { it.key == r.key } + notice,
            )
        }
        return ReconcileAction.MovedEarlier(r.key, Instant.ofEpochMilli(r.fireAt), to, confirmation, summary, exact)
    }

    /**
     * The newest board lists [r]'s sailing under a new trip id (a new
     * timetable version renamed it): the reminder carries the new trip id,
     * sailing id and key, silently, and keeps its notification id, so a
     * notice still replaces an alert posted under the old key. With [alarm]
     * (it stays armed), its alarm is replaced by an identical one under the
     * new key at the same instant; if Android refuses that, the reminder keeps
     * its old key and alarm, and the next reconcile tries again. Without it
     * (the same call fires, drops or removes it) the old alarm is only
     * cancelled: an alarm set just to be taken back would still spend the
     * app's allow-while-idle budget if it went off. An alert that has already
     * sounded and is still showing opens the renamed sailing from now on.
     */
    private suspend fun rekey(
        r: ArmedReminder,
        k: Rekey,
        board: DepartureBoard?,
        alarm: Boolean,
    ): ArmedReminder {
        // The board the sailing was found on names its pair: after a renamed terminal the
        // reminder's own pair follows it, so the bell, the notice and a tapped alert use the new ids.
        var moved =
            r.copy(
                key = k.key,
                tripId = k.tripId,
                sailingId = k.sailingId,
                fromId = board?.from?.id ?: r.fromId,
                toId = board?.to?.id ?: r.toId,
            )
        when {
            r.sounded -> {
                poster.retarget(moved)
            }

            // Only its sailing id or pair changed (a renamed destination): the alarm under its key stands.
            moved.key == r.key -> {
                Unit
            }

            alarm -> {
                val result = scheduler.schedule(moved.key, Instant.ofEpochMilli(r.fireAt))
                if (result == ScheduleResult.Failed) return r
                scheduler.cancel(r.key)
                moved = moved.copy(exact = result == ScheduleResult.Exact)
            }

            else -> {
                scheduler.cancel(r.key)
            }
        }
        store.update { st ->
            st.copy(
                reminders =
                    st.reminders.filterNot { it.key == moved.key && it.key != r.key }.map { if (it.key == r.key) moved else it },
                notices =
                    st.notices.filterNot { it.key == moved.key && it.key != r.key }.map {
                        if (it.key == r.key) {
                            it.copy(key = moved.key, sailingId = moved.sailingId, fromId = moved.fromId, toId = moved.toId)
                        } else {
                            it
                        }
                    },
            )
        }
        return moved
    }

    /**
     * After boot, a clock change, an app update or a permission change: put
     * every alarm back. An alert missed meanwhile is delivered now through
     * :core deliver, so a boat that has left (or an earlier estimate's) gets
     * nothing, and a cancelled one gets its notice instead of `Leave now`.
     */
    suspend fun rearmAll(
        boardFor: BoardLookup,
        clockFormat: ClockFormat,
    ): Int =
        lock.withLock {
            val now = clock.instant()
            store.current().reminders.count { r ->
                val departed = now >= parseInstant(r.scheduledDeparture)
                when {
                    // Already sounded: kept without an alarm until its boat leaves.
                    r.sounded -> false.also { if (departed) removeLocked(r.key) }

                    r.fireAt > now.toEpochMilli() -> rearm(r)

                    // Missed while the phone was off or the app was stopped.
                    else -> false.also { deliverLocked(r, boardFor(r), now, clockFormat) }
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
     * The alarm went off, maybe late (Doze, a standby bucket, restricted
     * battery use, an inexact window) or a little early (inexact). :core
     * deliver decides with the newest local data: once the boat has left (its
     * earliest expected departure; a delay never extends it), the reminder
     * ends without a word, never `Leave now`; a cancelled or vanished sailing
     * gets its notice; anything else posts the alert, stamped with now. An
     * alert sounds once: the idle backup of an alert already delivered posts
     * nothing.
     * Flow: docs/flows/reminder.md#check-again-when-its-due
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
        deliverLocked(r, boardFor(r), clock.instant(), clockFormat)
    }

    private suspend fun deliverLocked(
        stored: ArmedReminder,
        board: DepartureBoard?,
        now: Instant,
        clockFormat: ClockFormat,
    ) {
        val out = deliver(stored.saved, board?.let(::variantNamedBoard), now, clockFormat, lang())
        // Delivery always ends the wait (shown, dropped or removed): no alarm under the new key.
        val r = out.rekey?.let { rekey(stored, it, board, alarm = false) } ?: stored
        when (out.action) {
            DeliverKind.Drop -> removeLocked(r.key)
            DeliverKind.Remove -> drop(r, out.text.message.orEmpty(), out.alternatives, board, now)
            DeliverKind.Show -> fire(r, out.text.title ?: r.title, out.text.body ?: r.body, now)
        }
    }

    /**
     * Delivers the alert once, now, stamped with now (never the planned
     * instant, so a late alert doesn't look like an on-time one). The reminder
     * stays, marked sounded and without an alarm, so new data can still tell
     * the rider about a cancellation until the boat leaves. A "moved earlier"
     * notice has done its job.
     */
    private suspend fun fire(
        r: ArmedReminder,
        title: String,
        body: String,
        now: Instant,
    ) {
        poster.postLeave(r, title, body, now)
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
        board: DepartureBoard?,
        now: Instant,
    ) {
        scheduler.cancel(r.key)
        val notice =
            ReminderNotice(
                r.key,
                r.sailingId,
                r.fromId,
                r.toId,
                message,
                alternatives,
                now.toEpochMilli(),
                departure = r.scheduledDeparture,
                notificationId = r.notificationId,
            )
        store.update { st ->
            st.copy(
                reminders = st.reminders.filterNot { it.key == r.key },
                notices = st.notices.filterNot { it.key == r.key } + notice,
            )
        }
        poster.postNotice(r, message, board?.let { notice.lasts(now, it.timeZone) })
    }
}
