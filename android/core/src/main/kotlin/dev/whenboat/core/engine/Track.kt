// Boat progress: the answer panel's track. Pure: (answer, board, plan, now,
// clock, here) → Track. Each boat on the track is a sailing in the timetable,
// never a vessel's position: its place is the timetable counting down, one
// step a minute on the headline's own minute grid. Spec (DRAFT, revision 2):
// docs/design/studies/motion/spec-draft.md §2–§5 and §10. Pinned by
// service/fixtures/track/cases.json. TypeScript and Swift implement the same rules.
package dev.whenboat.core.engine

import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.Sailing
import java.time.Duration
import java.time.Instant
import kotlin.math.abs

/**
 * Boarding usually starts this long before departure. OWNER-STATED
 * 2026-12-06, UNVERIFIED: "Boats usually start boarding ten minutes before
 * departure (not always)". Every word built on it is hedged (`likely`).
 */
const val BOARDING_LEAD_MINUTES = 10

/** Routes that differ. 77075 (the water shuttle) has no boarding phase until the owner answers spec question 3. */
val BOARDING_LEAD_MINUTES_BY_ROUTE: Map<String, Int?> = mapOf("77075" to null)

const val TRACK_MIN_WINDOW_MINUTES = 60

/** At least this many track-minutes before the buoy: W = max(60, ceil10(T + 20)). */
const val TRACK_LEAD_ROOM_MINUTES = 20

/**
 * A departed boat lingers on the track this long after its departsAt (spec
 * §17.2). PROPOSED 2026-12-06 from the owner's "there for a minute or 3 after
 * departure time"; not yet confirmed. It is a look only: a lingering boat has
 * left and can't be caught.
 */
const val TRACK_LINGER_MINUTES = 2

/** The Wave motion setting's label (Settings → Display). */
const val WAVE_MOTION_LABEL = "Wave motion"

/** The Wave motion setting's footer: the one sentence that says what the boat is. */
const val WAVE_MOTION_FOOTER =
    "The wave drifts and the boat bobs while the times are current. The boat moves with the timetable. Its place isn't tracked."

/** The Wave motion setting's label and footer in [lang]. */
data class WaveMotionWords(
    val label: String,
    val footer: String,
)

/** [WAVE_MOTION_LABEL] and [WAVE_MOTION_FOOTER] in [lang]. */
fun waveMotionWords(lang: String = ENGLISH): WaveMotionWords =
    WaveMotionWords(tr(lang, "track.waveMotion"), tr(lang, "track.waveMotionFooter"))

enum class TrackMode { Countdown, Rest }

enum class BoatRole { PastLeave, Primary, Next }

enum class BoatPhase { Approaching, Boarding, AtDock, Departed }

enum class BoatReach { Tight, Cannot }

data class TrackBoat(
    /** The view identity: a boat that changes role is the same boat changing its look. */
    val sailingId: String,
    val role: BoatRole,
    /** PastLeave only: the sailing rule 2's note names (`answer.missed`). */
    val noted: Boolean,
    /** PastLeave only: its row's reach class. */
    val reach: BoatReach?,
    /** Never [BoatPhase.Departed]: a departed boat isn't listed. */
    val phase: BoatPhase,
    /** Whole minutes to the pier on the headline's grid, 0…windowMinutes. */
    val minutesToDock: Int,
    /** 1 − minutesToDock / windowMinutes: 0 parked at the start, 1 at the pier. */
    val progress: Double,
    /** When it reaches the pier: effectiveDeparture − (B ?: 0) min. */
    val dockAt: Instant,
    /** The effective departure; null when the route has no boarding phase. */
    val boardingEnd: Instant?,
    /** When it sails off: retainUntil, as the rows use it. */
    val departsAt: Instant,
)

/** A boat that has left, on its way out: drawn turned away as an outline, with no label, then gone. */
data class TrackDeparting(
    val sailingId: String,
    /** Its departsAt (retainUntil): the instant it left the boats. */
    val departedAt: Instant,
    /** departedAt + [TRACK_LINGER_MINUTES]; exclusive. */
    val lingerUntil: Instant,
)

/** The glyph drawn just before the boarding label, in the label's own color and size; decorative, never heard. */
enum class TrackBoardingGlyph { Warning, }

