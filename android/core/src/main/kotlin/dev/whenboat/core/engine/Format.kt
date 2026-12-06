// Display strings, built by hand (not with locale formatters) so every
// platform renders them identically. Pinned by the golden fixtures.
package dev.whenboat.core.engine

import java.time.Instant
import java.time.LocalDate

private val WEEKDAYS = listOf("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
private val MONTHS = listOf("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
private const val HALF_DAY = 12
private const val DAYS_PER_WEEK = 7L

private fun pad2(n: Int) = n.toString().padStart(2, '0')

private fun hour12(hour: Int) = if (hour % HALF_DAY == 0) HALF_DAY else hour % HALF_DAY

/** `5:20` / `17:20`: compact, no day period (main screen). */
fun clockTime(
    at: Instant,
    timeZone: String,
    clock: ClockFormat,
): String {
    val t = localDateTime(at, timeZone)
    return when (clock) {
        ClockFormat.H24 -> "${pad2(t.hour)}:${pad2(t.minute)}"
        ClockFormat.H12 -> "${hour12(t.hour)}:${pad2(t.minute)}"
    }
}

/** `5:20 PM` / `17:20`: with day period (notifications, confirmations). */
fun fullTime(
    at: Instant,
    timeZone: String,
    clock: ClockFormat,
): String {
    val t = localDateTime(at, timeZone)
    return when (clock) {
        ClockFormat.H24 -> "${pad2(t.hour)}:${pad2(t.minute)}"
        ClockFormat.H12 -> "${hour12(t.hour)}:${pad2(t.minute)} ${if (t.hour < HALF_DAY) "AM" else "PM"}"
    }
}

/** `today` / `tomorrow` / `Mon` (within a week) / `Mon Dec 14`. */
fun dayLabel(
    date: String,
    today: String,
): String {
    val diff = daysBetween(today, date)
    return when {
        diff == 0L -> "today"
        diff == 1L -> "tomorrow"
        diff in 2L..<DAYS_PER_WEEK -> WEEKDAYS[isoWeekday(date) - 1]
        else -> absoluteDate(date)
    }
}

/** `Sun Dec 6`. */
fun absoluteDate(date: String): String {
    val d = LocalDate.parse(date)
    return "${WEEKDAYS[d.dayOfWeek.value - 1]} ${MONTHS[d.monthValue - 1]} ${d.dayOfMonth}"
}

/** `Mon` for a date. */
fun weekdayShort(date: String): String = WEEKDAYS[isoWeekday(date) - 1]
