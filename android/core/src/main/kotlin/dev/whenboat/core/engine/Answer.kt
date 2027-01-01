// The leave-time engine. Pure: (board, now, plan) → Answer. No I/O, no clock.
// Rules: docs/domain/leave-time.md. Pinned by service/fixtures/scenarios.
// TypeScript (web/src/lib/engine) and Swift implement the same rules.
@file:Suppress("TooManyFunctions")

package dev.whenboat.core.engine

import dev.whenboat.core.model.DateStatus
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.Sailing
import dev.whenboat.core.model.SailingStatus
import java.time.Duration
import java.time.Instant

/** An estimate observed at most this long ago is fresh. Inclusive. */
const val FRESH_ESTIMATE_SECONDS = 600L

data class Plan(
    /** `T`: the rider's typed minutes to the terminal (a drive's include its parking). */
    val accessMinutes: Int,
    val marginMinutes: Int,
    /** `"work"`, `"home"`, or null while browsing. */
    val placeLabel: String? = null,
    /** A commute window's way of getting there; null while browsing and in Woodstock. */
    val mode: TravelMode? = null,
    /** The part of a drive's [accessMinutes] that is parking and the walk to the gate, or null. */
    val parkingMinutes: Int? = null,
    /** True for a commute window and a Woodstock dock time: minutes the rider set for a known origin. */
    val ownMinutes: Boolean = false,
    val accessTo: AccessTo = AccessTo.Terminal,
    /**
     * The from-terminal's boarding-line windows, or null. They add no
     * minutes: the footnote shows a note when the answer's sailing is in one
     * ([inLineWindow]), whatever the plan's mode.
     */
    val line: PlanLine? = null,
    /**
     * The commute model's travel side (docs/domain/commute-model.md section
     * 3): then [accessMinutes] is the usual time `T`, [marginMinutes] the
     * buffer, and the basis, the place word, the footnote and the gate come
     * from it. Null: every rule is as before.
     */
    val paced: PacedPlan? = null,
    /**
     * A fresh fix says FROM is out of the way's reach (travel-time.md "Too
     * far from here"): near departure the answer is the untimed one, and the
     * footnote says why ([planNow]). In memory only, never stored.
     */
    val tooFar: TooFar? = null,
    /**
     * Nobody knows how long the rider takes to get to the terminal
     * ([untimed]): the answer counts down to the boat and gives no leave
     * time. [untimedPlan] makes one: both minutes are 0, and nothing else in
     * the plan applies.
     */
    val untimed: Boolean = false,
    /**
     * Location is on and nothing says how long the rider takes ([unplaced]):
     * near departure the answer is the untimed one ([planNow]).
     */
    val unplaced: Boolean = false,
    /** Set by [planNow] on the untimed plan it answers a too-far or unplaced plan with. */
    val away: Away? = null,
    /**
     * The rider leaves from a place they set, not from where they are
     * (docs/domain/arrive-by.md): the headline names it (`Leave Home in 12
     * min`), or says `Leave in 12 min` when it has no name, never `here`.
     */
    val origin: Boolean = false,
)

/** Why [planNow] gives no leave time: [tooFar], or with null no estimate from here. */
data class Away(
    val tooFar: TooFar?,
)

/**
 * What a fresh fix says when FROM is out of the way's reach
 * ([straightFromHere]): the way (walk or bike), when the fix stops counting
 * (its observedAt + maxAge + 1 ms), and how the demo marks it.
 */
data class TooFar(
    val mode: TravelMode,
    val until: Instant,
    val demo: TravelDemo = TravelDemo(),
) {
    override fun toString(): String = "TooFar(redacted)"
}

/**
 * What the commute model decided for one answer, from [paceBasis], [atFrom]
 * and [usualMinutes]. The platform builds it; the engine only applies it. No
 * scenario fixture pins the whole: it is the conservative composition of the
 * pinned parts.
 */
data class PacedPlan(
    /** [paceBasis]'s minutes: what today's sailings use (a below-`T` one only inside the 90-minute horizon, [rowBasis]). */
    val basis: Int,
    /** [paceBasis]'s `fromBand`: the place word `here`, rule 2's wording. */
    val fromBand: Boolean,
    /** What [basis] is, for the footnote. */
    val travel: TravelBasis,
    /** The usual time, for the footnote of an answer that uses `T` (another day, beyond the horizon). */
    val usual: UsualTime,
    /** The basis is a drive's (a drive band, or the drive floor). The boarding line adds no minutes to it. */
    val drive: Boolean = false,
    /** The usual time is a drive's ([usualTakesLine]); no leave-by reads it. */
    val usualDrive: Boolean = drive,
    /** Standing at a terminal other than FROM: no reach classes. */
    val suppressReach: Boolean = false,
    /** At FROM's gate: the answer is `Departs in 8 min` while a boat leaves today. */
    val atFrom: Boolean = false,
    /** When the fix that put the rider at the gate stops being current: one of the answer's refresh instants. */
    val atUntil: Instant? = null,
) {
    override fun toString(): String = "PacedPlan(redacted)"
}

enum class EstimateKind { None, Fresh, Stale }

enum class AnswerState {
    Leave,
    LeaveNow,
    NoMoreToday,
    NoServiceToday,
    Expired,
    Unverified,

    /** The rider's time to the terminal isn't known: a countdown to the boat, no leave time ([planNow]). */
    Untimed,

    /** The next boats are suspended (docs/domain/suspensions.md): no countdown, no primary. */
    Suspended,
}

data class Evaluated(
    val sailing: Sailing,
    val scheduled: Instant,
    val predicted: Instant?,
    val estimate: EstimateKind,
    /** A fresh earlier estimate, else the timetable departure. */
    val effectiveDeparture: Instant,
    val leaveBy: Instant,
    /** A rider already walking may still make it until this instant. */
    val retainUntil: Instant,
    val usable: Boolean,
)

data class AnswerText(
    val headline: String,
    val detail: String,
    val next: String?,
    val notes: List<String>,
    val zoneNote: String?,
    /** The small line over the headline, only in state [AnswerState.Suspended]: `Shuttle service`. */
    val lead: String? = null,
)

data class Primary(
    val sailingId: String,
    val leaveBy: Instant,
    val secondsRemaining: Long,
    val sailing: Sailing,
)

data class NextOption(
    val sailingId: String,
    val leaveBy: Instant,
    val sailing: Sailing,
)

data class Missed(
    val sailingId: String,
    val sailing: Sailing,
)

