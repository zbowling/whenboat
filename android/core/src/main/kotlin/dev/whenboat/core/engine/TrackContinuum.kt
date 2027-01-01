// The track continuum, the stable rail (docs/design/track-continuum.md):
// every sailing in the window keeps its place by time alone, a mode switch
// moves only the buoy, and every boat and the buoy carry a caption and a
// spoken sentence. Pinned by service/fixtures/track/continuum.json. Every
// panel draws it; [track] still gives the resting `Likely boarding` label and
// the panel's spoken label. TypeScript and Swift implement the same rules.
package dev.whenboat.core.engine

import dev.whenboat.core.model.DepartureBoard
import java.time.Duration
import java.time.Instant
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.acos
import kotlin.math.roundToLong

const val TRACK_WINDOW_MIN_MINUTES = 60
const val TRACK_WINDOW_MAX_MINUTES = 150
const val TRACK_WINDOW_LEAD_ROOM_MINUTES = 20

/**
 * W wants room for this many typical headways.
 * Not called by the app: the window is worked out in whole numbers (`ceil10`).
 */
const val TRACK_WINDOW_HEADWAYS = 2.5

/** The slowest mode's buoy keeps this much rail behind it. */
const val TRACK_WINDOW_BUOY_ROOM_MINUTES = 10

/** xBerth − xStartBow at the narrowest panel (288 dp): one headway must fit [TRACK_OVERLAP] on it. */
const val TRACK_NARROW_RAIL_POINTS = 174

/** The docked bow is this far from the panel's trailing edge. */
const val TRACK_BERTH_INSET = 53.0

/** The parked boat's bow: its center on the 42 dp start. */
const val TRACK_START_BOW = 61.0

/** A hull's center is this far behind its bow. */
const val TRACK_BOW_TO_CENTER = 19.0

/** At Leave now the bow touches the buoy's float, this far before its center. */
const val TRACK_BUOY_FLOAT = 6.0

/** The buoy never comes nearer the berth than this. */
const val TRACK_BUOY_PIER_CLEARANCE = 8.0

/** A departed boat's bow, past the berth under the pier. */
const val TRACK_DEPARTED_OUT = 42.0

private const val DEPARTED_FIRST_MINUTE_OPACITY = 0.55
private const val DEPARTED_SECOND_MINUTE_OPACITY = 0.32

/** A departed boat's opacity in its first and second minute. */
val TRACK_DEPARTED_OPACITY: List<Double> = listOf(DEPARTED_FIRST_MINUTE_OPACITY, DEPARTED_SECOND_MINUTE_OPACITY)

/** A bead's center is this far behind its bow (its right edge). */
const val TRACK_BEAD_TO_CENTER = 3.0
const val TRACK_BEAD_HULL_CLEARANCE = 24.0
const val TRACK_BEAD_GAP = 10.0

/** A crowded parked boat waits as a bead with its bow here, at the rail's very start. */
const val TRACK_BEAD_START_BOW = 19.0

/** The buoy's slide on a mode switch, shared by the three panels. */
const val CONTINUUM_BUOY_SLIDE_SECONDS = 0.6
const val CONTINUUM_LOOK_LEAD_SECONDS = 0.125
const val CONTINUUM_SLIDE_MIN_POINTS = 0.5

enum class RailRole(
    val wire: String,
) {
    Primary("primary"),
    Later("later"),
    Parked("parked"),
    PastLeave("pastLeave"),
    Departed("departed"),
}

enum class RailLook(
    val wire: String,
) {
    Solid("solid"),
    Outline("outline"),
    Dashed("dashed"),
    Gone("gone"),
}

enum class GlyphLook(
    val wire: String,
) {
    Solid("solid"),
    Outline("outline"),
    Dashed("dashed"),
    Gone("gone"),
    Bead("bead"),
    Ring("ring"),
}

