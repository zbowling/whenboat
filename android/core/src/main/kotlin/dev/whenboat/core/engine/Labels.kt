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
    lang: String = ENGLISH,
): String? {
    if (status == DateStatus.Service) return null
    val which =
        when (dayKind(date, today)) {
            DayKind.TODAY -> "Today"
            DayKind.TOMORROW -> "Tomorrow"
            else -> "On"
        }
    val what = if (status == DateStatus.NoService) "noBoats" else "unverified"
    val key = "dateLine.$what$which"
    return if (which == "On") tr(lang, key, "day" to dayLabel(date, today, lang)) else tr(lang, key)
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
    lang: String = ENGLISH,
): RouteLine {
    val names = mapOf("from" to from.shortName, "to" to to.shortName)
    return RouteLine(trMap(lang, "route.text", names), trMap(lang, "route.spoken", names))
}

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
    lang: String = ENGLISH,
): String {
    val date = localDate(departure, timeZone)
    val today = localDate(now, timeZone)
    val time = fullTime(departure, timeZone, clock, lang)
    return when (dayKind(date, today)) {
        DayKind.TODAY -> tr(lang, "alternative.today", "time" to time)
        DayKind.TOMORROW -> tr(lang, "alternative.tomorrow", "time" to time)
        else -> tr(lang, "alternative.on", "time" to time, "day" to dayLabel(date, today, lang))
    }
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
    lang: String = ENGLISH,
): String? {
    val today = localDate(now, timeZone)
    val departs = localDate(departure, timeZone)
    return if (departs == today) null else dayLabel(departs, today, lang)
}

/**
 * The heading over the rows that depart on one terminal-local date: `Today`,
 * `Tomorrow`, else `Mon Dec 14`. Pinned by service/fixtures/labels/cases.json
 * `tableDays`.
 */
fun tableDay(
    departure: Instant,
    now: Instant,
    timeZone: String,
    lang: String = ENGLISH,
): String {
    val date = localDate(departure, timeZone)
    return when (dayKind(date, localDate(now, timeZone))) {
        DayKind.TODAY -> tr(lang, "table.today")
        DayKind.TOMORROW -> tr(lang, "table.tomorrow")
        else -> absoluteDate(date, lang)
    }
}

/**
 * A likely boat as the timetable shows it and as it is heard ([spoken]:
 * `likely the Argo, up to 400 people and 50 bikes`). [people] and [bikes] are
 * the most it carries, as digits; null unless both are known.
 */
data class BoatLabel(
    val name: String,
    val people: String?,
    val bikes: String?,
    val spoken: String,
)

/**
 * The Likely boat cell's words. Always heard as `likely`: boats get swapped.
 * Pinned by service/fixtures/labels/cases.json `boats`.
 *
 * Flow: docs/flows/likely-boat.md#show-it-as-a-guess
 */
fun boatLabel(
    name: String,
    people: Int?,
    bikes: Int?,
    lang: String = ENGLISH,
): BoatLabel {
    if (people == null || bikes == null) return BoatLabel(name, null, null, tr(lang, "boat.spoken", "name" to name))
    val (p, b) = people.toString() to bikes.toString()
    return BoatLabel(name, p, b, tr(lang, "boat.spokenCapacity", "name" to name, "people" to p, "bikes" to b))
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
    lang: String = ENGLISH,
): ArrivalLabel? {
    val (t, day) = arrivalAt(sailing, now, timeZone, lang) ?: return null
    val key = (if (style == ArrivalStyle.Row) "row" else "line") + (if (day == null) "" else "Day")
    val withDay = if (day == null) emptyMap() else mapOf("day" to day)
    return ArrivalLabel(
        trMap(lang, "arrival.$key", withDay + ("time" to clockTime(t, timeZone, clock))),
        trMap(lang, "arrival.spoken.$key", withDay + ("time" to fullTime(t, timeZone, clock, lang))),
    )
}