/** A main-screen row's state, for its styling; the words are [RowStatus.text]. */
enum class RowKind {
    Leave,
    PastLeaveTime,
    Cancelled,
    SkipsStop,
    NoBoarding,
    NoDropOff,

    /** The operator's alert says service is suspended, or did and has gone (docs/domain/suspensions.md). */
    Suspended,
    MightMakeIt,
    CantMakeIt,
    Departed,

    /** No time to the terminal: the words are the arrival, `arrives 5:45`. */
    NoLeaveTime,

    /** The rider is at the terminal: the words are the arrival, `arrives 5:45`. */
    AtTerminal,
}

/**
 * A main-screen row's status for a sailing still in port: `leave 5:00` (heard
 * `leave by 5:00 PM`), `past leave time`, `cancelled`, `skips this stop`,
 * `no boarding here`, `no drop-off at Alameda Seaplane`, `suspended`, and with location
 * `leave now · might make it`, `can't walk there in time`.
 */
data class RowStatus(
    val sailingId: String,
    val kind: RowKind,
    val text: String,
    val spoken: String,
    /** The leave-by the row uses (the from-here basis for today's sailings while near); a departed row's departure. */
    val leaveBy: Instant,
    /** `arrives 5:45` ([arrivalLabel], row style); null on a row the rider can't take. Joined after [text] with ` · ` by layout. */
    val arrival: String? = null,
    /** `arrives at 5:45 PM`. */
    val arrivalSpoken: String? = null,
)

data class Answer(
    /** The board's IANA zone: every wall-clock value in the answer is rendered in it. */
    val timeZone: String,
    val state: AnswerState,
    val primary: Primary?,
    val next: NextOption?,
    val missed: Missed?,
    val estimate: EstimateKind,
    val text: AnswerText,
    /** Each instant a fresh estimate on the board stops being fresh (`predictionObservedAt + 601 s`): the answer can change there. */
    val estimateExpiries: List<Instant> = emptyList(),
    /**
     * When a boat still in port leaves; with location also the band's expiry while it shows in the text, each named
     * other way's expiry and leave-by, and the instant the typed answer comes near.
     */
    val hereChanges: List<Instant> = emptyList(),
    /** One status for each sailing still in port, in board order (how many a surface shows is layout). */
    val rows: List<RowStatus> = emptyList(),
    /** The boat you're on ([departedRow]): `departed · arrives 5:45` until its timetable arrival, else null. */
    val departed: RowStatus? = null,
    /** The departed row's timetable arrival, when it goes (a text change), else null. */
    val departedUntil: Instant? = null,
    /** The footnote's segments, with an [operator][FootnoteKind.Operator] placeholder for the platform's own. */
    val footnote: List<FootnoteSegment> = emptyList(),
    /** The one sentence screen readers hear ([spokenAnswer]). */
    val spoken: String = "",
    /** The commute model's `atTerminal` state: `Departs in 8 min`, rows with the arrival only, no leave-by. */
    val atTerminal: Boolean = false,
    /**
     * The commute model's travel basis, the one number the footnote names
     * (the journey line's leg is worded from it, so the two always agree);
     * null for a commute-era plan and at the gate.
     */
    val travel: TravelBasis? = null,
    /** The answer is about the sailing the rider picked, not the next boat (leave-time.md "A picked sailing"). */
    val picked: Boolean = false,
    /** No leave time because the rider is too far away ([Plan.tooFar] applied): what the too-far flag saves. */
    val tooFar: Boolean = false,
)

/** Whole seconds, rounded toward negative infinity ([Duration.getSeconds] floors). */
private val Duration.floorSeconds: Long get() = seconds

internal const val SECONDS_PER_MINUTE = 60L
internal const val MINUTES_PER_HOUR = 60L

/** Below this many seconds the headline is "Leave now". */
internal const val LEAVE_NOW_SECONDS = 60L

/** From three hours out the headline names a clock time instead of counting down. */
internal const val COUNTDOWN_LIMIT_MINUTES = 180L

private fun estimateOf(
    s: Sailing,
    predicted: Instant?,
    now: Instant,
): EstimateKind =
    when {
        predicted == null -> EstimateKind.None
        s.predictionObservedAt == null -> EstimateKind.Stale
        maxOf(0L, Duration.between(parseInstant(s.predictionObservedAt), now).floorSeconds) <= FRESH_ESTIMATE_SECONDS -> EstimateKind.Fresh
        else -> EstimateKind.Stale
    }

/**
 * One sailing's deadline with [accessMinutes] (today's typed `T` unless a
 * from-here basis applies) and the plan's margin.
 * Flow: docs/flows/answer.md#time-each-sailing
 */
fun evaluate(
    s: Sailing,
    now: Instant,
    plan: Plan,
    accessMinutes: Int = plan.accessMinutes,
): Evaluated {
    val scheduled = parseInstant(s.scheduledDeparture)
    val predicted = s.predictedDeparture?.let(::parseInstant)
    val estimate = estimateOf(s, predicted, now)
    val freshPrediction = predicted?.takeIf { estimate == EstimateKind.Fresh }
    val effective = if (freshPrediction != null && freshPrediction < scheduled) freshPrediction else scheduled
    val leaveBy = effective.minus(Duration.ofMinutes((accessMinutes + plan.marginMinutes).toLong()))
    val retainUntil = if (freshPrediction != null) maxOf(scheduled, freshPrediction) else scheduled
    val usable = s.runs && s.suspension == null
    return Evaluated(s, scheduled, predicted, estimate, effective, leaveBy, retainUntil, usable)
}

/** Whole seconds until leave-by, rounded down (toward "leave now"). */
fun secondsUntil(
    leaveBy: Instant,
    now: Instant,
): Long = Duration.between(now, leaveBy).floorSeconds

/**
 * The instant [s]'s estimate stops being fresh, `predictionObservedAt + 601 s`
 * (the first instant its age in whole seconds passes 600), or null when it
 * isn't fresh at [now].
 */
fun estimateExpiry(
    s: Sailing,
    now: Instant,
): Instant? {
    val predicted = s.predictedDeparture?.let(::parseInstant)
    if (estimateOf(s, predicted, now) != EstimateKind.Fresh) return null
    return s.predictionObservedAt?.let { parseInstant(it).plusSeconds(FRESH_ESTIMATE_SECONDS + 1) }
}

/** The order other ways are named in (`Walking, biking or driving`). */
private val WAY_ORDER = listOf(TravelMode.Walk, TravelMode.Bike, TravelMode.Drive)

