// The boat that gets a rider somewhere by a time they set
// (docs/domain/arrive-by.md). Pure: the board, the plan and the time in, the
// answer about that boat and the lines beside it out. Pinned by
// service/fixtures/arrive/cases.json; the web and Apple engines implement the
// same rules.
package dev.whenboat.core.engine

import dev.whenboat.core.model.DateStatus
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.TravelTable
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZonedDateTime

object ArriveTuning {
    /** Fewer minutes to spare than this is [ArriveKind.Tight]. */
    const val SPARE_MINUTES = 5L

    /** A day of boats starts at this hour, so last night's never count for this morning. */
    const val DAY_START_HOUR = 3

    /** A ride from the ferry: the wait to be picked up. */
    const val PICKUP_MINUTES = 5

    /** How exactly a pin places a door. */
    const val PIN_ACCURACY_METERS = 10.0

    /** A walk of up to this many minutes comes before a drive. */
    const val WALK_FIRST_MINUTES = 25
}

/** The time a rider set. On this device only. */
data class ArriveBy(
    /** When they want to be there. */
    val at: Instant,
    /** When they set it. */
    val setAt: Instant,
    /** From the ferry to where they're going; 0 for the terminal itself. */
    val afterMinutes: Int,
) {
    override fun toString(): String = "ArriveBy(redacted)"
}

enum class ArriveKind { Early, Tight, Late, None }

/** Why no boat gets there in time. */
enum class ArriveReason(
    val key: String,
) {
    Left("left"),
    TooLate("tooLate"),
    NoBoat("noBoat"),
    MayNotRun("mayNotRun"),
    NoTimetable("noTimetable"),
}

data class ArriveRow(
    val sailingId: String,
    val kind: ArriveKind,
    /** `6:42` */
    val time: String,
    /** `18 min early` */
    val diff: String,
    /** `There about 6:42 PM, 18 minutes early` */
    val spoken: String,
)

/** Shown when no boat gets there in time. */
data class ArriveProblem(
    val title: Spoken,
    val aboard: Spoken?,
    val soonest: Spoken?,
    /** The row under TO, over [soonest]: `Can't make 9:00`, or the usual words where a boat may still do it. */
    val row: Spoken,
)

data class Arrive(
    /** `Arrive by 9:00` */
    val by: Spoken,
    /** [ArriveKind.None]: no boat to talk about, so the answer is the one without a time. */
    val kind: ArriveKind,
    /** Why no boat gets there in time; null when one does. */
    val reason: ArriveReason?,
    val sailingId: String?,
    val thereAt: Instant?,
    /** `There about 8:52 · 8 min early` */
    val there: Spoken?,
    /** `Miss it and you're there about 9:17`; null when the very next boat isn't that day's or has no arrival time. */
    val next: Spoken?,
    val problem: ArriveProblem?,
    /** Every boat of that day still in port, in board order: the table. One without an entry in [rows] keeps its usual words. */
    val listed: List<String>,
    /** Those the answer could be about whose arrival is known. */
    val rows: List<ArriveRow>,
)

/** [computeArriving]'s answer, and the lines beside it ([arrive] is null once the time has come). */
data class Arriving(
    val answer: Answer,
    val arrive: Arrive?,
)

private data class Candidate(
    val e: Evaluated,
    /** On a whole minute, rounded up. */
    val there: Instant,
    /** Whole minutes before (or, negative, after) the time they set. */
    val spare: Long,
) {
    val id: String get() = e.sailing.id

    /** The last departure reported, however old the report: whether it was still in port when the rider set the time. */
    val lastReported: Instant get() = maxOf(e.scheduled, e.predicted ?: e.scheduled)

    val kind: ArriveKind
        get() =
            when {
                spare < 0 -> ArriveKind.Late
                spare < ArriveTuning.SPARE_MINUTES -> ArriveKind.Tight
                else -> ArriveKind.Early
            }
}

/**
 * When a boat gets the rider there: the timetable's arrival, later by a fresh
 * delay, plus the minutes after the ferry. Null without a timetable arrival.
 * Flow: docs/flows/arrive-by.md#work-out-when-each-boat-gets-there
 */