data class RailBoat(
    /** The view identity across mode switches. */
    val sailingId: String,
    val role: RailRole,
    /** later or parked: the first catchable sailing after the primary. */
    val next: Boolean,
    /** pastLeave only: its row's reach class. */
    val reach: BoatReach?,
    val phase: BoatPhase,
    val look: RailLook,
    /** Whole minutes to the pier on the headline's grid, 0…W; 0 for a departed boat. */
    val minutesToDock: Int,
    val dockAt: Instant,
    val boardingEnd: Instant?,
    val departsAt: Instant,
    /** departed only: whole minutes since departsAt (0 or 1). */
    val minutesSinceDeparture: Int?,
)

/** A boat's or the buoy's caption and spoken sentence; [id] is the sailing id, or `buoy`. */
data class RailMark(
    val id: String,
    val title: String,
    val status: String,
    val spoken: String,
)

data class RailCaption(
    val title: String,
    val status: String,
)

data class Rail(
    val mode: TrackMode,
    val windowMinutes: Int,
    val typicalHeadwayMinutes: Int?,
    /** M = T_eff − B; null without a primary, or when M ≤ 0 or M ≥ W. */
    val buoyMinutes: Int?,
    /** Departure order. */
    val boats: List<RailBoat>,
    /** Accessibility order: departure order, with the buoy right after the primary. */
    val marks: List<RailMark>,
    val groupLabel: String,
    /** Every boat caption this language and noun can show, with the widest time: the view sizes the lane to the widest. */
    val captionWidest: List<RailCaption>,
    val nextChange: Instant?,
)

data class RailGlyph(
    val sailingId: String,
    val look: GlyphLook,
    /** The glyph's leading (pier-side) edge. */
    val bow: Double,
    /** Its center. */
    val x: Double,
    val opacity: Double,
    val drawn: Boolean,
)

data class RailLayout(
    /** The static wave: below [TRACK_MIN_WIDTH], or at rest. Nothing is drawn. */
    val still: Boolean,
    val xBerth: Double,
    val xStartBow: Double,
    val buoyX: Double?,
    /** In the rail's boat order; empty when still. */
    val glyphs: List<RailGlyph>,
)

data class RailWindow(
    val want: Int,
    val fit: Int?,
    val floor: Int,
    val w: Int,
)

private const val RAIL_MINUTE_MS = 60_000L
private const val TEN = 10

/** ceil10(2.5 × h) is ceil(h / 4) × 10. */
private const val HEADWAY_QUARTERS = 4
private const val CAPTION_WIDEST_TIME = "12:58"

/** Whole minutes from [from] to [to], rounded down. */
private fun wholeMinutes(
    from: Instant,
    to: Instant,
): Int = Math.floorDiv(Duration.between(from, to).toMillis(), RAIL_MINUTE_MS).toInt()

private fun ceil10(v: Int): Int = -Math.floorDiv(-v, TEN) * TEN

/** The lower median of the gaps between the distinct scheduled departures of [date]'s sailings; null with fewer than two. */
fun typicalHeadwayMinutes(
    board: DepartureBoard,
    date: String,
): Int? {
    val minutes =
        board.sailings
            .filter { it.serviceDate == date }
            .map { Math.floorDiv(parseInstant(it.scheduledDeparture).toEpochMilli(), RAIL_MINUTE_MS) }
            .distinct()
            .sorted()
    if (minutes.size < 2) return null
    val gaps = minutes.zipWithNext { a, b -> (b - a).toInt() }.sorted()
    return gaps[(gaps.size - 1) / 2]
}

/**
 * The window W: per route and plan, never per mode.
 * Flow: docs/flows/track.md#set-the-window
 */
fun continuumWindow(
    headway: Int?,
    slowestMinutes: Int,
    boardingLead: Int,
): RailWindow {
    // ceil10(2.5 × h) = ceil(h / 4) × 10.
    val headways = headway?.let { -Math.floorDiv(-it, HEADWAY_QUARTERS) * TEN } ?: 0
    val want =
        minOf(
            TRACK_WINDOW_MAX_MINUTES,
            maxOf(TRACK_WINDOW_MIN_MINUTES, ceil10(slowestMinutes + TRACK_WINDOW_LEAD_ROOM_MINUTES), headways),
        )
    // floor10(h × 174 / 44), in integers.
    val fit = headway?.let { it * TRACK_NARROW_RAIL_POINTS / (TRACK_OVERLAP.toInt() * TEN) * TEN }
    val floor = ceil10(slowestMinutes - boardingLead + TRACK_WINDOW_BUOY_ROOM_MINUTES)
    return RailWindow(want, fit, floor, maxOf(floor, fit?.let { minOf(want, it) } ?: want))
}