internal val catchableOrder = compareBy<Evaluated>({ it.effectiveDeparture }, { it.scheduled }, { it.sailing.id })

/**
 * Catchable sailings in departure order: usable and leave-by at or after now.
 * Flow: docs/flows/answer.md#time-each-sailing
 */
fun catchable(
    board: DepartureBoard,
    now: Instant,
    plan: Plan,
): List<Evaluated> =
    board.sailings
        .map { evaluate(it, now, plan) }
        .filter { it.usable && it.leaveBy >= now }
        .sortedWith(catchableOrder)

/**
 * The headline (`Leave here in 12 min`, `Leave here in 1 hr 15 min`, `Leave now`,
 * `Leave at 6:50`) or, [spoken], in words (`Leave here in 12 minutes`, `Leave at
 * 6:50 AM`). For a [plan] that leaves from a place the rider set, `Leave Home in 12 min`.
 */
@Suppress("LongParameterList") // The countdown, the leave-by and how to write it, whether it is heard, and the plan's place.
internal fun headlineWords(
    seconds: Long,
    leaveBy: Instant,
    timeZone: String,
    clock: ClockFormat,
    lang: String,
    spoken: Boolean,
    plan: Plan? = null,
): String {
    if (seconds < LEAVE_NOW_SECONDS) return tr(lang, "answer.leaveNow")
    val place = plan?.placeLabel?.takeIf { plan.origin }
    val from =
        when {
            place != null -> "leavePlace"
            plan?.origin == true -> "leaveElsewhere"
            else -> "leave"
        }
    val k = "answer.${if (spoken) "spoken." else ""}$from"

    fun words(
        key: String,
        vararg params: Pair<String, Any>,
    ) = if (place != null) tr(lang, k + key, *params, "place" to place) else tr(lang, k + key, *params)
    val minutes = seconds / SECONDS_PER_MINUTE
    val h = minutes / MINUTES_PER_HOUR
    val m = minutes % MINUTES_PER_HOUR
    return when {
        minutes < MINUTES_PER_HOUR -> words("InMin", "n" to minutes)
        minutes < COUNTDOWN_LIMIT_MINUTES && m == 0L -> words("InHr", "h" to h)
        minutes < COUNTDOWN_LIMIT_MINUTES -> words("InHrMin", "h" to h, "m" to m)
        spoken -> tr(lang, "answer.leaveAt", "time" to fullTime(leaveBy, timeZone, clock, lang))
        else -> tr(lang, "answer.leaveAt", "time" to clockTime(leaveBy, timeZone, clock))
    }
}

/** Headline, detail and next line before notes and the zone note are added. */
internal data class Lines(
    val headline: String,
    val detail: String,
    val next: String?,
    val notes: List<String> = emptyList(),
    val missed: Evaluated? = null,
    val lead: String? = null,
)

/** With location, a sailing in port whose deadline has passed: tight (might make it) or cannot. */
internal enum class Reach { Tight, Cannot }

/**
 * The location side of one answer (docs/domain/travel-time.md "Engine
 * rules"): whether the typed answer is near departure, the hold in effect, the
 * basis today's sailings use, and the usable band. With [here] null every
 * sailing uses `T`, exactly as without location.
 */
