// One wording on every platform for a timetable date with nothing to list, for
// a sailing offered instead of another, and for the day of a row whose boat
// departs on another day. Pinned by service/fixtures/labels/cases.json
// (docs/domain/leave-time.md, "Timetable lines and alternatives").
package dev.whenboat.core.engine

import dev.whenboat.core.model.DateStatus
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.Sailing
import dev.whenboat.core.model.SailingStatus
import dev.whenboat.core.model.ScheduleOperator
import dev.whenboat.core.model.StopAccess
import dev.whenboat.core.model.TerminalRef
import java.time.Instant

/**
 * The one line under a timetable date that has nothing to list, from the
 * board's per-pair [status]: none for `service` (the rows speak),
 * `No boats today` / `No boats on Sat` for `noService`, and
 * `No verified timetable for tomorrow yet` for `notCovered` or `unknown`.
 * [today] is the terminal-local date of now.
 */
fun dateLine(
    date: String,
    status: DateStatus,
    today: String,
): String? {
    val day = dayLabel(date, today)
    val relative = day == "today" || day == "tomorrow"
    return when (status) {
        DateStatus.Service -> null
        DateStatus.NoService -> if (relative) "No boats $day" else "No boats on $day"
        DateStatus.NotCovered, DateStatus.Unknown -> "No verified timetable for $day yet"
    }
}

/** A route as shown (`San Francisco → Alameda Seaplane`) and heard (`San Francisco to Alameda Seaplane`). */
data class RouteLine(
    val text: String,
    val spoken: String,
)

/**
 * The route by the terminals' short names: the Live Activity's route and
 * Siri's (docs/domain/siri.md "The route"). Pinned by siri `routes`.
 */
fun routeLine(
    from: TerminalRef,
    to: TerminalRef,
): RouteLine = RouteLine("${from.shortName} → ${to.shortName}", "${from.shortName} to ${to.shortName}")

/**
 * `Use the 6:05 PM ferry`, `Use the 7:10 AM ferry tomorrow`, `… on Mon`,
 * `… on Mon Dec 14`: a sailing offered instead of one that was cancelled,
 * skipped, gone or too late. The day is the terminal-local date the boat
 * departs, relative to the terminal-local date of [now].
 */
fun alternativeLabel(
    departure: Instant,
    now: Instant,
    timeZone: String,
    clock: ClockFormat,
): String {
    val day = dayLabel(localDate(departure, timeZone), localDate(now, timeZone))
    val suffix =
        when (day) {
            "today" -> ""
            "tomorrow" -> " tomorrow"
            else -> " on $day"
        }
    return "Use the ${fullTime(departure, timeZone, clock)} ferry$suffix"
}

/**
 * The day under a main-screen row's time when its boat departs on another
 * terminal-local day than today (`tomorrow`, `Mon`, `Mon Dec 14`); null for
 * today. Labelled by the scheduled departure's date, never the service date,
 * so a GTFS 24:30 trip seen at 11:50 PM is `tomorrow`. Pinned by
 * service/fixtures/labels/cases.json `rowDays`.
 */
fun rowDay(
    departure: Instant,
    now: Instant,
    timeZone: String,
): String? {
    val today = localDate(now, timeZone)
    val departs = localDate(departure, timeZone)
    return if (departs == today) null else dayLabel(departs, today)
}

/** [Row]: `arrives 5:45` (a row, the timetable). [Line]: `Arrives 5:45` (a line of its own). */
enum class ArrivalStyle { Row, Line }

/** An arrival as shown (`arrives 5:45`) and as heard (`arrives at 5:45 PM`). */
data class ArrivalLabel(
    val text: String,
    val spoken: String,
)

/**
 * When the boat reaches the destination terminal, by the timetable
 * (docs/domain/commute-model.md section 4, "Arrival"): `arrives 5:45` (24 h
 * `arrives 17:45`), heard `arrives at 5:45 PM`; `Arrives 5:45` in line
 * [style]. A day word follows (`arrives 12:10 tomorrow`, `arrives 12:15 Wed`)
 * only when the arrival's terminal-local date differs from both the date it
 * leaves and today. Null for a sailing the rider can't ride to the
 * destination (cancelled, skipped, no boarding, no drop-off) and when the
 * timetable has no arrival after its departure (compared as instants: a
 * fall-back night's 01:50 PDT → 01:15 PST counts). Estimates never move it.
 * Pinned by service/fixtures/labels/cases.json `arrivals`.
 */
fun arrivalLabel(
    sailing: Sailing,
    now: Instant,
    timeZone: String,
    clock: ClockFormat,
    style: ArrivalStyle = ArrivalStyle.Row,
): ArrivalLabel? {
    val rideable = sailing.status == SailingStatus.Scheduled && sailing.boarding != StopAccess.None && sailing.alighting != StopAccess.None
    val t = sailing.scheduledArrival?.let(::parseInstant)
    val departure = parseInstant(sailing.scheduledDeparture)
    if (!rideable || t == null || t <= departure) return null
    val date = localDate(t, timeZone)
    val today = localDate(now, timeZone)
    val day = if (date != localDate(departure, timeZone) && date != today) " ${dayLabel(date, today)}" else ""
    val word = if (style == ArrivalStyle.Row) "arrives" else "Arrives"
    return ArrivalLabel("$word ${clockTime(t, timeZone, clock)}$day", "$word at ${fullTime(t, timeZone, clock)}$day")
}

/**
 * The footnote's operator words, heard as written (docs/domain/leave-time.md
 * "Several operators"): `Demo timetable` for synthetic data; else the names
 * sorted by code unit, `{A} timetable`, `{A} and {B} timetables`; `usual
 * schedule(s)` for a carried-forward date. Pinned by
 * service/fixtures/operators/cases.json `operatorWords`.
 */
fun operatorWords(
    names: List<String>,
    synthetic: Boolean,
    carriedForward: Boolean,
): String {
    if (synthetic) return "Demo timetable"
    val sorted = names.sorted()
    val what = if (carriedForward) "usual schedule" else "timetable"
    return when (sorted.size) {
        0 -> what.replaceFirstChar { it.uppercase() }
        1 -> "${sorted[0]} $what"
        else -> "${sorted.dropLast(1).joinToString(", ")} and ${sorted.last()} ${what}s"
    }
}

/**
 * Settings → About's line per operator, in the schedule's order: `Golden
 * Gate Ferry through Sun Jan 10` (the operator's own last date). Empty
 * unless the schedule is real data listing more than one operator: About
 * then keeps its single `verified through` line. Pinned by
 * operators/cases.json `operatorRanges`.
 */
fun operatorRanges(
    operators: List<ScheduleOperator>?,
    synthetic: Boolean,
): List<String> =
    if (synthetic || operators == null || operators.size < 2) {
        emptyList()
    } else {
        operators.map { "${it.name} through ${absoluteDate(addDays(it.coverage.end, -1))}" }
    }

/**
 * The footnote's operator segment for a board: its operators' names (the
 * source's when it lists none), and `usual schedule` when [date] (the
 * answer's primary sailing's service date, or today) is carried forward.
 */
fun operatorLine(
    board: DepartureBoard,
    date: String,
): String =
    operatorWords(
        names = board.schedule.operators?.map { it.name } ?: listOf(board.schedule.source.name),
        synthetic = board.schedule.synthetic,
        carriedForward = board.dates.any { it.date == date && it.carriedForward == true },
    )
