// Display strings, built by hand from the engine catalog (not with locale
// formatters) so every platform renders them identically. Pinned by the golden fixtures.
// Rules: docs/localization.md.
package dev.whenboat.core.engine

import java.time.Instant
import java.time.LocalDate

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

/** `5:20 PM` / `17:20`: with day period (notifications, confirmations); `下午5:20`, `5:20 p. m.` from the catalog. */
fun fullTime(
    at: Instant,
    timeZone: String,
    clock: ClockFormat,
    lang: String = ENGLISH,
): String {
    val t = localDateTime(at, timeZone)
    return when (clock) {
        ClockFormat.H24 -> {
            "${pad2(t.hour)}:${pad2(t.minute)}"
        }

        ClockFormat.H12 -> {
            tr(
                lang,
                "time.withPeriod",
                "time" to "${hour12(t.hour)}:${pad2(t.minute)}",
                "period" to tr(lang, if (t.hour < HALF_DAY) "time.am" else "time.pm"),
            )
        }
    }
}

/** Which kind of day label a date gets, relative to `today`. */
enum class DayKind { TODAY, TOMORROW, WEEKDAY, DATE }

fun dayKind(
    date: String,
    today: String,
): DayKind {
    val diff = daysBetween(today, date)
    return when {
        diff == 0L -> DayKind.TODAY
        diff == 1L -> DayKind.TOMORROW
        diff in 2L..<DAYS_PER_WEEK -> DayKind.WEEKDAY
        else -> DayKind.DATE
    }
}

/** `today` / `tomorrow` / `Mon` (within a week) / `Mon Dec 14`. */
fun dayLabel(
    date: String,
    today: String,
    lang: String = ENGLISH,
): String =
    when (dayKind(date, today)) {
        DayKind.TODAY -> tr(lang, "day.today")
        DayKind.TOMORROW -> tr(lang, "day.tomorrow")
        DayKind.WEEKDAY -> weekdayShort(date, lang)
        DayKind.DATE -> absoluteDate(date, lang)
    }

/** `Sun Dec 6`. */
fun absoluteDate(
    date: String,
    lang: String = ENGLISH,
): String {
    val d = LocalDate.parse(date)
    return tr(
        lang,
        "date.absolute",
        "weekday" to tr(lang, "weekday.${d.dayOfWeek.value}"),
        "month" to tr(lang, "month.${d.monthValue}"),
        "day" to d.dayOfMonth,
    )
}

/** `Mon` for a date. */
fun weekdayShort(
    date: String,
    lang: String = ENGLISH,
): String = tr(lang, "weekday.${isoWeekday(date)}")

/**
 * A time with the day it falls on, when that isn't the day already named:
 * `5:20` (`same`), `tomorrow 5:20`, `Mon 5:20`; Spanish carries its `a las`
 * here. [date] is a dayLabel's date, or null for the same day.
 */
fun dayTime(
    time: String,
    date: String?,
    today: String,
    lang: String = ENGLISH,
): String {
    if (date == null) return tr(lang, "dayTime.same", "time" to time)
    return when (dayKind(date, today)) {
        DayKind.TODAY -> tr(lang, "dayTime.today", "time" to time)
        DayKind.TOMORROW -> tr(lang, "dayTime.tomorrow", "time" to time)
        else -> tr(lang, "dayTime.on", "day" to dayLabel(date, today, lang), "time" to time)
    }
}

/** `tomorrow 7:00 AM ferry`, `Mon 7:00 AM shuttle`: a boat named with its day. */
fun dayVehicle(
    noun: Noun,
    time: String,
    date: String,
    today: String,
    lang: String = ENGLISH,
): String =
    when (dayKind(date, today)) {
        DayKind.TODAY -> tr(lang, "${noun.key}.dayToday", "time" to time)
        DayKind.TOMORROW -> tr(lang, "${noun.key}.dayTomorrow", "time" to time)
        else -> tr(lang, "${noun.key}.dayOn", "day" to dayLabel(date, today, lang), "time" to time)
    }