/** The longest countdown a caption says at the terminal: from 3 hours out it says the time instead. */
private const val GATE_WIDEST_HOURS = 2
private const val GATE_WIDEST_MINUTES = 58

/** The boat captions the lane is sized for, in [lang] with [noun]. */
fun captionWidest(
    lang: String = ENGLISH,
    noun: Noun = Noun.FERRY,
): List<RailCaption> {
    val time = "time" to CAPTION_WIDEST_TIME
    val title = tr(lang, "track.title.${noun.key}", time)
    return listOf(
        tr(lang, "track.status.yourBoat", time),
        tr(lang, "track.status.yourBoatNow"),
        tr(lang, "track.status.yourBoatBoarding"),
        tr(lang, "track.status.next", time),
        tr(lang, "row.leave", time),
        tr(lang, "track.status.pastLeave"),
        tr(lang, "track.status.mightMake"),
        tr(lang, "row.cannot.walk"),
        tr(lang, "row.cannot.bike"),
        tr(lang, "row.cannot.drive"),
        tr(lang, "track.status.boarding"),
        tr(lang, "track.status.boardingMight"),
        tr(lang, "track.status.boardingCannot.walk"),
        tr(lang, "track.status.boardingCannot.bike"),
        tr(lang, "track.status.boardingCannot.drive"),
        tr(lang, "row.departed"),
        tr(lang, "gate.departsInHrMin", "h" to GATE_WIDEST_HOURS, "m" to GATE_WIDEST_MINUTES),
        tr(lang, "gate.departsAt", time),
        tr(lang, "gate.departingNow"),
        tr(lang, "arrival.row", time),
        tr(lang, "arrival.rowDay", time, "day" to tr(lang, "day.tomorrow")),
    ).map { RailCaption(title, it) }
}

/** Two-digit minutes: the widest a buoy caption's parts are measured at. */
private const val BUOY_WIDEST_MINUTES = 88

/**
 * The buoy captions [plan] can show in each way of getting there, for a view
 * to reserve the caption lane before any mode switch or minute step (spec §5,
 * pinned by `buoyCaptionWidest`): `Leave by 12:58` over walk, bike, drive
 * (with the plan's parking kept apart) and the bus or another way's `to the terminal` (`to the
 * dock` on Woodstock), each with two-digit minutes and the plan's margin. The
 * rail's own buoy caption is measured beside them.
 */
fun buoyCaptionWidest(
    plan: Plan,
    lang: String = ENGLISH,
): List<RailCaption> {
    val n = BUOY_WIDEST_MINUTES
    val title = tr(lang, "track.buoy.title", "time" to CAPTION_WIDEST_TIME)
    val margin = marginWords(plan.marginMinutes, lang).text
    val parking = if ((plan.parkingMinutes ?: 0) > 0) plusWords(lang, segmentWords(lang, "parking", n)).text else ""
    return listOf(
        segmentWords(lang, "mode.walk", n).text,
        segmentWords(lang, "mode.bike", n).text,
        segmentWords(lang, "mode.drive", n).text + parking,
        segmentWords(lang, if (plan.accessTo == AccessTo.Dock) "toDock" else "toTerminal", n).text,
    ).map { RailCaption(title, it + margin) }
}

