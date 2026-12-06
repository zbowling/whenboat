// One wording on every platform for a timetable date with nothing to list, for
// a sailing offered instead of another, and for the day of a row whose boat
// departs on another day. Pinned by service/fixtures/labels/cases.json
// (docs/domain/leave-time.md, "Timetable lines and alternatives").
package dev.whenboat.core.engine

import dev.whenboat.core.model.DateStatus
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