internal class HereContext(
    board: DepartureBoard,
    val now: Instant,
    val plan: Plan,
    val here: Here?,
    /** The rider is at the from-terminal, for a plan without the commute model's own word on it ([gateAnswer]). */
    atTerminal: Boolean = false,
) {
    val tz = board.timeZone
    val today = localDate(now, tz)
    private val typedAll = board.sailings.map { evaluate(it, now, plan) }

    /** The typed plan's primary with `T`: it decides [near]. */
    val typedPrimary =
        typedAll
            .filter { it.usable && it.leaveBy >= now }
            .minWithOrNull(catchableOrder)

    /** Departs on the terminal-local date of now: the sailings a from-here basis may apply to. */
    fun departsToday(e: Evaluated) = localDate(e.effectiveDeparture, tz) == today

    /**
     * The rider is at the from-terminal and [e] departs today: it times from its departure, with nothing to get
     * there and no leave time, whatever boat the answer is about (commute-model.md "At the terminal").
     */
    fun atGate(e: Evaluated) = atFrom && departsToday(e)

    /** A boat of today: it departs today or runs on today's service (a boat after midnight on today's timetable). */
    fun ofToday(e: Evaluated) = departsToday(e) || e.sailing.serviceDate == today

    private val horizon = now.plus(Duration.ofMinutes(TravelTuning.HERE_HORIZON_MINUTES))

    /** The typed primary departs today within the 90-minute horizon, with or without location. */
    val typedNear = typedPrimary != null && departsToday(typedPrimary) && typedPrimary.effectiveDeparture <= horizon

    /** The typed primary departs today within the 90-minute horizon. */
    val near = here != null && typedNear

    /**
     * The hold whose key is this route's from-terminal, mode and `T`; any other
     * counts as none, and so does any hold while location isn't in use ([Here.notInUse]).
     */
    val held = here?.held?.takeIf { !here.notInUse && it.key == HoldKey(board.from.id, here.mode, plan.accessMinutes) }

    private val paced = plan.paced
    private val atFrom = atTerminal || paced?.atFrom == true

    /** Minutes today's sailings use: the hold while near, never below `T`; with the commute model, [PacedPlan.basis]. */
    val basis = paced?.basis ?: held?.takeIf { near }?.let { maxOf(plan.accessMinutes, it.basisMinutes) } ?: plan.accessMinutes

    /** The minutes one sailing uses: another day `T`; today the basis, a below-`T` one only inside the horizon. */
    private fun minutesFor(e: Evaluated) =
        if (departsToday(e)) rowBasis(basis, plan.accessMinutes, e.effectiveDeparture, now) else plan.accessMinutes

    /** The current band while usable. */
    val band = here?.band?.takeIf { bandUsable(it, here.mode, now) }

    /** Plainly at the route's other terminal: reach classes are suppressed. */
    val otherEnd =
        paced?.suppressReach == true ||
            (
                band != null &&
                    here?.other?.takeIf { bandUsable(it, here.mode, now) }?.let { it.hiMinutes < band.reachMinutes } == true
            )

    /** A sailing that uses the from-here basis (the detail then says `Leave here by`). */
    fun usesHere(e: Evaluated) =
        if (paced != null) paced.fromBand && departsToday(e) && minutesFor(e) == basis else basis > plan.accessMinutes && departsToday(e)

    /** Whether [e] uses the basis rather than `T` (the footnote then names the basis). */
    fun onBasis(e: Evaluated) = paced != null && departsToday(e) && minutesFor(e) == basis

    /** Every sailing on the board, in board order: today's on the basis (at the terminal, none), other days on `T`. */
    val all =
        if (atFrom) {
            val bare = plan.copy(accessMinutes = 0, marginMinutes = 0)
            typedAll.map { if (departsToday(it)) evaluate(it.sailing, now, bare) else it }
        } else if (paced != null) {
            // pace/cases.json `rowTravel`: the minutes each of today's rows uses.
            val source =
                when {
                    paced.fromBand -> BasisSource.Band
                    paced.travel is TravelBasis.DriveFloor -> BasisSource.DriveFloor
                    else -> BasisSource.Usual
                }
            val bandMode = if (paced.drive) TravelMode.Drive else TravelMode.Walk
            typedAll.map {
                val r =
                    rowTravel(departsToday(it), basis, plan.accessMinutes, source, bandMode, paced.usualDrive, it.effectiveDeparture, now)
                evaluate(it.sailing, now, plan, r.minutes)
            }
        } else {
            typedAll.map { if (usesHere(it)) evaluate(it.sailing, now, plan, basis) else it }
        }

    /** The held label: `from here` while its band is the current usable band, else `from where you were at 4:40`. */
    fun heldLabel(
        h: Held,
        clock: ClockFormat,
        lang: String = ENGLISH,
    ): Spoken {
        val from = if (band != null && h.band == band) null else h.band.observedAt
        return bandLabel(h.band.loMinutes, h.band.hiMinutes, h.key.mode, from, tz, clock, lang)
    }

    /**
     * A usable sailing of today ([ofToday]) in port whose deadline has passed, with a usable
     * band and not at the other end: `cannot` when a confident band's running
     * bound, counted from the fix, arrives after it leaves (plus 5 min on the
     * day's last boat), else `tight`.
     * Flow: docs/flows/time-to-terminal.md#say-whether-a-boat-can-be-reached
     */
    fun reach(e: Evaluated): Reach? {
        val b = band?.takeIf { !otherEnd }
        val passedInPort = e.usable && e.leaveBy < now && e.retainUntil > now
        if (b == null || !passedInPort || !ofToday(e)) return null
        // The last boat of its day to leave (none leaves after it, even one scheduled later) gets the slack.
        val later = all.any { it.usable && it.sailing.serviceDate == e.sailing.serviceDate && it.retainUntil > e.retainUntil }
        val slack = Duration.ofMinutes(if (later) 0 else TravelTuning.LAST_BOAT_SLACK_MINUTES)
        val arrives = b.observedAt.plus(Duration.ofMinutes(b.reachMinutes.toLong()))
        // At the from-terminal the boat is right there: never out of reach by the table.
        return if (!atFrom && b.confident && arrives > e.retainUntil.plus(slack)) Reach.Cannot else Reach.Tight
    }

    /**
     * The rider's other ways that would catch [e] with the buffer (leave-time.md
     * "A boat still in port"): each usable way whose minutes plus the margin
     * still leave from now, walk, bike, drive. None at a terminal.
     * Flow: docs/flows/answer.md#a-boat-still-in-port
     */
    fun catchingWays(e: Evaluated): List<OtherWay> {
        val h = here?.takeIf { !otherEnd && !atFrom } ?: return emptyList()
        return WAY_ORDER.mapNotNull { mode ->
            h.ways.firstOrNull { w ->
                w.mode == mode &&
                    w.mode != h.mode &&
                    !now.isAfter(w.observedAt.plus(TravelTuning.maxAge(mode))) &&
                    e.effectiveDeparture.minus(Duration.ofMinutes((w.minutes + plan.marginMinutes).toLong())) >= now
            }
        }
    }

    /** [reach] for [e]'s own row and its place on the track: null at the terminal, where a boat of today has none. */
    fun shownReach(e: Evaluated): Reach? = if (atGate(e)) null else reach(e)

    /** Whether any sailing in port shows a reach class. */
    val reachShown: Boolean by lazy { all.any { it.retainUntil > now && reach(it) != null } }

    /** The walk, drive or bike the cannot wording names (`Can't bike to …`, `can't bike there in time`). */
    val modeWord: String get() = if (here?.mode == TravelMode.Drive || here?.mode == TravelMode.Bike) here.mode.wire else "walk"
}

/**
 * One evaluation of a board at an instant; each answer state renders from it.
 * [time] renders a wall-clock time: the compact `5:20` on screen, or with its
 * day period (`5:20 PM`) for speech, where `10:35` alone is ambiguous.
 */
