// Reads and writes instants, counts dates, and gives the date and wall-clock
// time an instant has in the terminal's zone. The engine works on instants;
// wall-clock values are derived only for display, and Format.kt words them.
// Rules: docs/architecture.md.
@file:Suppress("TooManyFunctions") // One small helper per kind of time or date.

package dev.whenboat.core.engine

import java.time.DateTimeException
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.time.temporal.ChronoUnit
import java.util.Locale

enum class ClockFormat { H12, H24 }

private val zoneCache = java.util.concurrent.ConcurrentHashMap<String, ZoneId>()

internal fun zone(id: String): ZoneId = zoneCache.getOrPut(id) { ZoneId.of(id) }

/** Parses an RFC 3339 instant with an offset or `Z`. */
fun parseInstant(iso: String): Instant = OffsetDateTime.parse(iso).toInstant()

/** [iso] as an instant; null when it is missing or can't be read. */
fun instantOrNull(iso: String?): Instant? =
    try {
        iso?.let(::parseInstant)
    } catch (_: DateTimeException) {
        null
    }

/** Formats an instant as RFC 3339 with the zone's offset at that instant. */
fun formatInstant(
    at: Instant,
    timeZone: String,
): String = at.atZone(zone(timeZone)).toOffsetDateTime().format(DateTimeFormatter.ISO_OFFSET_DATE_TIME)

fun localDateTime(
    at: Instant,
    timeZone: String,
): ZonedDateTime = at.atZone(zone(timeZone))

/** `YYYY-MM-DD` in the zone. */
fun localDate(
    at: Instant,
    timeZone: String,
): String = localDateTime(at, timeZone).toLocalDate().toString()

fun addDays(
    date: String,
    days: Long,
): String = LocalDate.parse(date).plusDays(days).toString()

fun daysBetween(
    a: String,
    b: String,
): Long = ChronoUnit.DAYS.between(LocalDate.parse(a), LocalDate.parse(b))

/** ISO weekday, Monday = 1 … Sunday = 7. */
fun isoWeekday(date: String): Int = LocalDate.parse(date).dayOfWeek.value

/** Instant for a wall-clock time in a zone. In a DST gap the later instant is used. */
fun zonedInstant(
    date: String,
    hour: Int,
    minute: Int,
    timeZone: String,
    second: Int = 0,
): Instant = ZonedDateTime.of(LocalDate.parse(date), LocalTime.of(hour, minute, second), zone(timeZone)).toInstant()

/**
 * The generic long zone name, e.g. `Pacific Time`, independent of DST.
 * java.time's [ZoneId.getDisplayName] with [TextStyle.FULL] yields the generic
 * (non-DST) name from CLDR. Platforms whose java.time returns a specific name
 * ("Pacific Standard Time") can pass their own [ZoneNamer] to the engine.
 */
fun interface ZoneNamer {
    fun name(
        timeZone: String,
        at: Instant,
    ): String
}

val DefaultZoneNamer = ZoneNamer { timeZone, _ -> zone(timeZone).getDisplayName(TextStyle.FULL, Locale.US) }

/**
 * The zone's name in [lang]: the catalog's (`zone.America/Los_Angeles`) when it
 * has one, else [namer]'s generic long name.
 */
fun zoneName(
    timeZone: String,
    at: Instant,
    lang: String = ENGLISH,
    namer: ZoneNamer = DefaultZoneNamer,
): String {
    val key = "zone.$timeZone"
    return if (engineCatalog.getValue(ENGLISH).containsKey(key)) tr(lang, key) else namer.name(timeZone, at)
}