/** The buoy's plan words: the commute-window footnote form with the primary's own minutes. */
private fun buoyPlan(
    plan: Plan,
    here: Here?,
    e: Evaluated,
    lang: String,
): Spoken {
    val basis =
        Duration
            .between(e.leaveBy, e.effectiveDeparture)
            .toMillis()
            .toDouble()
            .div(RAIL_MINUTE_MS)
            .roundToLong()
            .toInt() - plan.marginMinutes
    val located = basis != plan.accessMinutes
    val mode = (if (located) here?.mode ?: plan.mode else plan.mode)?.takeIf { it.estimated }
    val parking = if (!located && mode == TravelMode.Drive) maxOf(0, plan.parkingMinutes ?: 0) else 0
    val head =
        if (mode != null) {
            segmentWords(lang, "mode.${mode.wire}", basis - parking)
        } else {
            segmentWords(lang, if (plan.accessTo == AccessTo.Dock) "toDock" else "toTerminal", basis)
        }
    val rest =
        (if (parking > 0) listOf(plusWords(lang, segmentWords(lang, "parking", parking))) else emptyList()) +
            listOf(marginWords(plan.marginMinutes, lang))
    return Spoken(head.text + rest.joinToString("") { it.text }, head.spoken + rest.joinToString("") { it.spoken })
}

/** One countdown rail; see [continuum]. */
private class RailBuilder(
    answer: Answer,
    board: DepartureBoard,
    plan: Plan,
    here: Here?,
    private val now: Instant,
    private val window: Int,
) {
    private val loc = HereContext(board, now, plan, here)
    private val p = answer.primary?.takeIf { answer.state == AnswerState.Leave || answer.state == AnswerState.LeaveNow }
    val primary: Evaluated? = p?.let { pr -> loc.all.firstOrNull { it.sailing.id == pr.sailingId } }

    // Each boat counts its own whole minutes to the pier, so its place never depends on which boat the
    // mode lights. The primary's are the headline's: its leave-by is its dockAt less whole minutes.
    private val grid = Grid(null, now, window)

    // Today's boats, as the answer counts them: departing today at the terminal, or on today's service date.
    private val zone = board.timeZone
    private val today = localDate(now, zone)

    private fun isToday(e: Evaluated) = localDate(e.effectiveDeparture, zone) == today || e.sailing.serviceDate == today

    private val linger = Duration.ofMinutes(TRACK_LINGER_MINUTES.toLong())
    private var beyond = false

    /** A picked boat beyond W takes the one place there, so the answer's boat is always on the rail. */
    private val primaryBeyond = primary != null && grid.raw(timing(primary).dockAt) >= window

    /** The role, or null when the sailing isn't listed (not today's, or catchable with no primary). */
    private fun roleOf(
        e: Evaluated,
        t: Timing,
    ): RailRole? {
        val pr = primary
        return when {
            t.departsAt <= now -> RailRole.Departed
            !isToday(e) -> null
            e.leaveBy < now -> RailRole.PastLeave
            pr != null && e.sailing.id == pr.sailing.id -> RailRole.Primary
            pr != null -> RailRole.Later
            else -> null
        }
    }

    /** Only the first boat at or beyond W is listed, parked at the rail's start (a later boat there is `parked`). */
    private fun windowed(
        role: RailRole?,
        t: Timing,
    ): RailRole? =
        when {
            role == null || role == RailRole.Departed || grid.raw(t.dockAt) < window -> role
            beyond || (primaryBeyond && role != RailRole.Primary) -> null
            else -> role.also { beyond = true }.let { if (it == RailRole.Later) RailRole.Parked else it }
        }

    private fun boat(e: Evaluated): RailBoat? {
        val t = timing(e)
        val role = windowed(roleOf(e, t), t) ?: return null
        val departed = role == RailRole.Departed
        return RailBoat(
            sailingId = e.sailing.id,
            role = role,
            next = false,
            reach = if (role == RailRole.PastLeave) loc.shownReach(e)?.let(::boatReach) else null,
            phase = phaseOf(e, now) ?: BoatPhase.Approaching,
            look = role.look(),
            minutesToDock = if (departed) 0 else grid.minutes(t.dockAt),
            dockAt = t.dockAt,
            boardingEnd = t.boardingEnd,
            departsAt = t.departsAt,
            minutesSinceDeparture = if (departed) wholeMinutes(t.departsAt, now) else null,
        )
    }

    private val listed: List<Evaluated> = loc.all.filter { it.usable && now < it.retainUntil.plus(linger) }.sortedWith(catchableOrder)

    /** Whether [b] can be the next option: it leaves after the answer's boat (before a picked one there can be others). */
    private fun afterPrimary(b: RailBoat): Boolean {
        val e = listed.first { it.sailing.id == b.sailingId }
        return (b.role == RailRole.Later || b.role == RailRole.Parked) && primary != null && catchableOrder.compare(e, primary) > 0
    }

    /** Departure order; the first later or parked boat after the answer's is the next option. */
    val boats: List<RailBoat> =
        listed.mapNotNull(::boat).let { list ->
            val first = list.indexOfFirst(::afterPrimary)
            list.mapIndexed { i, b -> if (i == first) b.copy(next = true) else b }
        }

    val evaluated: Map<String, Evaluated> = listed.associateBy { it.sailing.id }

    /**
     * While the rider is at the terminal a boat that departs today times from its departure, whatever boat the answer is
     * about, so its caption never says when to leave. One after midnight or on another day keeps its leave time.
     */
    val atGate: Set<String> = listed.filter(loc::atGate).mapTo(HashSet()) { it.sailing.id }

    val buoyMinutes: Int? =
        primary?.takeIf { boats.any { it.role == RailRole.Primary } }?.let { pr ->
            wholeMinutes(pr.leaveBy, timing(pr).dockAt).takeIf { it in 1 until window }
        }

    val nextChange: Instant? =
        boats
            .flatMap { b ->
                if (b.role == RailRole.Departed) {
                    listOf(b.departsAt.plus(Duration.ofMinutes(1)), b.departsAt.plus(linger))
                } else {
                    listOfNotNull(grid.stepAt(b.dockAt), b.dockAt, b.departsAt, b.boardingEnd)
                }
            }.filter { it > now }
            .minOrNull()
}

