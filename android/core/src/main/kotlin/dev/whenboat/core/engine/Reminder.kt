// "Catch this boat" planning. Pure; pinned by service/fixtures/reminders/cases.json.
package dev.whenboat.core.engine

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
                text = ReminderText(message = "That sailing is no longer in the timetable"),
            )
    val key = reminderKey(board.region, s.serviceDate, s.tripId, board.from.id)
    val e = evaluate(s, now, request.plan)
    val alternatives =
        catchable(board, now, request.plan)
            .filter { it.sailing.id != s.id && it.scheduled > e.scheduled }
            .take(MAX_ALTERNATIVES)
            .map { it.sailing.id }
    val dep = fullTime(e.scheduled, tz, clock)
    val fire = fullTime(e.leaveBy, tz, clock)
    val access = request.plan.accessMinutes
    val margin = request.plan.marginMinutes
    return when {
        s.status != SailingStatus.Scheduled -> {
            ReminderPlan(
                ReminderResult.Cancelled,
                key,
                fireAt = null,
                alternatives,
                ReminderText(message = "The $dep ferry was cancelled, so its reminder was removed."),
            )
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
                text =
                    ReminderText(
                        title = "Time to leave for the ferry",
                        body = "Leave now for the $dep ferry from ${board.from.shortName} to ${board.to.shortName}.",
                        confirmation = if (request.sound == ReminderSound.Horn) "Boat horn set for $fire" else "Quiet alert set for $fire",
                        summary =
                            "${board.from.shortName} → ${board.to.shortName} · $dep ferry · " +
                                "$access min travel + $margin min margin · alert at $fire",
                    ),
            )
        }
    }
}
