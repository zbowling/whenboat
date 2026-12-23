// Text for surfaces that cannot tick every minute (home-screen widgets, the
// tile, the heads-up, the live countdown): they show the absolute leave-by
// time and redraw once when it changes.
package dev.whenboat.core.engine

import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.Sailing
import java.time.Instant

/**
 * The glance strings (pinned by service/fixtures/glance/cases.json `answers`).
 * Layout joins (`Leave 5:00 · 5:20 ferry`) and the widget's `to Alameda
 * Seaplane` line are not engine strings: surfaces add them.
 */
data class GlanceText(
    /**
     * `Leave 5:00` in leave and leaveNow (never a countdown, never `Leave now`), `Departs at 5:20` in untimed;
     * otherwise the engine headline.
     */
    val title: String,
    /**
     * `5:20 ferry`, the scheduled departure (never the estimate), in leave and
     * leaveNow only. Otherwise null: a time with no day label must not
     * describe another day's boat.
     */
    val ferry: String?,
    /** The line under [title] when there is no [ferry]: `5:20 ferry` in untimed, else the engine's detail. */
    val detail: String,
    /** The zone note, else the engine's next line; in untimed without its arrival (`Then 6:05 ferry`). */
    val next: String?,
)

/**
 * Absolute text for surfaces that can't tick every minute. Never a countdown.
 * Flow: docs/flows/glance.md#say-it-as-a-clock-time
 */
fun glanceText(
    answer: Answer,
    clock: ClockFormat,
    lang: String = ENGLISH,
    /** The way a too-far answer is for ([Plan.tooFar]'s mode): its title is the short form, `Too far to walk`. */
    tooFarWay: TravelMode? = null,
): GlanceText {
    val p = answer.primary
    val tz = answer.timeZone

    fun ferry(
        s: Sailing,
        form: VehicleForm,
    ) = vehicle(lang, Noun.FERRY, form, clockTime(parseInstant(s.scheduledDeparture), tz, clock))
    val glance = GlanceText(answer.text.headline, ferry = null, answer.text.detail, answer.text.zoneNote ?: answer.text.next)
    return when {
        answer.state == AnswerState.TooFar && tooFarWay != null -> {
            glance.copy(title = tr(lang, "answer.tooFarShort.${tooFarWay.wire}"))
        }

        p != null && (answer.state == AnswerState.Leave || answer.state == AnswerState.LeaveNow) -> {
            glance.copy(title = glanceLeave(lang, clockTime(p.leaveBy, tz, clock)), ferry = ferry(p.sailing, VehicleForm.TIME_START))
        }

        p != null && answer.state == AnswerState.Untimed -> {
            val then = answer.glanceThen()?.let { tr(lang, "gate.then", "ferry" to ferry(it, VehicleForm.TIME)) }
            glance.copy(
                title = tr(lang, "gate.departsAt", "time" to clockTime(parseInstant(p.sailing.scheduledDeparture), tz, clock)),
                detail = ferry(p.sailing, VehicleForm.TIME_START),
                next = answer.text.zoneNote ?: then ?: answer.text.next,
            )
        }

        else -> {
            glance
        }
    }
}

/** The boat an untimed answer's next line names: the one after it on the same service date, else null. */
internal fun Answer.glanceThen(): Sailing? = next?.sailing?.takeIf { it.serviceDate == primary?.sailing?.serviceDate }

/**
 * When absolute-time surfaces must redraw: the earliest of the next
 * terminal-local midnight and just after the chosen sailing's leave-by passes
 * (a different sailing becomes the answer), every instant a fresh
 * estimate stops being fresh, and when a boat still in port leaves. These are [nextTextChange]'s instants without
 * its minute countdown, which glance surfaces never show, and without the
 * departed row's arrival (glance surfaces don't show that row). Glance
 * surfaces never take location. Callers also
 * redraw at the next direction change.
 * Flow: docs/flows/glance.md#redraw-when-the-glance-changes
 */
fun glanceNextChange(
    answer: Answer,
    now: Instant,
): Instant {
    val midnight = nextMidnight(now, answer.timeZone)
    val base =
        answer.primary
            ?.leaveBy
            ?.plusMillis(1)
            // Past for a boat held in port by a later estimate: `hereChanges` has the instant it leaves.
            ?.takeIf { it > now }
            ?.let { minOf(it, midnight) } ?: midnight
    return (answer.estimateExpiries + answer.hereChanges).filter { it > now }.fold(base, ::minOf)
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
    /** The leave-by [title] names: what the chronometer counts down to. */
    val leaveBy: Instant,
)

/** [stops] are the FROM and TO short names, when both are known. [noun] is the boat's word (`ferry`). */
fun liveUpdateText(
    leaveBy: Instant,
    departure: Instant,
    stops: Pair<String, String>?,
    timeZone: String,
    clock: ClockFormat,
    noun: String = "ferry",
): LiveUpdateText =
    LiveUpdateText(
        title = "Leave by ${clockTime(leaveBy, timeZone, clock)} · ${clockTime(departure, timeZone, clock)} $noun",
        route = stops?.let { (from, to) -> "$from → $to" },
        leaveBy = leaveBy,
    )

/**
 * The live countdown the app shows for an armed alert ([saved]: its sailing,
 * saved minutes and alert instant): the per-sailing line
 * service/fixtures/glance/cases.json `live` pins (leave-by from the
 * per-sailing rule: a fresh earlier estimate moves it, a delay doesn't) for
 * that sailing on [board], with leave-by never later than the alert's own:
 * once a fresh earlier estimate has moved the alert's to 4:57, the
 * countdown keeps counting to 4:57 after the estimate clears, like the alert
 * ("Never later", docs/domain/leave-time.md) and like the iOS Live Activity,
 * which never moves an earlier leave-by later. An earlier per-sailing
 * leave-by than the alert's (a move reconcile hasn't made, or AlarmManager
 * refused) shows as is. When [board] doesn't list the sailing (missing data
 * is never a cancellation; reconcile alone removes reminders), the saved
 * leave-by and departure in [timeZone], with the board's route; without a board
 * (a terminal the data no longer knows), no route.
 */
fun liveCountdownText(
    saved: SavedReminder,
    board: DepartureBoard?,
    now: Instant,
    clock: ClockFormat,
    timeZone: String,
): LiveUpdateText {
    val stops = board?.let { it.from.shortName to it.to.shortName }
    val s =
        board?.sailings?.firstOrNull { it.id == saved.sailingId }
            ?: return liveUpdateText(saved.leaveBy, saved.scheduledDeparture, stops, timeZone, clock)
    val e = evaluate(s, now, saved.plan)
    return liveUpdateText(minOf(e.leaveBy, saved.leaveBy), e.scheduled, stops, board.timeZone, clock)
}

/**
 * A live countdown starts this long before its leave-by, the same horizon
 * after which the main headline stops counting down (`Leave at 6:50`). An
 * alert set for tomorrow morning doesn't sit in the shade all night.
 */
const val LIVE_UPDATE_LEAD_MINUTES: Long = COUNTDOWN_LIMIT_MINUTES

fun liveUpdateStartsAt(leaveBy: Instant): Instant = leaveBy.minusSeconds(LIVE_UPDATE_LEAD_MINUTES * SECONDS_PER_MINUTE)