private fun RailRole.look(): RailLook =
    when (this) {
        RailRole.Primary -> RailLook.Solid
        RailRole.PastLeave -> RailLook.Dashed
        RailRole.Departed -> RailLook.Gone
        RailRole.Later, RailRole.Parked -> RailLook.Outline
    }

/**
 * The rail under [answer] (spec §3): which sailings are on it, their roles,
 * looks and minutes, the buoy, and every caption. [slowestMinutes] is the
 * largest T_eff the mode picker offers (null: the plan's own).
 * Flow: docs/flows/track.md#place-boats-by-time-alone
 */
@Suppress("LongParameterList") // The answer's inputs, the language, the noun and the picker's slowest mode.
fun continuum(
    answer: Answer,
    board: DepartureBoard,
    plan: Plan,
    now: Instant,
    clock: ClockFormat,
    here: Here? = null,
    lang: String = ENGLISH,
    noun: Noun = Noun.FERRY,
    slowestMinutes: Int? = null,
): Rail {
    val leaving = answer.state == AnswerState.Leave || answer.state == AnswerState.LeaveNow
    // The rail's day is today at the terminal, as the answer's: never the mode's primary (spec §3.1).
    val date = localDate(now, board.timeZone)
    val lead = board.sailings.filter { it.serviceDate == date }.minOfOrNull { boardingLeadMinutes(it.routeId) ?: 0 } ?: 0
    val headway = typicalHeadwayMinutes(board, date)
    val window = continuumWindow(headway, maxOf(slowestMinutes ?: 0, plan.accessMinutes + plan.marginMinutes), lead).w
    val groupLabel = tr(lang, "track.group")
    val widest = captionWidest(lang, noun)
    val rest =
        answer.state == AnswerState.Expired ||
            answer.state == AnswerState.Unverified ||
            answer.state == AnswerState.Untimed ||
            (leaving && board.schedule.coverage == null)
    if (rest) return Rail(TrackMode.Rest, window, headway, null, emptyList(), emptyList(), groupLabel, widest, null)
    val b = RailBuilder(answer, board, plan, here, now, window)
    val verb = here?.mode?.takeIf { it.estimated }?.wire
    val words = RailWords(lang, board.timeZone, clock, noun, answer.state == AnswerState.LeaveNow, verb)
    val marks =
        b.boats.flatMap { boat ->
            val e = b.evaluated.getValue(boat.sailingId)
            val buoy = if (boat.role == RailRole.Primary && b.buoyMinutes != null) words.buoy(e, plan, here) else null
            val mark = if (boat.sailingId in b.atGate) words.gateMark(boat, e, now) else words.mark(boat, e)
            listOfNotNull(mark, buoy)
        }
    return Rail(TrackMode.Countdown, window, headway, b.buoyMinutes, b.boats, marks, groupLabel, widest, b.nextChange)
}