@Suppress("TooManyFunctions") // One function per answer state and per line.
internal class AnswerContext(
    val board: DepartureBoard,
    val now: Instant,
    val plan: Plan,
    val clock: ClockFormat,
    here: Here? = null,
    /** Renders times as heard ([fullTime] with its day period) instead of shown ([clockTime]). */
    val heard: Boolean = false,
    val lang: String = ENGLISH,
    /** The sailing the rider picked from the rows, or null ([computeAnswer]). */
    picked: String? = null,
    /** This is the `atTerminal` answer ([gateAnswer]). */
    atTerminal: Boolean = false,
) {
    private val atFrom = atTerminal || plan.paced?.atFrom == true
    val loc = HereContext(board, now, plan, here.takeUnless { plan.untimed }, atTerminal)
    val tz = board.timeZone
    val today = loc.today
    val all = loc.all

    /** Flow: docs/flows/answer.md#choose-the-boat */
    val options = all.filter { it.usable && it.leaveBy >= now }.sortedWith(catchableOrder)

    /**
     * Where the picked sailing is among [options], or -1.
     * Flow: docs/flows/answer.md#pick-a-later-boat
     */
    private val pickedAt = if (picked == null) -1 else options.indexOfFirst { it.sailing.id == picked }

    /**
     * A picked boat whose leave time has passed is still the answer's until it leaves, unless it's out of reach or
     * the rider is at the terminal.
     */
    val late =
        all.firstOrNull {
            !atFrom && it.sailing.id == picked && it.usable && it.leaveBy < now && it.retainUntil > now &&
                loc.reach(it) != Reach.Cannot
        }

    private val stopped = haltedBoats(loc, options.firstOrNull())

    /** The suspended boats the answer is about, instead of [primary]; never when the rider picked another boat. */
    val halted = if (pickedAt >= 0 || late != null) emptyList() else stopped
    private val choice = if (halted.isNotEmpty()) null else late ?: options.getOrNull(maxOf(pickedAt, 0))

    /** The rider's pick, when the answer without it would be another one. */
    val isPicked = late != null || pickedAt > 0 || (pickedAt == 0 && (!loc.ofToday(choice!!) || stopped.isNotEmpty()))
    val coverage = board.schedule.coverage

    /**
     * With no time to the terminal, the day's last boat held in port by a later estimate is the answer until it
     * leaves (the last of several).
     */
    val held =
        if (plan.untimed && halted.isEmpty() && stateFor(choice) == AnswerState.NoMoreToday) {
            all
                .filter { it.usable && it.leaveBy < now && it.retainUntil > now && loc.ofToday(it) }
                .maxWithOrNull(catchableOrder)
        } else {
            null
        }
    val primary = held ?: choice
    val second = if (held != null || halted.isNotEmpty()) null else options.getOrNull(if (late != null) 0 else maxOf(pickedAt, 0) + 1)

    fun t(at: Instant) = if (heard) fullTime(at, tz, clock, lang) else clockTime(at, tz, clock)

    /**
     * The state; a boat to leave for becomes [AnswerState.Untimed] when the plan has no time to the terminal.
     * Flow: docs/flows/answer.md#count-to-the-boat-when-there-is-no-time
     */
    fun state(): AnswerState {
        if (halted.isNotEmpty()) return AnswerState.Suspended
        val state = stateFor(choice)
        val forBoat = held != null || state == AnswerState.Leave || state == AnswerState.LeaveNow
        return if (plan.untimed && forBoat) AnswerState.Untimed else state
    }

    /** Flow: docs/flows/answer.md#decide-the-state */
    private fun stateFor(p: Evaluated?): AnswerState {
        val todayStatus = board.dates.firstOrNull { it.date == today }?.status ?: DateStatus.Unknown
        return when {
            p != null && (loc.ofToday(p) || isPicked) -> {
                if (secondsUntil(p.leaveBy, now) <
                    LEAVE_NOW_SECONDS
                ) {
                    AnswerState.LeaveNow
                } else {
                    AnswerState.Leave
                }
            }

            coverage == null -> {
                AnswerState.Unverified
            }

            todayStatus == DateStatus.NoService -> {
                AnswerState.NoServiceToday
            }

            todayStatus == DateStatus.Service -> {
                AnswerState.NoMoreToday
            }

            coverage.end <= today -> {
                AnswerState.Expired
            }

            else -> {
                AnswerState.Unverified
            }
        }
    }

    /** Which `Leave … by` the answer says: `Leave here by` from a location basis, `Leave work by`, or `Leave by` while browsing. */
    private fun who(p: Evaluated) =
        when {
            loc.usesHere(p) -> "leaveHereBy"
            plan.placeLabel != null -> "leavePlaceBy"
            else -> "leaveBy"
        }

    /**
     * `Leave work by 5:00 · 5:20 ferry` (the detail), or [spoken] the sentence
     * `Leave work by 5:00 PM for the 5:20 PM ferry`. A picked sailing of
     * another day: `For the 7:10 AM ferry tomorrow`. One past its leave time:
     * [lateLine]. Each ends with the boat's gate.
     */
    fun leaveLine(
        p: Evaluated,
        spoken: Boolean = false,
    ): String {
        val picked =
            when {
                late != null -> lateLine(late)
                else -> pickedDay(p)
            }
        if (picked != null) return gated(p, picked, spoken)
        val form = if (spoken) VehicleForm.THE_TIME else VehicleForm.TIME
        val params =
            listOfNotNull(
                "leave" to t(p.leaveBy),
                "ferry" to vehicle(lang, Noun.FERRY, form, t(p.scheduled)),
                plan.placeLabel?.let { "place" to it },
            ).toMap()
        return gated(p, trMap(lang, "answer.${if (spoken) "spoken." else "detail."}${who(p)}", params), spoken)
    }

    /** [text] about [e], ending with its gate; [spoken] with ` · ` as `, `. */
    private fun gated(
        e: Evaluated,
        text: String,
        spoken: Boolean = false,
    ): String = afterGate(text, e.sailing.gate, lang).let { if (spoken) said(lang, it) else it }

    /** `Might make the 5:20 ferry` within reach, else `Past your usual leave time for the 5:20 ferry`. */
    private fun lateLine(e: Evaluated): String =
        if (loc.reach(e) == Reach.Tight) {
            withEstimate(e, tr(lang, "answer.mightMake", "ferry" to vehicle(lang, Noun.FERRY, VehicleForm.THE_TIME, t(e.scheduled))))
        } else {
            missedNote(e)
        }

    /** The next boat that can be caught, when it is on [p]'s service date. */
    fun nextOption(p: Evaluated): Evaluated? = second?.takeIf { it.sailing.serviceDate == p.sailing.serviceDate }

    /**
     * The boat the line after [p] is about (leave-time.md "The day's last boat"): [nextOption], else the first usable
     * one of [p]'s service date that hasn't left and departs after it, which is past its own leave time. Null when [p]
     * is the last boat of the day.
     */
    fun following(p: Evaluated): Evaluated? =
        nextOption(p)
            ?: all
                .filter { it.usable && it.retainUntil > now && it.sailing.serviceDate == p.sailing.serviceDate }
                .filter { catchableOrder.compare(it, p) > 0 }
                .minWithOrNull(catchableOrder)

    /**
     * `Next option: leave 5:45`; `Then 12:30 ferry · arrives 12:55` when the boats that follow on the same service
     * date are all past their leave time; else `Last boat of the day`. [spoken] `Next option: leave at 5:45 PM`, `Then
     * the 12:30 AM ferry arrives at 12:55 AM`.
     */
    fun nextLine(
        p: Evaluated,
        spoken: Boolean = false,
    ): String {
        val option = nextOption(p)
        val then = if (option == null) gateNext(p) else null
        return when {
            option != null -> tr(lang, if (spoken) "answer.spoken.nextOption" else "answer.nextOption", "time" to t(option.leaveBy))
            then != null -> thenWords(then, lang, spoken, ::t).let { if (spoken) it.removeSuffix(tr(lang, "punct.sentenceEnd")) else it }
            else -> tr(lang, "answer.lastBoat")
        }
    }

    fun leave(p: Evaluated): Lines {
        val missed = if (isPicked) null else missed()
        val notes =
            cancellationNotes(p) +
                listOfNotNull(
                    missed?.let { missedNote(it) },
                    (late ?: missed)?.let { otherWayNote(it) },
                    // A pick past its leave time says its estimate in the detail.
                    if (late == null) estimateNote(p) else null,
                    coverageNote,
                )
        return Lines(
            headlineWords(secondsUntil(p.leaveBy, now), p.leaveBy, tz, clock, lang, spoken = false, plan = plan),
            leaveLine(p),
            nextLine(p),
            notes,
            missed,
        )
    }

    /**
     * The notes of the at-the-terminal answer, which never gives a leave time: no boat past its time, and no estimate
     * later or earlier than the timetable, as its headline counts to that one.
     * Flow: docs/flows/time-to-terminal.md#notice-the-rider-is-at-the-terminal
     */
    fun gateNotes(p: Evaluated): List<String> = cancellationNotes(p) + listOfNotNull(staleNote(p), coverageNote)

    /** 1. Cancellations and skipped stops between now and the answer (a picked sailing's rows say so themselves). */
    fun cancellationNotes(p: Evaluated): List<String> =
        all
            .filter { !isPicked && it.sailing.status != SailingStatus.Scheduled && it.scheduled > now && it.scheduled < p.scheduled }
            .map {
                if (it.sailing.status == SailingStatus.Cancelled) {
                    tr(lang, "ferry.cancelled", "time" to t(it.scheduled))
                } else {
                    tr(lang, "note.skips", "ferry" to vehicle(lang, Noun.FERRY, VehicleForm.TIME_SUBJECT, t(it.scheduled)))
                }
            }

    /**
     * 2. The outgoing sailing whose leave time has passed but which has not left.
     * Flow: docs/flows/answer.md#word-the-answer
     */
    fun missed(): Evaluated? = all.filter { it.usable && it.leaveBy < now && it.retainUntil > now }.maxByOrNull { it.leaveBy }

    /**
     * A boat still in port (leave-time.md): with no boat today on the plan's
     * minutes, the most recent one past its leave time that departs today or is
     * on today's service, even when a boat of tomorrow's has a later leave time.
     * Flow: docs/flows/answer.md#a-boat-still-in-port
     */
    fun chance(state: AnswerState): Evaluated? =
        if (state != AnswerState.NoMoreToday) {
            null
        } else {
            all
                .filter { it.usable && it.leaveBy < now && it.retainUntil > now }
                .filter(loc::ofToday)
                .maxByOrNull { it.leaveBy }
        }

    /** The other ways that would catch [m], beside a reach class only. */
    fun catchingWays(m: Evaluated?): List<OtherWay> = m?.takeIf { loc.reach(it) != null }?.let(loc::catchingWays).orEmpty()

    /** `Biking or driving could make the 7:30 ferry`, or null when no other way would. */
    fun otherWayNote(m: Evaluated): String? {
        val modes = catchingWays(m).map { it.mode.wire }.takeIf { it.isNotEmpty() } ?: return null
        val key = modes.first() + modes.drop(1).joinToString("") { w -> w.replaceFirstChar { it.uppercase() } }
        return withEstimate(m, tr(lang, "note.otherWay.$key", "ferry" to vehicle(lang, Noun.FERRY, VehicleForm.THE_TIME, t(m.scheduled))))
    }

    /** `text · est. 7:38` when a fresh estimate moved [e]. */
    private fun withEstimate(
        e: Evaluated,
        text: String,
    ): String =
        if (e.estimate == EstimateKind.Fresh && e.predicted != null && e.predicted != e.scheduled) {
            tr(lang, "note.estimated", "note" to text, "time" to t(e.predicted))
        } else {
            text
        }

    /** Whether [e] is the last boat of its day to leave: no usable boat on its service date leaves after it. */
    private fun lastOfDay(e: Evaluated) =
        all.none { it.usable && it.sailing.serviceDate == e.sailing.serviceDate && it.retainUntil > e.retainUntil }

    /** 3. The answer's own estimate. */
    private fun estimateNote(p: Evaluated): String? {
        val predicted = p.predicted ?: return null
        return when {
            p.estimate == EstimateKind.Fresh && predicted > p.scheduled -> {
                tr(lang, "note.estimateLater", "estimate" to t(predicted), "leave" to t(p.leaveBy))
            }

            p.estimate == EstimateKind.Fresh && predicted < p.scheduled -> {
                tr(lang, "note.estimateEarlier", "estimate" to t(predicted), "leave" to t(p.leaveBy))
            }

            else -> {
                staleNote(p)
            }
        }
    }

    /** `Estimate of 5:15 is 28 min old · using timetable`, or null for an estimate that is still used. */
    private fun staleNote(p: Evaluated): String? {
        val observed = p.sailing.predictionObservedAt
        if (p.estimate != EstimateKind.Stale || p.predicted == null || observed == null) return null
        val minutesOld = Duration.between(parseInstant(observed), now).toMinutes()
        return tr(lang, "note.estimateStale", "estimate" to t(p.predicted), "n" to minutesOld)
    }

    /** 4. Nobody knows which dates the timetable covers. */
    val coverageNote: String? get() = tr(lang, "note.coverageUnknown").takeIf { coverage == null }

    private fun nextDetail(p: Evaluated) =
        if (plan.untimed) {
            tr(lang, "untimed.next", "ferry" to dayParts(p, today, tz, clock, lang).first)
        } else {
            nextDetail(p, today, tz, clock, lang)
        }

    /** `For the 7:10 AM ferry tomorrow` for a picked sailing of another day, else null. */
    fun pickedDay(p: Evaluated): String? = if (isPicked && !loc.ofToday(p)) pickedDetail(p, today, tz, clock, lang) else null

    fun noBoats(state: AnswerState): Lines {
        val ahead = primary?.let(::nextDetail) ?: noBoatsAhead(board, today, lang)
        chance(state)?.let { return stillInPort(it, ahead) }
        val headline = tr(lang, if (state == AnswerState.NoMoreToday) "answer.noMoreToday" else "answer.noServiceToday")
        // Every usable boat today has left.
        val last = all.filter { it.sailing.serviceDate == today && it.usable }.maxByOrNull { it.scheduled }
        val next = if (state == AnswerState.NoMoreToday) last?.let { tr(lang, "answer.lastBoatWas", "time" to t(it.scheduled)) } else null
        return Lines(headline, ahead, next)
    }

    /**
     * A boat still in port (leave-time.md): no boat today on the plan's
     * minutes, but [c] hasn't left. `Leave now` when the rider might make it,
     * `Too late to walk` when a confident band says they can't, else `Past
     * your leave time`; then another way that would, or tomorrow and the last
     * boat. Never `No more boats today`.
     * Flow: docs/flows/answer.md#a-boat-still-in-port
     */
    private fun stillInPort(
        c: Evaluated,
        ahead: String,
    ): Lines {
        val reach = loc.reach(c)
        val ferry = vehicle(lang, Noun.FERRY, VehicleForm.THE_TIME, t(c.scheduled))
        val other = otherWayNote(c)
        val last = lastOfDay(c)
        return when {
            reach == Reach.Tight -> {
                val detail = withEstimate(c, tr(lang, if (last) "answer.mightMakeLast" else "answer.mightMake", "ferry" to ferry))
                Lines(tr(lang, "answer.leaveNow"), gated(c, detail), ahead, listOfNotNull(other), c)
            }

            else -> {
                val headline = if (reach == Reach.Cannot) tr(lang, "answer.tooLate.${loc.modeWord}") else tr(lang, "answer.pastLeave")
                when {
                    other != null -> {
                        Lines(headline, other, ahead, emptyList(), c)
                    }

                    last -> {
                        val leaves = withEstimate(c, tr(lang, "answer.lastBoatLeaves", "time" to t(c.scheduled)))
                        Lines(headline, ahead, leaves, emptyList(), c)
                    }

                    else -> {
                        Lines(headline, ahead, missedNote(c), emptyList(), c)
                    }
                }
            }
        }
    }

    /**
     * A last date that was carried forward from a weekly pattern was never in
     * the operator's feed: it isn't called "Verified" (leave-time.md, "Several operators").
     */
    fun expired(end: String): Lines {
        val last = addDays(end, -1)
        val carried =
            board.schedule.operators
                .orEmpty()
                .any { o -> o.carriedForwardFrom?.let { it <= last } ?: false }
        return Lines(
            tr(lang, "answer.expired"),
            tr(lang, if (carried) "answer.timetableEnded" else "answer.verifiedEnded", "date" to absoluteDate(last, lang)),
            tr(lang, "answer.checkOperator"),
        )
    }

    fun unverified() = Lines(tr(lang, "answer.unverified"), primary?.let(::nextDetail) ?: tr(lang, "answer.coverageUnknown"), null)

    /** Flow: docs/flows/answer.md#word-the-answer */
    fun lines(state: AnswerState): Lines =
        when (state) {
            AnswerState.Leave, AnswerState.LeaveNow -> leave(primary!!)
            AnswerState.NoMoreToday, AnswerState.NoServiceToday -> noBoats(state)
            AnswerState.Expired -> expired(board.schedule.coverage!!.end)
            AnswerState.Unverified -> unverified()
            AnswerState.Untimed -> untimedLines(primary!!)
            AnswerState.Suspended -> haltedLines()
        }
}