data class TrackBoarding(
    val sailingId: String,
    /** A small warning sign before the label (owner, 2026-12-07: no time in the caption). */
    val glyph: TrackBoardingGlyph,
    /** `Likely boarding` in both clocks: the boat at the pier and the spoken sentence name the sailing. */
    val label: String,
    /** `The 5:20 PM ferry is likely boarding`. */
    val spoken: String,
)

data class Track(
    val mode: TrackMode,
    val windowMinutes: Int,
    /** Where the buoy (your leave-by) sits, in minutes to the pier; null when it is W or more, or outside leave and leaveNow. */
    val leaveMarkMinutes: Int?,
    val leaveMark: Double?,
    /** PastLeave (departure order), primary, next; empty in rest. */
    val boats: List<TrackBoat>,
    val boarding: TrackBoarding?,
    /** The panel's accessibility label: answer.spoken, with the boarding sentence before the zone note. */
    val panelSpoken: String,
    /** The earliest instant after now at which the track changes; null in rest or when nothing will. */
    val nextChange: Instant?,
    /** Usable sailings with departsAt ≤ now < lingerUntil, in departure order; empty in rest. Never in boats, labelled or spoken. */
    val departing: List<TrackDeparting> = emptyList(),
)

private const val MINUTE_MS = 60_000L
private const val WINDOW_STEP = 10
private val LINGER: Duration = Duration.ofMinutes(TRACK_LINGER_MINUTES.toLong())

/** B for a route: 10, or null for a route with no boarding phase (77075). */
fun boardingLeadMinutes(routeId: String): Int? =
    if (BOARDING_LEAD_MINUTES_BY_ROUTE.containsKey(routeId)) BOARDING_LEAD_MINUTES_BY_ROUTE[routeId] else BOARDING_LEAD_MINUTES

/** W for a typed T (access + margin): max(60, ceil10(T + 20)). */
fun trackWindowMinutes(typedMinutes: Int): Int =
    maxOf(TRACK_MIN_WINDOW_MINUTES, -Math.floorDiv(-(typedMinutes + TRACK_LEAD_ROOM_MINUTES), WINDOW_STEP) * WINDOW_STEP)

private class Timing(
    val dockAt: Instant,
    val boardingEnd: Instant?,
    val departsAt: Instant,
)

private fun timing(e: Evaluated): Timing {
    val lead = boardingLeadMinutes(e.sailing.routeId)
    return Timing(
        e.effectiveDeparture.minus(Duration.ofMinutes((lead ?: 0).toLong())),
        e.effectiveDeparture.takeIf { lead != null },
        e.retainUntil,
    )
}

private fun phaseOf(
    e: Evaluated,
    now: Instant,
): BoatPhase? {
    if (!e.usable) return null
    val t = timing(e)
    // A fresh later estimate: the boat may not be there yet, so no boarding claim (spec §4.1, owner question 10).
    val later = e.estimate == EstimateKind.Fresh && e.predicted != null && e.predicted > e.scheduled
    return when {
        now >= t.departsAt -> BoatPhase.Departed
        now < t.dockAt -> BoatPhase.Approaching
        t.boardingEnd != null && now < t.boardingEnd && !later -> BoatPhase.Boarding
        else -> BoatPhase.AtDock
    }
}

/** A sailing's phase at [now]; null when it isn't usable (cancelled, skips the stop, no boarding or drop-off). */
fun boatPhase(
    s: Sailing,
    plan: Plan,
    now: Instant,
): BoatPhase? = phaseOf(evaluate(s, now, plan), now)

/**
 * The headline's minute grid, rounded toward the pier: `leaveBy − 60 s ×
 * floor((leaveBy − now) / 60 s)` with a countdown, else now. Every boat's
 * minutes count on it, so all steps land on the frame the number changes.
 */