/** The words (spec §3.4). [verb] is the location's mode (`walk`, `bike`, `drive`) for a `cannot`. */
private class RailWords(
    private val lang: String,
    private val tz: String,
    private val clock: ClockFormat,
    private val noun: Noun,
    private val leaveNow: Boolean,
    private val verb: String?,
) {
    private fun visible(at: Instant) = clockTime(at, tz, clock)

    private fun heard(at: Instant) = fullTime(at, tz, clock, lang)

    fun mark(
        b: RailBoat,
        e: Evaluated,
    ): RailMark =
        worded(
            b,
            e,
            when (b.role) {
                RailRole.Primary -> primary(b, e)
                RailRole.Later, RailRole.Parked -> later(b, e)
                RailRole.PastLeave -> pastLeave(b)
                RailRole.Departed -> tr(lang, "row.departed") to listOf(tr(lang, "track.spoken.departed"))
            },
        )

    /**
     * A boat of today for a rider at the terminal: yours says the panel's headline, the others when they arrive, as
     * their rows do (or, with no arrival in the timetable, when they depart). Nothing says when to leave.
     */
    fun gateMark(
        b: RailBoat,
        e: Evaluated,
        now: Instant,
    ): RailMark =
        when (b.role) {
            RailRole.Departed -> mark(b, e)
            RailRole.Primary -> worded(b, e, yoursAtTheGate(b, e, now))
            else -> worded(b, e, otherAtTheGate(b, e, now))
        }

    private fun yoursAtTheGate(
        b: RailBoat,
        e: Evaluated,
        now: Instant,
    ): Pair<String, List<String>> {
        val left = departureCountdown(now, e.effectiveDeparture, tz, clock, lang)
        val boarding = b.phase == BoatPhase.Boarding
        val status = if (boarding) tr(lang, "track.status.yourBoatBoarding") else left.text
        val yours = tr(lang, if (boarding) "track.spoken.yourBoatBoarding" else "track.spoken.yourBoat")
        return status to listOf(yours, left.spoken)
    }

    private fun otherAtTheGate(
        b: RailBoat,
        e: Evaluated,
        now: Instant,
    ): Pair<String, List<String>> {
        fun departs(time: String) = tr(lang, "gate.departsAt", "time" to time)
        val status = arrivalLabel(e.sailing, now, tz, clock, ArrivalStyle.Row, lang)?.text ?: departs(visible(e.effectiveDeparture))
        val spoken = arrivalLabel(e.sailing, now, tz, clock, ArrivalStyle.Line, lang)?.spoken ?: departs(heard(e.effectiveDeparture))
        return status to listOfNotNull(if (b.next) tr(lang, "track.spoken.nextOption") else null, spoken)
    }

    /** [b]'s caption: its title, and [words], the status and the sentences heard after the boat's name. */
    private fun worded(
        b: RailBoat,
        e: Evaluated,
        words: Pair<String, List<String>>,
    ): RailMark {
        val (status, parts) = words
        val said = tr(lang, "track.title.${noun.key}", "time" to heard(e.scheduled))
        val title = tr(lang, "track.title.${noun.key}", "time" to visible(e.scheduled))
        return RailMark(b.sailingId, title, status, sentences(lang, listOf(said) + parts))
    }

    private fun primary(
        b: RailBoat,
        e: Evaluated,
    ): Pair<String, List<String>> {
        val leave = if (leaveNow) tr(lang, "answer.leaveNow") else tr(lang, "track.spoken.leaveBy", "time" to heard(e.leaveBy))
        return when {
            b.phase == BoatPhase.Boarding -> {
                tr(lang, "track.status.yourBoatBoarding") to listOf(tr(lang, "track.spoken.yourBoatBoarding"), leave)
            }

            leaveNow -> {
                tr(lang, "track.status.yourBoatNow") to listOf(tr(lang, "track.spoken.yourBoat"), leave)
            }

            else -> {
                tr(lang, "track.status.yourBoat", "time" to visible(e.leaveBy)) to listOf(tr(lang, "track.spoken.yourBoat"), leave)
            }
        }
    }

    private fun later(
        b: RailBoat,
        e: Evaluated,
    ): Pair<String, List<String>> =
        tr(lang, if (b.next) "track.status.next" else "row.leave", "time" to visible(e.leaveBy)) to
            listOfNotNull(
                if (b.next) tr(lang, "track.spoken.nextOption") else null,
                tr(lang, "track.spoken.leaveAt", "time" to heard(e.leaveBy)),
            )

    private fun pastLeave(b: RailBoat): Pair<String, List<String>> {
        val tight = b.reach == BoatReach.Tight
        val cannot = if (b.reach == BoatReach.Cannot) verb else null
        val why =
            when {
                tight -> tr(lang, "track.spoken.mightMake")
                cannot != null -> tr(lang, "track.spoken.cannot.$cannot")
                else -> tr(lang, "track.spoken.pastLeave")
            }
        return when {
            b.phase == BoatPhase.Boarding -> {
                val key =
                    if (tight) {
                        "boardingMight"
                    } else if (cannot != null) {
                        "boardingCannot.$cannot"
                    } else {
                        "boarding"
                    }
                tr(lang, "track.status.$key") to listOf(tr(lang, "track.likelyBoarding"), why)
            }

            tight -> {
                tr(lang, "track.status.mightMake") to listOf(tr(lang, "track.spoken.pastLeave"), why)
            }

            cannot != null -> {
                tr(lang, "row.cannot.$cannot") to listOf(why)
            }

            else -> {
                tr(lang, "track.status.pastLeave") to listOf(why)
            }
        }
    }

    fun buoy(
        e: Evaluated,
        plan: Plan,
        here: Here?,
    ): RailMark {
        val words = buoyPlan(plan, here, e, lang)
        val ferry = vehicle(lang, noun, VehicleForm.THE_TIME, heard(e.scheduled))
        val sentence = tr(lang, "track.spoken.buoy", "time" to heard(e.leaveBy), "ferry" to ferry)
        val title = tr(lang, "track.buoy.title", "time" to visible(e.leaveBy))
        return RailMark("buoy", title, words.text, sentences(lang, listOf(sentence, words.spoken)))
    }
}