private fun thereAt(
    e: Evaluated,
    afterMinutes: Int,
): Instant? {
    val arrival = parseInstant(e.sailing.scheduledArrival ?: return null)
    val late = e.predicted?.takeIf { e.estimate == EstimateKind.Fresh }?.let { Duration.between(e.scheduled, it) }
    val there = arrival.plus(late?.takeIf { !it.isNegative } ?: Duration.ZERO).plus(Duration.ofMinutes(afterMinutes.toLong()))
    return Instant.ofEpochSecond(ceilDiv(there.toEpochMilli(), MILLIS_PER_MINUTE) * SECONDS_PER_MINUTE)
}

private const val MILLIS_PER_MINUTE = 60_000L
private const val MILLIS_PER_SECOND = 1_000L

/** The boats that count for a time: those leaving in the 24 hours from 3:00 AM before it. */
private class BoatDay(
    at: Instant,
    timeZone: String,
) {
    private val date = localDate(at, timeZone)
    val day = if (zonedInstant(date, ArriveTuning.DAY_START_HOUR, 0, timeZone) <= at) date else addDays(date, -1)
    private val start = zonedInstant(day, ArriveTuning.DAY_START_HOUR, 0, timeZone)
    private val end = zonedInstant(addDays(day, 1), ArriveTuning.DAY_START_HOUR, 0, timeZone)

    operator fun contains(departure: Instant): Boolean = departure >= start && departure < end
}

/** `8 min`, `1 hr 3 min`; heard `8 minutes`. */
private fun lengthOf(
    minutes: Long,
    lang: String,
    spoken: Boolean,
): String {
    val k = if (spoken) "arrive.spoken." else "arrive."
    val h = minutes / MINUTES_PER_HOUR
    val m = minutes % MINUTES_PER_HOUR
    return when {
        h == 0L -> tr(lang, "${k}min", "n" to m)
        m == 0L -> tr(lang, "${k}hr", "h" to h)
        else -> tr(lang, "${k}hrMin", "h" to h, "m" to m)
    }
}

/** `18 min early`, `3 min early, tight`, `just on time`, `17 min late`. */
@Suppress("ReturnCount") // On time, late, else early.
private fun diffOf(
    spare: Long,
    lang: String,
    spoken: Boolean,
): String {
    if (spare == 0L) return tr(lang, "arrive.onTime")
    val length = lengthOf(Math.abs(spare), lang, spoken)
    if (spare < 0) return tr(lang, "arrive.late", "length" to length)
    val diff = tr(lang, "arrive.early", "length" to length)
    return if (spare < ArriveTuning.SPARE_MINUTES) tr(lang, "arrive.tight", "diff" to diff) else diff
}

/**
 * `Arrive by 9:00 PM`, `Arrive by 8:00 AM tomorrow`; with [always], `Arrive by 9:00 PM today` too.
 * Flow: docs/flows/arrive-by.md#set-the-time
 */
@Suppress("LongParameterList") // The time, how it reads, and whether today is named.
fun arriveByLabel(
    at: Instant,
    now: Instant,
    timeZone: String,
    clock: ClockFormat,
    lang: String = ENGLISH,
    always: Boolean = false,
): Spoken = timeLabel("arrive.by", at, now, timeZone, clock, lang, always)

/** `Use 7:57 PM`, `Use 8:00 AM tomorrow`: the button for [useInstead]. */
fun useLabel(
    at: Instant,
    now: Instant,
    timeZone: String,
    clock: ClockFormat,
    lang: String = ENGLISH,
): Spoken = timeLabel("ends.useTime", at, now, timeZone, clock, lang)

/**
 * [key] with the time, or `keyDay` with its day too when it isn't today. A
 * time the rider sets always has its day period: 11:59 may be either.
 */
@Suppress("LongParameterList") // arriveByLabel's inputs, and the words.
private fun timeLabel(
    key: String,
    at: Instant,
    now: Instant,
    timeZone: String,
    clock: ClockFormat,
    lang: String,
    always: Boolean = false,
): Spoken {
    val today = localDate(now, timeZone)
    val date = localDate(at, timeZone)
    val time = fullTime(at, timeZone, clock, lang)
    val text =
        if (date == today && !always) {
            tr(lang, key, "time" to time)
        } else {
            tr(lang, "${key}Day", "time" to time, "day" to dayLabel(date, today, lang))
        }
    return Spoken(text, text)
}

/**
 * The next time the terminal's clock reads [hour]:[minute], after [now]: what
 * a rider means by a time with no date. A repeated hour counts both times.
 * Flow: docs/flows/arrive-by.md#set-the-time
 */