private class Grid(
    private val leaveBy: Instant?,
    now: Instant,
    private val window: Int,
) {
    private val gridNow: Long =
        leaveBy?.let { it.toEpochMilli() - MINUTE_MS * Math.floorDiv(it.toEpochMilli() - now.toEpochMilli(), MINUTE_MS) }
            ?: now.toEpochMilli()

    private fun raw(dockAt: Instant): Long = Math.floorDiv(dockAt.toEpochMilli() - gridNow, MINUTE_MS)

    fun minutes(dockAt: Instant): Int = raw(dockAt).coerceIn(0L, window.toLong()).toInt()

    /** The next instant this dockAt's minutes change: a step on the grid, or entering the window. */
    fun stepAt(dockAt: Instant): Instant? {
        val r = raw(dockAt)
        val dock = dockAt.toEpochMilli()
        val edge = dock - window * MINUTE_MS
        val at =
            when {
                r < 1 -> null

                r <= window && leaveBy != null -> gridNow + 1

                r <= window -> dock - r * MINUTE_MS + 1

                // The last grid instant at or before the window's edge, plus 1 ms.
                leaveBy != null -> leaveBy.toEpochMilli() - MINUTE_MS * ceilDiv(leaveBy.toEpochMilli() - edge, MINUTE_MS) + 1

                else -> edge + 1
            }
        return at?.let(Instant::ofEpochMilli)
    }
}

private fun boatReach(r: Reach): BoatReach =
    when (r) {
        Reach.Tight -> BoatReach.Tight
        Reach.Cannot -> BoatReach.Cannot
    }

/** One countdown track; see [track]. */
private class TrackBuilder(
    private val answer: Answer,
    private val board: DepartureBoard,
    private val now: Instant,
    private val window: Int,
    private val loc: HereContext,
) {
    private val leaving = answer.state == AnswerState.Leave || answer.state == AnswerState.LeaveNow
    private val primary = answer.primary?.takeIf { leaving }
    private val grid = Grid(primary?.leaveBy, now, window)

    /**
     * The board's sailing with this id, or null. The answer is computed from
     * the same board, so it is always there; an answer and a board that
     * disagree (a caller's mistake) list no boat for it instead of throwing.
     */
    private fun find(sailingId: String): Evaluated? = loc.all.firstOrNull { it.sailing.id == sailingId }

    /** The answer's next, when it shares the primary's service date: another day's boat is never listed. */
    private val next: Evaluated? =
        answer.next
            ?.takeIf { n -> primary != null && n.sailing.serviceDate == primary.sailing.serviceDate }
            ?.let { find(it.sailingId) }

    private fun boat(
        e: Evaluated,
        role: BoatRole,
        noted: Boolean = false,
        reach: BoatReach? = null,
    ): TrackBoat {
        val t = timing(e)
        val m = grid.minutes(t.dockAt)
        // A listed boat is usable, so it has a phase.
        val phase = phaseOf(e, now) ?: BoatPhase.Approaching
        return TrackBoat(e.sailing.id, role, noted, reach, phase, m, 1.0 - m.toDouble() / window, t.dockAt, t.boardingEnd, t.departsAt)
    }

    val boats: List<TrackBoat> =
        buildList {
            loc.all
                .filter { it.usable && it.leaveBy < now && now < it.retainUntil }
                .sortedWith(catchableOrder)
                .forEach { e ->
                    add(boat(e, BoatRole.PastLeave, e.sailing.id == answer.missed?.sailingId, loc.reach(e)?.let(::boatReach)))
                }
            primary?.let { find(it.sailingId) }?.let { add(boat(it, BoatRole.Primary)) }
            next?.takeIf { grid.minutes(timing(it).dockAt) < window }?.let { add(boat(it, BoatRole.Next)) }
        }

    val leaveMarkMinutes: Int? =
        primary?.let { p ->
            val dock = boats.firstOrNull { it.role == BoatRole.Primary }?.dockAt ?: return@let null
            maxOf(0L, Math.floorDiv(Duration.between(p.leaveBy, dock).toMillis(), MINUTE_MS)).toInt().takeIf { it < window }
        }

    /** At most one label: the primary, the noted boat, other pastLeave boats (latest first), the next. */
    fun boarding(
        clock: ClockFormat,
        lang: String,
    ): TrackBoarding? {
        val order =
            boats.filter { it.role == BoatRole.Primary } + boats.filter { it.noted } +
                boats.filter { it.role == BoatRole.PastLeave && !it.noted }.asReversed() + boats.filter { it.role == BoatRole.Next }
        // Under No more boats today and No boats today, only a boat with a reach class gets it.
        val b = order.firstOrNull { it.phase == BoatPhase.Boarding && (leaving || it.reach != null) }
        val dep = b?.let { find(it.sailingId) }?.scheduled ?: return null
        return TrackBoarding(
            b.sailingId,
            TrackBoardingGlyph.Warning,
            tr(lang, "track.likelyBoarding"),
            tr(
                lang,
                "track.spoken.likelyBoarding",
                "ferry" to vehicle(lang, Noun.FERRY, VehicleForm.THE_TIME_START, fullTime(dep, board.timeZone, clock, lang)),
            ),
        )
    }

    /** The lingering departed boats: a timetable fact, and never part of the answer. */
    val departing: List<TrackDeparting> =
        loc.all
            .filter { it.usable && it.retainUntil <= now && now < it.retainUntil.plus(LINGER) }
            .sortedWith(catchableOrder)
            .map { TrackDeparting(it.sailing.id, it.retainUntil, it.retainUntil.plus(LINGER)) }

    val nextChange: Instant? =
        run {
            val entry = next?.let { timing(it).dockAt }?.takeIf { grid.minutes(it) >= window }?.let(grid::stepAt)
            val listed = boats.flatMap { listOfNotNull(grid.stepAt(it.dockAt), it.dockAt, it.boardingEnd, it.departsAt) }
            (listed + listOfNotNull(entry) + departing.map { it.lingerUntil }).filter { it > now }.minOrNull()
        }
}

