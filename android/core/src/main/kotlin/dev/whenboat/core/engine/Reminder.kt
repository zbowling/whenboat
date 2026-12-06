// "Catch this boat" planning and reconciling. Pure; pinned by
// service/fixtures/reminders/cases.json (`cases`, `reconcile`).
package dev.whenboat.core.engine

import dev.whenboat.core.model.DateStatus
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.SailingStatus
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.time.Instant

@Serializable
enum class ReminderSound {
    @SerialName("horn")
    Horn,

    @SerialName("quiet")
    Quiet,
}

enum class ReminderResult { Armed, TooLate, Cancelled, UnknownSailing }

data class ReminderText(
    val title: String? = null,
    val body: String? = null,
    val confirmation: String? = null,
    val summary: String? = null,
    val message: String? = null,
)

data class ReminderPlan(
    val result: ReminderResult,
    val key: String,
    val fireAt: Instant?,
    val alternatives: List<String>,
    val text: ReminderText,
)

/** What the rider asked for: this sailing, with these minutes, with this sound. */
data class ReminderRequest(
    val sailingId: String,
    val plan: Plan,
    val sound: ReminderSound,
)

/** Up to this many later catchable sailings are offered when a reminder can't be armed. */
private const val MAX_ALTERNATIVES = 2

fun reminderKey(
    region: String,
    serviceDate: String,
    tripId: String,
    originId: String,
) = "$region|$serviceDate|$tripId|$originId"

fun planReminder(
    board: DepartureBoard,
    request: ReminderRequest,
    now: Instant,
    clock: ClockFormat,
): ReminderPlan {
    val tz = board.timeZone
    val s =
        board.sailings.firstOrNull { it.id == request.sailingId }
            ?: return ReminderPlan(
                ReminderResult.UnknownSailing,
                key = "",
                fireAt = null,
                alternatives = emptyList(),
                text = ReminderText(message = GONE_MESSAGE),
            )
    val key = reminderKey(board.region, s.serviceDate, s.tripId, board.from.id)
    val e = evaluate(s, now, request.plan)
    val alternatives =
        catchable(board, now, request.plan)
            .filter { it.sailing.id != s.id && it.scheduled > e.scheduled }
            .take(MAX_ALTERNATIVES)
            .map { it.sailing.id }
    val dep = fullTime(e.scheduled, tz, clock)
    return when {
        s.status != SailingStatus.Scheduled -> {
            ReminderPlan(ReminderResult.Cancelled, key, fireAt = null, alternatives, ReminderText(message = cancelledMessage(dep)))
        }

        e.leaveBy <= now -> {
            ReminderPlan(ReminderResult.TooLate, key, e.leaveBy, alternatives, ReminderText(message = "Time to leave now"))
        }

        else -> {
            ReminderPlan(
                result = ReminderResult.Armed,
                key = key,
                fireAt = e.leaveBy,
                alternatives = emptyList(),
                text = armedText(board, e, request.plan, request.sound, clock),
            )
        }
    }
}

private fun cancelledMessage(departure: String) = "The $departure ferry was cancelled, so its reminder was removed."

private const val GONE_MESSAGE = "That sailing is no longer in the timetable"

/** Title, body, confirmation and summary of an alert for [e] at [fireAt]. */
private fun armedText(
    board: DepartureBoard,
    e: Evaluated,
    plan: Plan,
    sound: ReminderSound,
    clock: ClockFormat,
    fireAt: Instant = e.leaveBy,
): ReminderText {
    val tz = board.timeZone
    val dep = fullTime(e.scheduled, tz, clock)
    val fire = fullTime(fireAt, tz, clock)
    val from = board.from.shortName
    val to = board.to.shortName
    return ReminderText(
        title = LEAVE_TITLE,
        body = leaveBody(dep, from, to),
        confirmation = if (sound == ReminderSound.Horn) "Boat horn set for $fire" else "Quiet alert set for $fire",
        summary = "$from → $to · $dep ferry · ${plan.accessMinutes} min travel + ${plan.marginMinutes} min margin · alert at $fire",
    )
}

private const val LEAVE_TITLE = "Time to leave for the ferry"

private fun leaveBody(
    departure: String,
    from: String,
    to: String,
) = "Leave now for the $departure ferry from $from to $to."

// ---- Reconcile: new data for an armed reminder --------------------------------

/** A reminder as it was armed: its dated sailing, its alert instant and the rider's saved minutes and sound. */
data class SavedReminder(
    val key: String,
    val sailingId: String,
    val serviceDate: String,
    val tripId: String,
    val fromId: String,
    val toId: String,
    /** The timetable departure saved when it was armed. */
    val scheduledDeparture: Instant,
    /** The alert instant saved so far (it only ever moves earlier). */
    val fireAt: Instant,
    val accessMinutes: Int,
    val marginMinutes: Int,
    val sound: ReminderSound,
) {
    val plan: Plan get() = Plan(accessMinutes, marginMinutes)
}