fun nextTimeOfDay(
    hour: Int,
    minute: Int,
    now: Instant,
    timeZone: String,
): Instant {
    val today = localDate(now, timeZone)
    return zonedInstant(today, hour, minute, timeZone).takeIf { it > now }
        ?: repeatedInstant(today, hour, minute, timeZone)?.takeIf { it > now }
        ?: zonedInstant(addDays(today, 1), hour, minute, timeZone)
}

/** The same time's second instant where the clocks go back over it (01:30 on that night), else null. */
private fun repeatedInstant(
    date: String,
    hour: Int,
    minute: Int,
    timeZone: String,
): Instant? {
    val first = ZonedDateTime.of(LocalDate.parse(date), LocalTime.of(hour, minute), zone(timeZone))
    return first
        .withLaterOffsetAtOverlap()
        .toInstant()
        .takeIf { it > first.toInstant() }
}

/** Two hours of − and + is more than any clock change. */
private const val STEPS_OVER_A_CHANGE = 8

/**
 * The time set after a tap on − or +: [minutes] along the clock's own reading,
 * at the next time it reads that. In the hour that repeats in autumn, the
 * second of the two where the first isn't earlier for −, or later for +. A
 * reading a clock change skips is stepped over. Null when neither is.
 * Flow: docs/flows/arrive-by.md#set-the-time
 */
fun stepTime(
    at: Instant,
    minutes: Int,
    now: Instant,
    timeZone: String,
): Instant? {
    val clock = at.atZone(zone(timeZone)).toLocalTime()
    val first =
        (1..STEPS_OVER_A_CHANGE).firstNotNullOfOrNull { i ->
            val wall = clock.plusMinutes(minutes.toLong() * i)
            nextTimeOfDay(wall.hour, wall.minute, now, timeZone).takeIf {
                val read = it.atZone(zone(timeZone))
                read.hour == wall.hour && read.minute == wall.minute
            }
        } ?: return null
    val read = first.atZone(zone(timeZone))
    val second = repeatedInstant(read.toLocalDate().toString(), read.hour, read.minute, timeZone)
    return listOfNotNull(first, second).firstOrNull { if (minutes < 0) it < at else it > at }
}

/**
 * The way a place starts on, from the minutes each way takes: a walk of up to
 * 25 minutes, else a drive, else a longer walk, else a bike ride. Null when no
 * way has a time.
 */
fun likelyWay(
    walk: Int?,
    bike: Int?,
    drive: Int?,
): GettingThere? =
    when {
        walk != null && walk <= ArriveTuning.WALK_FIRST_MINUTES -> GettingThere.Walk
        drive != null -> GettingThere.Drive
        walk != null -> GettingThere.Walk
        bike != null -> GettingThere.Bike
        else -> null
    }

/** The latest boat to leave; of two that leave together, the one that gets there first. */
private fun List<Candidate>.latest(): Candidate? =
    maxWithOrNull(
        compareBy<Candidate> {
            it.e.effectiveDeparture
        }.thenByDescending { it.there },
    )

/** The boats of the time's day, sorted into what the rider can still do. */
private class Boats(
    val all: List<Candidate>,
    now: Instant,
    atFrom: Boolean,
    cannot: Set<String>,
) {
    val usable = all.filter { it.e.usable }
    private val catchable = usable.filter { it.e.leaveBy >= now }

    /**
     * Past its leave time, still in port, and not known to be out of reach.
     * None at the terminal: the answer there is always a boat whose own time
     * is ahead.
     */
    private val might = usable.filter { !atFrom && it.e.leaveBy < now && it.e.retainUntil > now && it.id !in cannot }

    /** Flow: docs/flows/arrive-by.md#choose-the-boat-for-the-time */
    val inTime =
        catchable.filter { it.spare >= ArriveTuning.SPARE_MINUTES }.latest()
            ?: catchable.filter { it.spare >= 0 }.latest()
            ?: might.filter { it.spare >= 0 }.latest()
    val soonest = catchable.minByOrNull { it.there }
    val chosen = inTime ?: soonest
    val shown = usable.filter { it in catchable || it in might }

    operator fun get(id: String?) = all.firstOrNull { it.id == id }
}