/** [answer]'s spoken with [sentence] after the notes and before the zone note. */
private fun withSentence(
    answer: Answer,
    sentence: String,
    lang: String,
): String {
    val join = tr(lang, "punct.sentenceJoin")
    val end = tr(lang, "punct.sentenceEnd")
    val tail = answer.text.zoneNote?.let { "$join$it$end" } ?: ""
    val body = if (tail.isNotEmpty() && answer.spoken.endsWith(tail)) answer.spoken.dropLast(tail.length) else answer.spoken
    val head = body.removeSuffix(end)
    return "$head$join$sentence${tail.ifEmpty { end }}"
}

/**
 * The track under [answer]: which sailings are on it, how many whole minutes
 * each is from the pier, which is likely boarding, and when it next changes.
 * [here] is the same location state the answer was computed with.
 */
fun track(
    answer: Answer,
    board: DepartureBoard,
    plan: Plan,
    now: Instant,
    clock: ClockFormat,
    here: Here? = null,
    lang: String = ENGLISH,
): Track {
    val window = trackWindowMinutes(plan.accessMinutes + plan.marginMinutes)
    val leaving = answer.state == AnswerState.Leave || answer.state == AnswerState.LeaveNow
    val expired = answer.state == AnswerState.Expired || answer.state == AnswerState.Unverified
    if (expired || (leaving && board.schedule.coverage == null)) {
        return Track(TrackMode.Rest, window, null, null, emptyList(), null, answer.spoken, null)
    }
    val b = TrackBuilder(answer, board, now, window, HereContext(board, now, plan, here))
    val boarding = b.boarding(clock, lang)
    return Track(
        mode = TrackMode.Countdown,
        windowMinutes = window,
        leaveMarkMinutes = b.leaveMarkMinutes,
        leaveMark = b.leaveMarkMinutes?.let { 1.0 - it.toDouble() / window },
        boats = b.boats,
        boarding = boarding,
        panelSpoken = boarding?.let { withSentence(answer, it.spoken, lang) } ?: answer.spoken,
        nextChange = b.nextChange,
        departing = b.departing,
    )
}

// ─── Layout: which glyphs are drawn at a width ───

enum class TrackVariant { WhenBoat, Woodstock }

/** The resting boat's center is this far from the panel's trailing edge, on every platform. */
const val TRACK_DOCK_INSET = 72.0

/** The parked boat's center: its leading edge on the panel's 22 pt text inset. */
const val TRACK_X_START = 42.0

/** A lower-priority glyph whose center is closer than this to a drawn one isn't drawn. */
const val TRACK_OVERLAP = 44.0

/** The buoy is hidden this close to the berth, where the pier is the mark. */
const val TRACK_BUOY_CLEARANCE = 24.0

/** The buoy is never nearer than this to the docked boat's center (owner decision 2026-12-06). */
const val TRACK_BUOY_MIN_GAP = 34.0

/** At Leave now the boat's center is this far before the buoy: its bow at the buoy, never on top of it (owner decision 2026-12-06). */
const val TRACK_LEAVE_GAP = 23.0

/**
 * A boat past the leave mark is never nearer than this past the buoy: side by
 * side with it, its stern clear of the lamp, never on top of it.
 */
const val TRACK_PASS_GAP = 27.0

/** Below this panel width the foot stays the v3 static wave and boat. */
const val TRACK_MIN_WIDTH = 240.0