enum class ReconcileKind {
    /** Nothing changes: no alert, no re-arm, no confirmation. */
    Keep,

    /** Replace the OS request with the earlier [Reconciled.fireAt]; show the confirmation once the OS accepted it. */
    MoveEarlier,

    /** Deliver the alert once, now ([Reconciled.fireAt] is now). */
    FireNow,

    /** End it and tell the rider ([ReconcileText.message]), offering the alternatives. */
    Remove,

    /** The boat has left: end it silently, never `Leave now`. */
    Departed,
}

data class ReconcileText(
    val title: String? = null,
    val body: String? = null,
    val confirmation: String? = null,
    val summary: String? = null,
    val message: String? = null,
    /** `Use the 6:05 PM ferry`, one per alternative, in order. */
    val alternatives: List<String> = emptyList(),
)

data class Reconciled(
    val action: ReconcileKind,
    /** The alert instant after reconciling; null once removed or ended. */
    val fireAt: Instant?,
    /** Sailing ids the rider may pick instead (only on [ReconcileKind.Remove]). */
    val alternatives: List<String>,
    val text: ReconcileText,
)

/**
 * Brings one armed reminder in line with a board built from new data for its
 * pair (docs/domain/leave-time.md, "Reconcile"), with the reminder's saved
 * minutes and sound. Pure. The first matching rule wins: departed, keep while
 * the board doesn't verify the date, remove when the sailing is gone or
 * cancelled (or skips the stop), fire now when the new deadline has passed
 * but the alert is still ahead, move earlier, otherwise keep. Never later,
 * never twice. Pinned by service/fixtures/reminders/cases.json `reconcile`.
 */
fun reconcile(
    reminder: SavedReminder,
    board: DepartureBoard?,
    now: Instant,
    clock: ClockFormat,
): Reconciled {
    val e = board?.sailings?.firstOrNull { it.id == reminder.sailingId }?.let { evaluate(it, now, reminder.plan) }
    val status = board?.dates?.firstOrNull { it.date == reminder.serviceDate }?.status
    return when {
        // 1. The boat has left (a fresh earlier estimate counts; the saved time when it isn't listed).
        now >= (e?.effectiveDeparture ?: reminder.scheduledDeparture) -> {
            Reconciled(ReconcileKind.Departed, fireAt = null, emptyList(), ReconcileText())
        }

        // 2. Missing data is never a cancellation.
        board == null || (status != DateStatus.Service && status != DateStatus.NoService) -> {
            keep(reminder)
        }

        // 3–4. Gone from a timetable that verifies its date, cancelled, or skips the stop.
        e == null || e.sailing.status != SailingStatus.Scheduled -> {
            removal(reminder, board, e, now, clock)
        }

        else -> {
            deadline(reminder, board, e, now, clock)
        }
    }
}

private fun keep(reminder: SavedReminder) = Reconciled(ReconcileKind.Keep, reminder.fireAt, emptyList(), ReconcileText())

/** Removed: the reason, and up to two catchable sailings departing after it, named by [alternativeLabel]. */
private fun removal(
    reminder: SavedReminder,
    board: DepartureBoard,
    e: Evaluated?,
    now: Instant,
    clock: ClockFormat,
): Reconciled {
    val message = if (e == null) GONE_MESSAGE else cancelledMessage(fullTime(e.scheduled, board.timeZone, clock))
    val options =
        catchable(board, now, reminder.plan)
            .filter { it.sailing.id != reminder.sailingId && it.scheduled > reminder.scheduledDeparture }
            .take(MAX_ALTERNATIVES)
    return Reconciled(
        ReconcileKind.Remove,
        fireAt = null,
        options.map { it.sailing.id },
        ReconcileText(message = message, alternatives = options.map { alternativeLabel(it.scheduled, now, board.timeZone, clock) }),
    )
}

/** 5–6. The new leave-by against the saved alert: fire once now, move earlier, or keep. Never later. */
private fun deadline(
    reminder: SavedReminder,
    board: DepartureBoard,
    e: Evaluated,
    now: Instant,
    clock: ClockFormat,
): Reconciled =
    when {
        // The new deadline has passed: alert once, now, if the saved alert is still ahead.
        e.leaveBy <= now && reminder.fireAt > now -> {
            val text = armedText(board, e, reminder.plan, reminder.sound, clock, fireAt = now)
            Reconciled(ReconcileKind.FireNow, now, emptyList(), ReconcileText(title = text.title, body = text.body))
        }

        // Only a fresh earlier estimate moves the deadline earlier; nothing moves it later.
        e.leaveBy > now && e.leaveBy < reminder.fireAt -> {
            val text = armedText(board, e, reminder.plan, reminder.sound, clock)
            Reconciled(
                ReconcileKind.MoveEarlier,
                e.leaveBy,
                emptyList(),
                ReconcileText(text.title, text.body, text.confirmation, text.summary),
            )
        }

        else -> {
            keep(reminder)
        }
    }