/** Writes the lines, on screen and as heard. */
private class ArriveWords(
    private val tz: String,
    private val clock: ClockFormat,
    private val lang: String,
) {
    /** A line on screen, and as it is heard: times with their day period, ` · ` as a comma. */
    fun both(words: (t: (Instant) -> String, spoken: Boolean) -> String): Spoken =
        Spoken(
            words({ clockTime(it, tz, clock) }, false),
            said(lang, words({ fullTime(it, tz, clock, lang) }, true)),
        )

    fun line(
        key: String,
        at: Instant,
    ) = both { t, _ -> tr(lang, key, "time" to t(at)) }

    /** A line with the time the rider set, which always has its day period. */
    fun own(
        key: String,
        at: Instant,
    ) = tr(lang, key, "time" to fullTime(at, tz, clock, lang)).let { Spoken(it, it) }

    /** `Arrive by 9:00 PM`, `Can't make 8:00 AM tomorrow`. */
    fun label(
        key: String,
        at: Instant,
        now: Instant,
    ) = timeLabel(key, at, now, tz, clock, lang)

    /** `There about 8:52 · 8 min early`, `Soonest is about 7:57, 12 min late`. */
    fun about(
        key: String,
        b: Candidate,
    ) = both { t, spoken -> tr(lang, key, "time" to t(b.there), "diff" to diffOf(b.spare, lang, spoken)) }

    /**
     * What the boat after [subject] means for the time.
     * Flow: docs/flows/arrive-by.md#word-the-lines
     */
    fun next(
        subject: Candidate,
        after: Candidate,
    ): Spoken {
        fun boat(
            key: String,
            form: VehicleForm,
        ) = both { t, _ -> tr(lang, key, "ferry" to vehicle(lang, Noun.FERRY, form, t(after.e.scheduled)), "time" to t(after.there)) }
        return when {
            subject.spare >= 0 && after.kind == ArriveKind.Late -> line("arrive.miss", after.there)
            after.kind == ArriveKind.Tight -> boat("arrive.nextTight", VehicleForm.THE_TIME_START)
            else -> boat("arrive.then", VehicleForm.THE_TIME)
        }
    }

    fun row(b: Candidate) =
        ArriveRow(b.id, b.kind, fullTime(b.there, tz, clock, lang), diffOf(b.spare, lang, false), about("arrive.there", b).spoken)
}

/**
 * Why no boat gets there in time, and the boat that left which the rider may be on.
 * Flow: docs/flows/arrive-by.md#say-when-it-cant-be-done
 */
private fun whyNot(
    boats: Boats,
    board: DepartureBoard,
    day: String,
    arriveBy: ArriveBy,
    now: Instant,
): Pair<ArriveReason, Candidate?> {
    val last = boats.usable.filter { it.spare >= 0 }.latest()
    val covered = board.dates.firstOrNull { it.date == day }?.status in setOf(DateStatus.Service, DateStatus.NoService)
    return when {
        boats.all.any { it.e.sailing.suspension != null && it.spare >= 0 && it.e.retainUntil > now } -> ArriveReason.MayNotRun to null
        last != null && last.e.retainUntil <= now && last.lastReported > arriveBy.setAt -> ArriveReason.Left to last
        last != null -> ArriveReason.TooLate to null
        boats.chosen == null && !covered -> ArriveReason.NoTimetable to null
        else -> ArriveReason.NoBoat to null
    }
}

/**
 * The answer about the boat that gets the rider there by [arriveBy], and the
 * lines beside it. Once that time comes [Arriving.arrive] is null and the
 * answer is [computeAnswer]'s own. [picked] is a boat the rider tapped: the
 * answer stays about it, and the lines say when it gets them there.
 */
