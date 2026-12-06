// Text for surfaces that cannot tick every minute (home-screen widgets): they
// show the absolute leave-by time and redraw once when it changes.
package dev.whenboat.core.engine

import dev.whenboat.core.model.DepartureBoard
import java.time.Instant

data class GlanceText(
    val headline: String,
    val detail: String?,
)

/**
 * `Leave 5:00` / `5:20 ferry to Alameda Seaplane` while a boat is catchable
 * today; otherwise the engine's own headline and detail. Never a countdown.
 */
fun glanceText(
    answer: Answer,
    board: DepartureBoard,
    clock: ClockFormat,
): GlanceText {
    val p = answer.primary
    return if (p != null && (answer.state == AnswerState.Leave || answer.state == AnswerState.LeaveNow)) {
        val tz = board.timeZone
        GlanceText(
            headline = "Leave ${clockTime(p.leaveBy, tz, clock)}",
            detail = "${clockTime(parseInstant(p.sailing.scheduledDeparture), tz, clock)} ferry to ${board.to.shortName}",
        )
    } else {
        GlanceText(answer.text.headline, answer.text.detail)
    }
}

/**
 * When absolute-time surfaces must redraw: the earliest of the next
 * terminal-local midnight and just after the chosen sailing's leave-by passes
 * (a different sailing becomes the answer). These are [nextTextChange]'s
 * midnight and leave-by instants without its minute countdown, which glance
 * surfaces never show; outside leave states the two are identical. Callers
 * also redraw at the next direction change.
 */
fun glanceNextChange(
    answer: Answer,
    now: Instant,
): Instant {
    val midnight = nextMidnight(now, answer.timeZone)
    val leaveBy = answer.primary?.leaveBy?.plusMillis(1) ?: return midnight
    return minOf(leaveBy, midnight)
}

/**
 * The live countdown notification (Android's counterpart of the iOS Live
 * Activity, docs/design/surfaces.md): `Leave by 5:00 · 5:20 ferry` over the
 * route `San Francisco → Alameda Seaplane`. The countdown itself is a system
 * chronometer, so the text stays absolute and never needs a redraw per minute.
 */
data class LiveUpdateText(
    val title: String,
    /** `San Francisco → Alameda Seaplane`; null when a terminal is unknown. */
    val route: String?,
)

/** [stops] are the FROM and TO short names, when both are known. */
fun liveUpdateText(
    leaveBy: Instant,
    departure: Instant,
    stops: Pair<String, String>?,
    timeZone: String,
    clock: ClockFormat,
): LiveUpdateText =
    LiveUpdateText(
        title = "Leave by ${clockTime(leaveBy, timeZone, clock)} · ${clockTime(departure, timeZone, clock)} ferry",
        route = stops?.let { (from, to) -> "$from → $to" },
    )

/**
 * A live countdown starts this long before its leave-by, the same horizon
 * after which the main headline stops counting down (`Leave at 6:50`). An
 * alert set for tomorrow morning doesn't sit in the shade all night.
 */
const val LIVE_UPDATE_LEAD_MINUTES: Long = COUNTDOWN_LIMIT_MINUTES

fun liveUpdateStartsAt(leaveBy: Instant): Instant = leaveBy.minusSeconds(LIVE_UPDATE_LEAD_MINUTES * SECONDS_PER_MINUTE)