/**
 * The answer for [board] at [now]. [here] is the in-memory location state
 * (docs/domain/travel-time.md); with null every rule is as without location.
 * Surfaces that can't hold it (widgets, the tile, notifications) never pass it.
 * [picked] is the sailing the rider picked from the rows (leave-time.md "A
 * picked sailing"): the answer is about it while it can still be caught or
 * might be made, else about the next boat as without a pick.
 */
@Suppress("LongParameterList") // The board, the instant, the plan, how it is shown, and the rider's pick.
fun computeAnswer(
    board: DepartureBoard,
    now: Instant,
    plan: Plan,
    deviceTimeZone: String,
    clock: ClockFormat,
    zoneNamer: ZoneNamer = DefaultZoneNamer,
    here: Here? = null,
    lang: String = ENGLISH,
    picked: String? = null,
): Answer {
    if (plan.paced?.atFrom == true) gateAnswer(board, now, plan, deviceTimeZone, clock, zoneNamer, here, lang, picked)?.let { return it }
    val ctx = AnswerContext(board, now, planNow(board, now, plan), clock, here, lang = lang, picked = picked)
    val state = ctx.state()
    val lines = ctx.lines(state)
    val zoneNote = zoneNote(deviceTimeZone, board.timeZone, now, lang, zoneNamer)
    val primary = ctx.primary
    val second = ctx.second
    val footnote = ctx.footnote()
    val departed = departedRow(board, now, clock, lang)
    val answer =
        Answer(
            timeZone = board.timeZone,
            state = state,
            primary = primary?.let { Primary(it.sailing.id, it.leaveBy, secondsUntil(it.leaveBy, now), it.sailing) },
            next = second?.let { NextOption(it.sailing.id, it.leaveBy, it.sailing) },
            missed = lines.missed?.let { Missed(it.sailing.id, it.sailing) },
            estimate = primary?.estimate ?: EstimateKind.None,
            text = AnswerText(lines.headline, lines.detail, lines.next, lines.notes, zoneNote, lines.lead),
            estimateExpiries = board.sailings.mapNotNull { estimateExpiry(it, now) },
            hereChanges = ctx.hereChanges(footnote),
            rows = ctx.rows(),
            departed = departed,
            departedUntil =
                departed?.let { d ->
                    board.sailings
                        .firstOrNull { it.id == d.sailingId }
                        ?.scheduledArrival
                        ?.let(::parseInstant)
                },
            footnote = footnote.segments,
            // No leave time from here: the journey line keeps the distance to FROM, with no leg.
            travel = if (ctx.plan.away == null) footnote.basis else plan.paced?.let { TravelBasis.Usual(it.usual) },
            picked = ctx.isPicked,
            tooFar = ctx.plan.away?.tooFar != null,
        )
    return answer.copy(spoken = spokenAnswer(answer, board, plan, clock, now, here, lang))
}