@Suppress("LongParameterList") // computeAnswer's inputs, and the time.
fun computeArriving(
    board: DepartureBoard,
    now: Instant,
    plan: Plan,
    arriveBy: ArriveBy,
    deviceTimeZone: String,
    clock: ClockFormat,
    zoneNamer: ZoneNamer = DefaultZoneNamer,
    here: Here? = null,
    lang: String = ENGLISH,
    picked: String? = null,
): Arriving {
    fun answer(id: String?) = computeAnswer(board, now, plan, deviceTimeZone, clock, zoneNamer, here, lang, id)
    val base = answer(null)
    val tapped = picked?.let(::answer)
    if (arriveBy.at <= now) return Arriving(tapped ?: base, null)

    val tz = board.timeZone
    val atFrom = plan.paced?.atFrom == true
    val day = BoatDay(arriveBy.at, tz)
    val ofDay = timed(board, now, plan, here, base.atTerminal).filter { it.scheduled in day }
    val boats =
        Boats(
            ofDay.mapNotNull { candidate(it, arriveBy) },
            now,
            atFrom,
            base.outOfReach(),
        )

    val kept = tapped?.takeIf { it.keeps(picked, atFrom, now) }
    val shown = kept ?: boats.chosen?.let { answer(it.id) } ?: base
    val subject = if (kept != null) boats[picked] else boats.chosen
    val words = ArriveWords(tz, clock, lang)
    val why = if (boats.inTime == null) whyNot(boats, board, day.day, arriveBy, now) else null
    return Arriving(
        shown,
        Arrive(
            by = arriveByLabel(arriveBy.at, now, tz, clock, lang),
            kind = subject?.kind ?: ArriveKind.None,
            reason = why?.first,
            sailingId = subject?.id,
            thereAt = subject?.there,
            there = subject?.let { words.about("arrive.there", it) },
            next = subject?.let { s -> boats[shown.next?.sailingId]?.let { words.next(s, it) } },
            problem = why?.let { (reason, gone) -> problemOf(words, reason, gone, boats.soonest, arriveBy.at, now) },
            // Flow: docs/flows/arrive-by.md#list-when-each-boat-gets-there
            listed = ofDay.filter { it.retainUntil > now }.map { it.sailing.id },
            rows = boats.shown.map(words::row),
        ),
    )
}

/** The boats the rider can't reach in time. */
private fun Answer.outOfReach(): Set<String> = rows.filter { it.kind == RowKind.CantMakeIt }.map { it.sailingId }.toSet()

/** The answer is about the tapped boat. At the terminal one past its leave time doesn't come back. */
private fun Answer.keeps(
    picked: String,
    atFrom: Boolean,
    now: Instant,
): Boolean = primary?.let { it.sailingId == picked && !(atFrom && it.leaveBy < now) } == true

/** A boat with the time it gets the rider there; null when its arrival isn't known. */
private fun candidate(
    e: Evaluated,
    by: ArriveBy,
): Candidate? = thereAt(e, by.afterMinutes)?.let { Candidate(e, it, Duration.between(it, by.at).toMinutesFloor()) }

/** Why the time can't be met, the boat that would have, and the soonest there is. */
@Suppress("LongParameterList") // The reason, two boats and two instants.
private fun problemOf(
    words: ArriveWords,
    reason: ArriveReason,
    gone: Candidate?,
    soonest: Candidate?,
    at: Instant,
    now: Instant,
) = ArriveProblem(
    title = words.own("arrive.${reason.key}", at),
    aboard = gone?.takeIf { it.there > now }?.let { words.line("arrive.aboard", it.there) },
    soonest = soonest?.let { words.about("arrive.soonest", it) },
    row = words.label(if (reason == ArriveReason.TooLate || reason == ArriveReason.NoBoat) "arrive.cant" else "arrive.by", at, now),
)

private const val SECONDS_PER_HOUR = 3_600L
private const val HOURS_AHEAD = 24L

/**
 * The time a new setting starts at: the first full hour at least an hour away
 * that a boat gets the rider there by, among the next 24; with none, the
 * first full hour.
 * Flow: docs/flows/arrive-by.md#set-the-time
 */
@Suppress("LongParameterList") // computeAnswer's inputs, and the minutes after the ferry.
fun firstTime(
    board: DepartureBoard,
    now: Instant,
    plan: Plan,
    afterMinutes: Int,
    deviceTimeZone: String,
    here: Here? = null,
): Instant = timeABoatMakes(board, now, plan, afterMinutes, deviceTimeZone, here) ?: hourAhead(now, 0)

/** The full hour at least an hour away, and [more] after it. */
private fun hourAhead(
    now: Instant,
    more: Long,
): Instant = Instant.ofEpochSecond((ceilDiv(now.toEpochMilli(), SECONDS_PER_HOUR * MILLIS_PER_SECOND) + 1 + more) * SECONDS_PER_HOUR)