data class LaidOutBoat(
    val sailingId: String,
    val x: Double,
    val drawn: Boolean,
)

data class TrackLayout(
    /** The foot is the v3 static wave and boat: no track at this width, or the track rests. */
    val still: Boolean,
    val xDock: Double,
    val xStart: Double,
    /** The buoy's center, or null when it isn't drawn. */
    val buoyX: Double?,
    /** In the track's order. */
    val boats: List<LaidOutBoat>,
)

/** Drawing priority, highest first. */
private enum class DrawRank { Primary, Boarding, Noted, PastLeave, Next }

private fun TrackBoat.rank(): DrawRank =
    when {
        role == BoatRole.Primary -> DrawRank.Primary
        phase == BoatPhase.Boarding -> DrawRank.Boarding
        noted -> DrawRank.Noted
        role == BoatRole.PastLeave -> DrawRank.PastLeave
        else -> DrawRank.Next
    }

/**
 * A boat's center on a track with a buoy at [buoyX] ([mark] minutes): even
 * steps from xStart to 23 dp before the buoy, then from 27 dp past it to the
 * pier. A boat past its own leave time is never short of the buoy (a boarding
 * line can put its leave-by before the primary's mark): it waits at the 27 dp.
 */
private fun besideBuoy(
    boat: TrackBoat,
    window: Int,
    mark: Int,
    buoyX: Double,
    xDock: Double,
): Double {
    val minutes = boat.minutesToDock
    val leaveX = buoyX - TRACK_LEAVE_GAP
    val passX = buoyX + TRACK_PASS_GAP
    return when {
        minutes < mark -> xDock - minutes.toDouble() / mark * (xDock - passX)
        boat.role == BoatRole.PastLeave -> passX
        else -> TRACK_X_START + (window - minutes).toDouble() / (window - mark) * (leaveX - TRACK_X_START)
    }
}

/**
 * Positions at a panel [width] (dp). Without a buoy, x = xDock − (minutes / W)
 * × (xDock − xStart). With one, the buoy is never nearer than 34 dp to the
 * docked boat, the boat at the leave mark stops 23 dp before the buoy (its bow
 * at it), and the boats step evenly from xStart to there; past the mark a boat
 * hops the buoy in its one step and steps evenly from 27 dp past it to the
 * pier, so no boat is ever on the buoy. Drawing priority: the primary, boarding boats, the noted boat, other
 * pastLeave boats, the next (ties: latest departure first); a boat within
 * 44 dp of one already drawn isn't. WhenBoat never draws the next boat;
 * Woodstock draws it as a later-sailing mark. The label never depends on this.
 */
fun trackLayout(
    track: Track,
    width: Double,
    variant: TrackVariant,
): TrackLayout {
    val xDock = width - TRACK_DOCK_INSET
    val still = track.mode == TrackMode.Rest || width < TRACK_MIN_WIDTH

    val window = track.windowMinutes
    val mark = track.leaveMarkMinutes

    fun lin(minutes: Int) = xDock - minutes.toDouble() / window * (xDock - TRACK_X_START)
    val buoyX =
        mark
            ?.let(::lin)
            ?.takeIf { !still && xDock - it >= TRACK_BUOY_CLEARANCE }
            ?.let { maxOf(TRACK_X_START + TRACK_LEAVE_GAP, minOf(it, xDock - TRACK_BUOY_MIN_GAP)) }

    fun xOf(boat: TrackBoat) = buoyX?.let { besideBuoy(boat, window, mark, it, xDock) } ?: lin(boat.minutesToDock)
    val drawnAt = mutableListOf<Double>()
    val drawn = mutableSetOf<String>()
    track.boats
        .filter { !still && (it.role != BoatRole.Next || variant == TrackVariant.Woodstock) }
        .sortedWith(compareBy<TrackBoat> { it.rank() }.thenByDescending { it.departsAt })
        .forEach { b ->
            val x = xOf(b)
            if (drawnAt.all { abs(it - x) >= TRACK_OVERLAP }) {
                drawnAt += x
                drawn += b.sailingId
            }
        }
    return TrackLayout(
        still,
        xDock,
        TRACK_X_START,
        buoyX,
        track.boats.map {
            LaidOutBoat(
                it.sailingId,
                xOf(it),
                it.sailingId in drawn,
            )
        },
    )
}