/** `Times in Pacific Time` when the device is in another zone than the terminal, else null. */
internal fun zoneNote(
    deviceTimeZone: String,
    timeZone: String,
    now: Instant,
    lang: String,
    zoneNamer: ZoneNamer,
): String? = if (deviceTimeZone != timeZone) tr(lang, "answer.zoneNote", "zone" to zoneName(timeZone, now, lang, zoneNamer)) else null

/**
 * `Next: Mon 7:00 AM ferry · leave by 6:40 AM`: a sailing on another day.
 * Labelled by the terminal-local day it departs (not its service date), with
 * the day period in 12-hour time, and the leave-by day when that differs.
 */
internal fun nextDetail(
    p: Evaluated,
    today: String,
    timeZone: String,
    clock: ClockFormat,
    lang: String = ENGLISH,
): String {
    val (ferry, leave) = dayParts(p, today, timeZone, clock, lang)
    return tr(lang, "answer.nextDetail", "ferry" to ferry, "leave" to leave)
}

/**
 * `Show 5:20 ferry`: the panel's link to the boat [base] (the answer without
 * the rider's pick) is about, while [shown] is about another one. It says
 * today's when the shown boat leaves on another day. Null when there is no
 * other boat to leave for. Pinned by picked/cases.json `back`.
 * Flow: docs/flows/answer.md#go-back-from-a-picked-boat
 */