@Suppress("LongParameterList") // firstTime's inputs.
private fun timeABoatMakes(
    board: DepartureBoard,
    now: Instant,
    plan: Plan,
    afterMinutes: Int,
    deviceTimeZone: String,
    here: Here?,
): Instant? =
    (0 until HOURS_AHEAD).map { hourAhead(now, it) }.firstOrNull { at ->
        val arriveBy = ArriveBy(at, now, afterMinutes)
        computeArriving(board, now, plan, arriveBy, deviceTimeZone, ClockFormat.H12, here = here).arrive?.reason == null
    }

/**
 * The time offered when the rider's can't be met: the soonest arrival, or
 * with no boat left to take the time a new setting would start at. Null when
 * it can be met, when no other can either, and when its day has no timetable.
 * Flow: docs/flows/arrive-by.md#say-when-it-cant-be-done
 */
@Suppress("LongParameterList") // computeAnswer's inputs, and the time.
fun useInstead(
    board: DepartureBoard,
    now: Instant,
    plan: Plan,
    arriveBy: ArriveBy,
    deviceTimeZone: String,
    here: Here? = null,
): Instant? {
    val arrive = computeArriving(board, now, plan, arriveBy, deviceTimeZone, ClockFormat.H12, here = here).arrive
    return when {
        arrive?.reason == null || arrive.reason == ArriveReason.NoTimetable -> null
        arrive.problem?.soonest != null -> arrive.thereAt
        else -> timeABoatMakes(board, now, plan, arriveBy.afterMinutes, deviceTimeZone, here)
    }
}

/** Every sailing, in board order, with the leave-by the answer uses: at the gate, today's are the departures themselves. */
private fun timed(
    board: DepartureBoard,
    now: Instant,
    asked: Plan,
    here: Here?,
    atGate: Boolean,
): List<Evaluated> {
    val plan = planNow(board, now, asked)
    val loc = HereContext(board, now, plan, here.takeUnless { plan.untimed })
    val bare = plan.copy(accessMinutes = 0, marginMinutes = 0)
    return loc.all.map { if (atGate && loc.departsToday(it)) evaluate(it.sailing, now, bare) else it }
}

private fun Duration.toMinutesFloor(): Long = floorDiv(toMillis(), MILLIS_PER_MINUTE)

/** [placeMinutes]' answer: the minutes, or why the table gives none. */
sealed interface PlaceMinutes {
    data class Found(
        val minutes: Int,
    ) : PlaceMinutes

    data class Off(
        val reason: OffReason,
    ) : PlaceMinutes
}

/** Which side of the ferry a place is on. */
enum class PlaceLeg { To, After }

/**
 * Minutes between a place the rider set and a terminal, from the travel table
 * alone: [PlaceLeg.To] the ferry, or [PlaceLeg.After] it. The table is built
 * toward the terminal and reads the same both ways. A drive after the ferry
 * is a ride, so it has a wait to be picked up instead of parking. [parking]
 * is the rider's own parking minutes, or null for the table's.
 * Flow: docs/flows/arrive-by.md#time-a-place
 */
@Suppress("LongParameterList", "ReturnCount") // travelBand's inputs, the side of the ferry and the pace; no table, else the minutes.
fun placeMinutes(
    table: TravelTable?,
    terminal: String,
    mode: TravelMode,
    latE6: Long,
    lonE6: Long,
    leg: PlaceLeg,
    pace: String?,
    parking: Int?,
): PlaceMinutes {
    val ride = leg == PlaceLeg.After && mode == TravelMode.Drive
    val fix = Fix(latE6, lonE6, ArriveTuning.PIN_ACCURACY_METERS, null, Instant.EPOCH)
    val park = if (ride) 0 else parking
    val band =
        when (val found = travelBand(table, terminal, mode, fix, Instant.EPOCH, park, null)) {
            is TravelLookup.Off -> return PlaceMinutes.Off(found.reason)
            is TravelLookup.Found -> paceBand(table, terminal, mode, fix, park, null, found.band)
        } ?: return PlaceMinutes.Off(OffReason.NoTable)
    // A pin doesn't move, so it needs no allowance for an old fix.
    val approach = table?.terminals?.get(terminal)?.approachDelayMinutes ?: 0
    val change = -TravelTuning.AGE_PAD_MINUTES + if (ride) ArriveTuning.PICKUP_MINUTES - approach else 0
    return PlaceMinutes.Found(maxOf(1, pacedMinutes(PaceEstimate(band.hiMinutes + change, band.floorMinutes + change), pace)))
}
