// How busy a ferry terminal's parking lot looks on the 3D Bay (docs/flows/parked-cars.md).
// Pure; pinned by service/fixtures/lots/cases.json. It is scenery: riders aren't cars, so it
// never says how many are parked or whether there is room.
@file:Suppress("MagicNumber", "MatchingDeclarationName") // Hours in minutes, and a curve; the file is named as on the other platforms.

package dev.whenboat.core.engine

import dev.whenboat.core.model.BusyDoc
import java.time.Instant
import kotlin.math.floor

/** Which boats fill and empty a lot. */
interface LotRule {
    /** The terminal it is at. */
    val at: String

    /** Where its riders go in the morning and come back from. */
    val away: List<String>

    /** Minutes from a boat leaving there to its riders driving off. */
    val back: Int
}

/** Riders are parked this long before their boat leaves, and come over about this long, in minutes. */
private const val EARLY = 8
private const val SPREAD = 14

/** The cars that are here at any hour. */
private const val ALWAYS = 0.03

private const val IN_HOUR = 60
private const val WEEK = 7
private const val FRIDAY = 5

/** The hours of a day looked through for its fullest, and how often. */
private val OPEN = 6 * IN_HOUR..20 * IN_HOUR step 20

/** A weekend day's most, and the minutes that days without counts fill and empty between. */
private const val REST = 0.45
private val FILLS = 360 to 560
private val EMPTIES = 945 to 1170
private val REST_FILLS = 540 to 750
private val REST_EMPTIES = 900 to 1230

/** How many of a lot's spaces are taken at a share of its usual [most]. */
fun places(
    spaces: Int,
    most: Double,
    share: Double,
): Int = floor(spaces * most * (ALWAYS + (1 - ALWAYS) * share) + 0.5).toInt()

private fun smooth(
    from: Int,
    to: Int,
    at: Int,
): Double {
    val t = ((at - from).toDouble() / (to - from)).coerceIn(0.0, 1.0)
    return t * t * (3 - 2 * t)
}

/** A day like any other, by the minute, where there are no counts for it. */
private fun usual(
    rest: Boolean,
    minute: Int,
): Double {
    fun between(
        fills: Pair<Int, Int>,
        empties: Pair<Int, Int>,
    ) = smooth(fills.first, fills.second, minute) - smooth(empties.first, empties.second, minute)
    return if (rest) REST * between(REST_FILLS, REST_EMPTIES) else between(FILLS, EMPTIES)
}

/** A boat's minute of the day and the people on it. */
private typealias Riders = Pair<Int, Double>

/** One weekday's boats between two sets of terminals. A boat with several stops has a trip for each: the fullest counts once. */
private fun boats(
    doc: BusyDoc,
    day: Int,
    from: (String) -> Boolean,
    to: (String) -> Boolean,
): List<Riders> =
    doc.trips
        .filter { it.day == day && it.people.size >= BUSY_TRIPS && from(it.from) && it.to.any(to) }
        .groupBy { it.from to it.departs }
        .map { (boat, trips) ->
            val (hour, minute) = boat.second.split(":").map { it.toInt() }
            hour * IN_HOUR + minute to trips.maxOf { it.people.average() }
        }

/** The share of a day's riders whose boat is at or before a minute, each boat's spread over a while. */
private fun by(
    boats: List<Riders>,
    minute: Int,
): Double = boats.sumOf { (at, people) -> people * smooth(at - SPREAD, at + SPREAD, minute) } / boats.sumOf { it.second }

/** How many riders are away on boats at each minute of one weekday, when everyone who leaves also comes back. */
private class Day(
    doc: BusyDoc,
    rule: LotRule,
    day: Int,
) {
    private val out = boats(doc, day, { it == rule.at }, { it in rule.away })
    private val home = boats(doc, day, { it in rule.away }, { it == rule.at }).map { (at, people) -> at + rule.back to people }
    private val left = out.sumOf { it.second }
    private val runs = left > 0 && home.sumOf { it.second } > 0

    fun gone(minute: Int): Double = if (runs) maxOf(0.0, by(out, minute + EARLY + SPREAD) - by(home, minute)) * left else 0.0
}

/** Whether past days say something about a date. */
private fun BusyDoc.covers(date: String) = !synthetic && date !in notOn && daysBetween(to, date) in 1..BUSY_MAX_DAYS

/**
 * From 0 to 1, how much of its usual most a lot holds: by the counts of past days like this one, against
 * the fullest hour of the week, or an ordinary day's shape where they say nothing.
 *
 * Flow: docs/flows/parked-cars.md#follow-the-riders
 */
fun lotShare(
    rule: LotRule,
    doc: BusyDoc?,
    timeZone: String,
    at: Instant,
): Double {
    val local = localDateTime(at, timeZone)
    val date = localDate(at, timeZone)
    val now = local.hour * IN_HOUR + local.minute
    val day = isoWeekday(date)
    if (doc != null && doc.covers(date)) {
        val days = (1..WEEK).map { Day(doc, rule, it) }
        val most = days.maxOf { d -> OPEN.maxOf(d::gone) }
        if (most > 0) return minOf(1.0, days[day - 1].gone(now) / most)
    }
    return usual(day > FRIDAY || doc?.notOn?.contains(date) == true, now)
}
