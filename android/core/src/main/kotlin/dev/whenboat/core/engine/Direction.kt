// Which way is the rider going right now? Pure; pinned by
// service/fixtures/direction/cases.json.
package dev.whenboat.core.engine

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.time.Instant
import java.time.LocalTime

@Serializable
enum class Direction {
    @SerialName("morning")
    Morning,

    @SerialName("evening")
    Evening,
}

/** A commute window `[start, end)` in operator time, with its access plan. */
@Serializable
data class CommuteWindow(
    /** `HH:MM`, inclusive. */
    val start: String,
    /** `HH:MM`, exclusive. */
    val end: String,
    val accessMinutes: Int,
    val marginMinutes: Int,
    val mode: String,
    val placeLabel: String,
)

@Serializable
data class Commute(
    val id: String,
    val name: String,
    val timeZone: String,
    /** ISO weekdays, Monday = 1. */
    val days: List<Int>,
    /** Home terminal id. */
    val home: String,
    /** Work terminal id. */
    val work: String,
    val morning: CommuteWindow,
    val evening: CommuteWindow,
) {
    fun window(direction: Direction) = if (direction == Direction.Morning) morning else evening
}

@Serializable
data class Override(
    val direction: Direction,
    val setAt: Long,
) {
    val setAtInstant: Instant get() = Instant.ofEpochMilli(setAt)
}

data class DirectionChoice(
    val direction: Direction,
    val from: String,
    val to: String,
    val inWindow: Boolean,
    val overridden: Boolean,
    val overrideExpiresAt: Instant?,
    val nextAutoChange: Instant,
)

/** `HH:MM` → (hour, minute). */
private fun hm(s: String): Pair<Int, Int> = LocalTime.parse(s).let { it.hour to it.minute }

private fun timeOf(s: String): LocalTime = LocalTime.parse(s)

/** Automatic direction is a function of operator-local time of day only. */
private fun autoDirection(
    c: Commute,
    at: Instant,
): Direction {
    val t = localDateTime(at, c.timeZone).toLocalTime()
    return if (t >= timeOf(c.morning.end) && t < timeOf(c.evening.end)) Direction.Evening else Direction.Morning
}

/** The first window end strictly after [at]: where the automatic choice flips. */
fun nextAutoChange(
    c: Commute,
    at: Instant,
): Instant {
    val today = localDate(at, c.timeZone)
    val candidates =
        buildList {
            for (day in listOf(today, addDays(today, 1))) {
                for (w in listOf(c.morning, c.evening)) {
                    val (h, m) = hm(w.end)
                    add(zonedInstant(day, h, m, c.timeZone))
                }
            }
        }
    return candidates.filter { it > at }.min()
}

fun inWindow(
    c: Commute,
    direction: Direction,
    at: Instant,
): Boolean {
    val day = localDate(at, c.timeZone)
    if (isoWeekday(day) !in c.days) return false
    val w = c.window(direction)
    val (sh, sm) = hm(w.start)
    val (eh, em) = hm(w.end)
    return at >= zonedInstant(day, sh, sm, c.timeZone) && at < zonedInstant(day, eh, em, c.timeZone)
}

fun chooseDirection(
    c: Commute,
    now: Instant,
    override: Override?,
): DirectionChoice {
    var direction = autoDirection(c, now)
    var overridden = false
    var overrideExpiresAt: Instant? = null
    if (override != null) {
        val expires = nextAutoChange(c, override.setAtInstant)
        if (now < expires && override.direction != direction) {
            direction = override.direction
            overridden = true
            overrideExpiresAt = expires
        }
    }
    val from = if (direction == Direction.Morning) c.home else c.work
    val to = if (direction == Direction.Morning) c.work else c.home
    return DirectionChoice(
        direction = direction,
        from = from,
        to = to,
        inWindow = inWindow(c, direction, now),
        overridden = overridden,
        overrideExpiresAt = overrideExpiresAt,
        nextAutoChange = nextAutoChange(c, now),
    )
}

/** `MORNING` / `EVENING`: the direction's name in captions. */
val Direction.captionName: String get() = if (this == Direction.Morning) "MORNING" else "EVENING"

/** [captionName] in [lang]: the name its captions start with (`MAÑANA`, `早上`). */
fun Direction.captionName(lang: String): String {
    val key = if (this == Direction.Morning) "direction.morning.automatic" else "direction.evening.automatic"
    return tr(lang, key).substringBefore(" · ")
}

/** The caption for a route the rider picked themselves, not a commute's automatic one. */
const val BROWSING_CAPTION = "BROWSING"

/** [BROWSING_CAPTION] in [lang]. */
fun browsingCaption(lang: String = ENGLISH): String = tr(lang, "direction.browsing")

/**
 * The caption above the route for a commute: `EVENING · AUTOMATIC` in window,
 * `MORNING · UNTIL 7:30` after a manual flip, `EVENING · OUTSIDE COMMUTE HOURS`
 * otherwise. A route the rider picked without a commute shows
 * [BROWSING_CAPTION]. Pinned by service/fixtures/direction/cases.json.
 */
fun directionCaption(
    choice: DirectionChoice,
    timeZone: String,
    clock: ClockFormat,
    lang: String = ENGLISH,
): String {
    val d = if (choice.direction == Direction.Morning) "morning" else "evening"
    val until = choice.overrideExpiresAt
    return when {
        until != null -> tr(lang, "direction.$d.until", "time" to clockTime(until, timeZone, clock))
        choice.inWindow -> tr(lang, "direction.$d.automatic")
        else -> tr(lang, "direction.$d.outside")
    }
}

/** `HH:MM` → minutes after midnight. */
private fun minutesOf(s: String): Int = s.split(":").let { (h, m) -> h.toInt() * MINUTES_PER_HOUR.toInt() + m.toInt() }

/**
 * Problems that block saving a commute, in display order (empty = valid).
 * Windows are same-day `[start, end)` with start < end, and the evening window
 * starts at or after the morning one ends. Pinned by
 * service/fixtures/direction/cases.json (`validation`).
 */
fun validateCommute(
    days: List<Int>,
    home: String,
    work: String,
    morning: CommuteWindow,
    evening: CommuteWindow,
    lang: String = ENGLISH,
): List<String> =
    buildList {
        if (days.isEmpty()) add(tr(lang, "commute.error.noDays"))
        if (home == work) add(tr(lang, "commute.error.sameTerminal"))
        val morningOk = minutesOf(morning.start) < minutesOf(morning.end)
        val eveningOk = minutesOf(evening.start) < minutesOf(evening.end)
        if (!morningOk) add(tr(lang, "commute.error.morningWindow"))
        if (!eveningOk) add(tr(lang, "commute.error.eveningWindow"))
        if (morningOk && eveningOk && minutesOf(evening.start) < minutesOf(morning.end)) {
            add(tr(lang, "commute.error.order"))
        }
    }

fun validateCommute(
    c: Commute,
    lang: String = ENGLISH,
): List<String> = validateCommute(c.days, c.home, c.work, c.morning, c.evening, lang)