fun wayBack(
    shown: Answer,
    base: Answer,
    now: Instant,
    clock: ClockFormat,
    lang: String = ENGLISH,
): Spoken? {
    val from = shown.primary?.sailing
    val to = base.primary?.sailing?.takeIf { base.state in LEAVABLE && it.id != from?.id }
    if (from == null || to == null) return null
    val timeZone = base.timeZone
    val today = localDate(now, timeZone)
    val departure = parseInstant(to.scheduledDeparture)
    val otherDay = localDate(parseInstant(from.scheduledDeparture), timeZone) != today
    val key = if (otherDay && localDate(departure, timeZone) == today) "answer.showToday" else "answer.show"
    return Spoken(
        tr(lang, key, "time" to clockTime(departure, timeZone, clock)),
        tr(lang, key, "time" to fullTime(departure, timeZone, clock, lang)),
    )
}

/** The states about a boat of today's to leave for. */
private val LEAVABLE = setOf(AnswerState.Leave, AnswerState.LeaveNow, AnswerState.Untimed)

/**
 * `For the 7:10 AM ferry tomorrow`: a picked sailing of another day. The
 * headline already says when to leave, unless the leave-by is on another date
 * than the departure: `Mon 12:15 AM ferry · leave by tomorrow 11:55 PM`.
 */
private fun pickedDetail(
    p: Evaluated,
    today: String,
    timeZone: String,
    clock: ClockFormat,
    lang: String,
): String {
    val date = localDate(p.scheduled, timeZone)
    if (localDate(p.leaveBy, timeZone) == date) {
        val time = fullTime(p.scheduled, timeZone, clock, lang)
        return when (dayKind(date, today)) {
            DayKind.TOMORROW -> tr(lang, "answer.dayDetail.tomorrow", "time" to time)
            else -> tr(lang, "answer.dayDetail.on", "time" to time, "day" to dayLabel(date, today, lang))
        }
    }
    val (ferry, leave) = dayParts(p, today, timeZone, clock, lang)
    return tr(lang, "live.dayCaption", "ferry" to ferry.replaceFirstChar { it.uppercase() }, "leave" to leave)
}

private fun dayParts(
    p: Evaluated,
    today: String,
    timeZone: String,
    clock: ClockFormat,
    lang: String,
): Pair<String, String> {
    val depDay = localDate(p.scheduled, timeZone)
    val leaveDay = localDate(p.leaveBy, timeZone)
    return dayVehicle(Noun.FERRY, fullTime(p.scheduled, timeZone, clock, lang), depDay, today, lang) to
        dayTime(fullTime(p.leaveBy, timeZone, clock, lang), leaveDay.takeIf { it != depDay }, today, lang)
}

/**
 * With no catchable sailing ahead, count only verified dates (service or
 * noService) after [today], in order. "No boats" is never stretched over
 * dates without a verified timetable.
 * Flow: docs/flows/answer.md#word-the-answer
 */
fun noBoatsAhead(
    board: DepartureBoard,
    today: String,
    lang: String = ENGLISH,
): String {
    val after = board.dates.filter { it.date > today }.sortedBy { it.date }
    val verified = after.takeWhile { it.status == DateStatus.Service || it.status == DateStatus.NoService }
    return when {
        verified.isEmpty() -> tr(lang, "dateLine.unverifiedTomorrow")
        verified.size < after.size -> tr(lang, "answer.noVerifiedAfter", "date" to absoluteDate(verified.last().date, lang))
        verified.size == 1 -> tr(lang, "dateLine.noBoatsTomorrow")
        else -> tr(lang, "answer.noBoatsNextDays", "n" to verified.size)
    }
}

/** The next terminal-local midnight after [now]: "today" changes there. */
fun nextMidnight(
    now: Instant,
    timeZone: String,
): Instant = zonedInstant(addDays(localDate(now, timeZone), 1), 0, 0, timeZone)

private const val THREE_HOURS_SECONDS = COUNTDOWN_LIMIT_MINUTES * SECONDS_PER_MINUTE

/**
 * The next instant at which the answer's text can change without new data:
 * the earliest of the next terminal-local midnight (today/tomorrow labels and
 * the state flip there) and, with a primary sailing, the countdown's next
 * minute boundary (or the 3-hour boundary while the headline is absolute) in
 * leave states, or its leave-by + 1 ms otherwise; every instant a fresh
 * estimate on the board stops being fresh (an expiring earlier estimate can
 * make a boat catchable again); and with location the band's expiry while it
 * shows, or the instant the typed answer comes near; and the departed row's
 * timetable arrival, when it goes. Surfaces schedule exactly
 * one refresh here instead of polling. Pinned by `expect.nextChange`.
 * Flow: docs/flows/answer.md#wake-at-the-next-change
 */
fun nextTextChange(
    answer: Answer,
    now: Instant,
): Instant {
    val midnight = nextMidnight(now, answer.timeZone)
    val p = answer.primary
    val counting = answer.state == AnswerState.Leave || answer.state == AnswerState.LeaveNow || answer.state == AnswerState.Untimed
    val base =
        when {
            p == null -> midnight

            // A picked boat past its leave time has no countdown: `hereChanges` has the instant it leaves.
            p.secondsRemaining < 0 -> midnight

            !counting -> minOf(p.leaveBy.plusMillis(1), midnight)

            else -> minOf(countdownBoundary(p, now), midnight)
        }
    return (answer.estimateExpiries + answer.hereChanges + listOfNotNull(answer.departedUntil)).filter { it > now }.fold(base, ::minOf)
}

/**
 * The minute count drops one millisecond after `leaveBy − m·60 s`. From 3 h out
 * the headline is a clock time until it crosses the 3-hour mark.
 */
private fun countdownBoundary(
    p: Primary,
    now: Instant,
): Instant {
    val m = p.secondsRemaining / SECONDS_PER_MINUTE
    val before = if (m >= COUNTDOWN_LIMIT_MINUTES) THREE_HOURS_SECONDS else m * SECONDS_PER_MINUTE
    val boundary = p.leaveBy.minusSeconds(before).plusMillis(1)
    return if (boundary > now) boundary else now.plusSeconds(1)
}