private fun RailLook.glyph(): GlyphLook = GlyphLook.entries.first { it.wire == wire }

/**
 * Crowding is decided by time alone, so a mode switch never changes it (spec §3.5): the boat farthest from
 * the pier is placed first, then each nearer one, then the parked boat, then the departed one.
 */
private fun placeOrder(
    boats: List<RailBoat>,
    window: Int,
): List<Int> {
    fun rank(b: RailBoat) =
        when {
            b.role == RailRole.Departed -> 2
            b.minutesToDock >= window -> 1
            else -> 0
        }
    return boats.indices.sortedWith { i, j -> if (rank(boats[i]) != rank(boats[j])) rank(boats[i]) - rank(boats[j]) else j - i }
}

/** A hull, or a bead or ring in its own time place when it is crowded, or not drawn (a departed boat isn't shrunk). */
private fun place(
    g: RailGlyph,
    b: RailBoat,
    window: Int,
    hulls: MutableList<Double>,
    beads: MutableList<Double>,
): RailGlyph {
    val bow = if (b.minutesToDock >= window) TRACK_BEAD_START_BOW else g.bow
    val x = bow - TRACK_BEAD_TO_CENTER
    return when {
        hulls.all { abs(it - g.x) >= TRACK_OVERLAP } -> {
            hulls += g.x
            g.copy(drawn = true)
        }

        b.role == RailRole.Departed -> {
            g
        }

        hulls.all { abs(it - x) >= TRACK_BEAD_HULL_CLEARANCE } && beads.all { abs(it - x) >= TRACK_BEAD_GAP } -> {
            beads += x
            val look = if (g.look == GlyphLook.Dashed) GlyphLook.Ring else GlyphLook.Bead
            g.copy(look = look, bow = bow, x = x, drawn = true)
        }

        else -> {
            g
        }
    }
}

