// The timetable as a table (docs/design/components.md "Rows"): a row's cells,
// the day over the rows and the Likely boat cell's words.
package dev.whenboat.core.engine

import dev.whenboat.core.model.Sailing
import java.time.Instant
import java.util.Locale

/**
 * The heading over the rows that depart on one terminal-local date: `Today`,
 * `Tomorrow`, else `Mon Dec 14`. Pinned by service/fixtures/labels/cases.json
 * `tableDays`.
 * Flow: docs/flows/answer.md#set-the-rows-out-as-a-table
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
    /** The answer panel's button: `Likely boat: Argo`. */
    val line: String,
    /** Said in Live boats when that button's boat isn't in the live report. */
    val silent: String,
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
    val line = tr(lang, "boat.line", "name" to name)
    val silent = tr(lang, "boat.silent", "name" to name)
    if (people == null || bikes == null) return BoatLabel(name, null, null, tr(lang, "boat.spoken", "name" to name), line, silent)
    val (p, b) = people.toString() to bikes.toString()
    return BoatLabel(name, p, b, tr(lang, "boat.spokenCapacity", "name" to name, "people" to p, "bikes" to b), line, silent)
}

private val MV = Regex("^mv\\s+")

private fun boatKey(name: String): String = name.trim().lowercase(Locale.ROOT).replace(MV, "")

/**
 * Where the boat called [name] is in a live report's names, or null when it
 * isn't reporting. Pinned by service/fixtures/labels/cases.json `boatFinds`.
 *
 * Flow: docs/flows/live-boats.md#find-the-boat-from-the-answer
 */
fun findBoat(
    reports: List<String>,
    name: String,
): Int? = reports.indexOfFirst { boatKey(it) == boatKey(name) }.takeIf { it >= 0 }

/** The timetable's Arrives column: `5:45 PM`, and the day under it. */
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
): ArrivalCell? = arrivalAt(sailing, now, timeZone, lang)?.let { (t, day) -> ArrivalCell(fullTime(t, timeZone, clock, lang), day) }

/**
 * A row in the timetable's columns, whose times say which half of the day they
 * are in (`5:00 PM`, h24 `17:00`). [leave] is null (a dash) on a row that
 * doesn't say `leave 5:00`; [departs] is the timetable departure; [words] is the line under the times, the row's
 * words when they are neither the leave time nor the arrival.
 */
data class TableCells(
    val leave: String?,
    val departs: String,
    val words: String?,
    val arrives: ArrivalCell?,
)

/**
 * A [row] of the answer, its words and arrival set out in the timetable's
 * columns. Pinned by service/fixtures/labels/cases.json
 * `tableCells`.
 * Flow: docs/flows/answer.md#set-the-rows-out-as-a-table
 */
fun tableCells(
    row: RowStatus,
    sailing: Sailing,
    now: Instant,
    timeZone: String,
    clock: ClockFormat,
    lang: String = ENGLISH,
): TableCells {
    val time = clockTime(row.leaveBy, timeZone, clock)
    val leave = if (row.text == tr(lang, "row.leave", "time" to time)) fullTime(row.leaveBy, timeZone, clock, lang) else null
    val shown = arrivalLabel(sailing, now, timeZone, clock, lang = lang)?.text
    val says = shown != null && row.text == shown
    val arrives = says || (shown != null && row.arrival == shown)
    return TableCells(
        leave = leave,
        departs = fullTime(parseInstant(sailing.scheduledDeparture), timeZone, clock, lang),
        words = row.text.takeUnless { leave != null || says || it.isEmpty() },
        arrives = if (arrives) arrivalCell(sailing, now, timeZone, clock, lang) else null,
    )
}