/** The timetable's Arrives column: `5:45`, and the day under it. */
data class ArrivalCell(
    val time: String,
    val day: String?,
)

/** The same arrival as [arrivalLabel], its time and day apart. */
fun arrivalCell(
    sailing: Sailing,
    now: Instant,
    timeZone: String,
    clock: ClockFormat,
    lang: String = ENGLISH,
): ArrivalCell? = arrivalAt(sailing, now, timeZone, lang)?.let { (t, day) -> ArrivalCell(clockTime(t, timeZone, clock), day) }

/**
 * A row in the timetable's columns. [leave] is null (a dash) on a row that
 * doesn't say `leave 5:00`; [words] is the line under the times, the row's
 * words when they are neither the leave time nor the arrival.
 */
data class TableCells(
    val leave: String?,
    val words: String?,
    val arrives: ArrivalCell?,
)

/**
 * A row's [status] and [arrival], as the answer's rows give them, set out in
 * the timetable's columns. Pinned by service/fixtures/labels/cases.json
 * `tableCells`.
 */
fun tableCells(
    status: String,
    arrival: String?,
    leaveBy: Instant,
    sailing: Sailing,
    now: Instant,
    timeZone: String,
    clock: ClockFormat,
    lang: String = ENGLISH,
): TableCells {
    val time = clockTime(leaveBy, timeZone, clock)
    val leave = time.takeIf { status == tr(lang, "row.leave", "time" to time) }
    val shown = arrivalLabel(sailing, now, timeZone, clock, lang = lang)?.text
    val says = shown != null && status == shown
    val arrives = says || (shown != null && arrival == shown)
    return TableCells(
        leave = leave,
        words = status.takeUnless { leave != null || says || it.isEmpty() },
        arrives = if (arrives) arrivalCell(sailing, now, timeZone, clock, lang) else null,
    )
}

private fun arrivalAt(
    sailing: Sailing,
    now: Instant,
    timeZone: String,
    lang: String,
): Pair<Instant, String?>? {
    val rideable = sailing.status == SailingStatus.Scheduled && sailing.boarding != StopAccess.None && sailing.alighting != StopAccess.None
    val t = sailing.scheduledArrival?.let(::parseInstant)
    val departure = parseInstant(sailing.scheduledDeparture)
    if (!rideable || t == null || t <= departure) return null
    val date = localDate(t, timeZone)
    val today = localDate(now, timeZone)
    val day = if (date != localDate(departure, timeZone) && date != today) dayLabel(date, today, lang) else null
    return t to day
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
    lang: String = ENGLISH,
): String {
    if (synthetic) return tr(lang, "operator.demo")
    val sorted = names.sorted()
    val what = if (carriedForward) "operator.usual" else "operator.timetable"
    return when (sorted.size) {
        0 -> tr(lang, what)
        1 -> tr(lang, "${what}One", "name" to sorted[0])
        else -> tr(lang, "${what}Many", "names" to listOfWords(lang, sorted))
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
    lang: String = ENGLISH,
): List<String> =
    if (synthetic || operators == null || operators.size < 2) {
        emptyList()
    } else {
        operators.map {
            tr(lang, "operator.through", "name" to it.name, "date" to absoluteDate(addDays(it.coverage.end, -1), lang))
        }
    }

/**
 * The footnote's operator segment for a board: its operators' names (the
 * source's when it lists none), and `usual schedule` when [date] (the
 * answer's primary sailing's service date, or today) is carried forward.
 */
fun operatorLine(
    board: DepartureBoard,
    date: String,
    lang: String = ENGLISH,
): String =
    operatorWords(
        names = board.schedule.operators?.map { it.name } ?: listOf(board.schedule.source.name),
        synthetic = board.schedule.synthetic,
        carriedForward = board.dates.any { it.date == date && it.carriedForward == true },
        lang = lang,
    )