/** A boat's hull before crowding: its time place (never the mode's), a departed boat under the pier. */
private fun glyphAt(
    b: RailBoat,
    lin: (Int) -> Double,
    xBerth: Double,
): RailGlyph {
    val bow = if (b.role == RailRole.Departed) xBerth + TRACK_DEPARTED_OUT else lin(b.minutesToDock)
    val opacity = if (b.role == RailRole.Departed) TRACK_DEPARTED_OPACITY[minOf(1, b.minutesSinceDeparture ?: 0)] else 1.0
    return RailGlyph(b.sailingId, b.look.glyph(), bow, bow - TRACK_BOW_TO_CENTER, opacity, false)
}

/**
 * Positions and crowding at a panel width (spec §3.5): time only, never the mode.
 * Flow: docs/flows/track.md#fit-it-to-the-panel
 */
fun continuumLayout(
    rail: Rail,
    width: Double,
): RailLayout {
    val xBerth = width - TRACK_BERTH_INSET
    if (rail.mode == TrackMode.Rest || width < TRACK_MIN_WIDTH) return RailLayout(true, xBerth, TRACK_START_BOW, null, emptyList())
    val window = rail.windowMinutes.toDouble()

    fun lin(m: Int) = xBerth - minOf(m.toDouble(), window) / window * (xBerth - TRACK_START_BOW)
    val buoyX = rail.buoyMinutes?.let { minOf(lin(it) + TRACK_BUOY_FLOAT, xBerth - TRACK_BUOY_PIER_CLEARANCE) }
    val glyphs = rail.boats.map { glyphAt(it, ::lin, xBerth) }.toMutableList()
    val hulls = mutableListOf<Double>()
    val beads = mutableListOf<Double>()
    for (i in placeOrder(rail.boats, rail.windowMinutes)) {
        glyphs[i] = place(glyphs[i], rail.boats[i], rail.windowMinutes, hulls, beads)
    }
    // Your boat is the one exception, after the pass: always a hull in its own place, drawn over anything it overlaps.
    rail.boats.forEachIndexed { i, b ->
        if (b.role == RailRole.Primary) {
            val bow = lin(b.minutesToDock)
            glyphs[i] = RailGlyph(b.sailingId, GlyphLook.Solid, bow, bow - TRACK_BOW_TO_CENTER, 1.0, true)
        }
    }
    return RailLayout(false, xBerth, TRACK_START_BOW, buoyX, glyphs)
}

/** When a glyph the buoy crosses starts its look change, in seconds after the slide starts; null when it isn't crossed. */
fun continuumLookDelay(
    fromX: Double,
    toX: Double,
    bow: Double,
): Double? {
    val y = (bow - fromX) / (toX - fromX)
    val crossed = abs(toX - fromX) > CONTINUUM_SLIDE_MIN_POINTS && y > 0 && y < 1
    return if (crossed) maxOf(0.0, CONTINUUM_BUOY_SLIDE_SECONDS * acos(1 - 2 * y) / PI - CONTINUUM_LOOK_LEAD_SECONDS) else null
}

/** When the light hops from the old lit boat to the new one: at whichever's crossing, else the slide's midpoint; 0 with no slide. */
fun continuumLightHop(
    fromX: Double,
    toX: Double,
    oldBow: Double,
    newBow: Double,
): Double {
    if (abs(toX - fromX) <= CONTINUUM_SLIDE_MIN_POINTS) return 0.0
    return continuumLookDelay(fromX, toX, oldBow)
        ?: continuumLookDelay(fromX, toX, newBow)
        ?: (CONTINUUM_BUOY_SLIDE_SECONDS / 2 - CONTINUUM_LOOK_LEAD_SECONDS)
}
