// How full a boat usually is, from past counts (docs/flows/how-full.md).
// Pure; pinned by service/fixtures/busy/cases.json. It never changes an
// answer, a row's words or a reminder.
package dev.whenboat.core.engine

import dev.whenboat.core.model.BoatSize
import dev.whenboat.core.model.BusyDoc
import dev.whenboat.core.model.BusyTrip
import java.time.Instant

/** The least percent of the boat for each level, and its word. */
@Suppress("MagicNumber") // The rule's own numbers.
enum class BusyLevel(
    internal val from: Int,
    internal val key: String,
) {
    Almost(80, "busy.almost"),
    Busier(50, "busy.busier"),
    Room(15, "busy.room"),
    Empty(0, "busy.empty"),
}

/** A timetable row's people, with words only where the boat is busier or its bike spots often fill. */
data class BusyRow(
    val percent: Int,
    /** Of 5. */
    val icons: Int,
    val label: String?,
    val bikes: String?,
    val spoken: String,
)

data class BusyBikes(
    val title: String,
    val detail: String,
)

data class BusyText(
    /** The counts are invented: mark them Demo. */
    val demo: Boolean,
    val percent: Int,
    val level: BusyLevel,
    /** Of 10. */
    val icons: Int,
    val eyebrow: String,
    val title: String,
    val detail: String,
    val bikes: BusyBikes?,
    val row: BusyRow,
    val past: BusyPast,
)

/** A chart's heading, and the boat's size as its line. */
data class BusyLimit(
    val title: String,
    val limit: String,
    val of: Int,
)

data class BusyPastTrip(
    val day: String,
    val people: Int,
    val bikes: Int,
    val spoken: String,
)

/** The trips behind the level, oldest first. */
data class BusyPast(
    val people: BusyLimit,
    val bikes: BusyLimit,
    val trips: List<BusyPastTrip>,
    val how: String,
    val source: String,
)

/** Fewer trips than this say nothing. */
internal const val BUSY_TRIPS = 4

/** A date later than this many days after the last count has no level. */
internal const val BUSY_MAX_DAYS = 90
private const val ICONS = 10
private const val ROW_ICONS = 5
private const val WHOLE = 100

/** The people in the words are to the nearest 5. */
private const val NEAREST = 5

/** [n] ÷ [d] rounded half up, in whole numbers. */
private fun rounded(
    n: Int,
    d: Int,
): Int = (2 * n + d) / (2 * d)

private fun icons(
    percent: Int,
    of: Int,
): Int = maxOf(1, rounded(percent * of, WHOLE))

private fun days(
    date: String,
    lang: String,
): String = tr(lang, "busy.day${isoWeekday(date)}")

/**
 * The past trips of one departure, or null where they say nothing about it.
 *
 * Flow: docs/flows/how-full.md#find-the-same-departure
 */
private fun tripOf(
    doc: BusyDoc,
    from: String,
    to: String,
    departure: Instant,
): BusyTrip? {
    val date = localDate(departure, doc.timeZone)
    if (daysBetween(doc.to, date) !in 1..BUSY_MAX_DAYS || date in doc.notOn) return null
    val departs = clockTime(departure, doc.timeZone, ClockFormat.H24)
    val day = isoWeekday(date)
    return doc.trips
        .firstOrNull { it.day == day && it.departs == departs && it.from == from && to in it.to }
        ?.takeIf { it.people.size >= BUSY_TRIPS }
}

/**
 * How full the boat usually is, for the main screen, its details and the
 * timetable's row. [people] and [bikes]: the likely boat's published size,
 * null when it isn't known.
 *
 * Flow: docs/flows/how-full.md#compare-people-with-the-likely-boat
 */
@Suppress("LongParameterList") // One sailing, its boat and the language.
fun busyText(
    doc: BusyDoc,
    from: String,
    to: String,
    departure: Instant,
    people: Int?,
    bikes: Int?,
    lang: String = ENGLISH,
): BusyText? {
    val trip = tripOf(doc, from, to, departure) ?: return null
    val boat = if (people != null && people > 0 && bikes != null) BoatSize(people, bikes) else null
    val size = boat ?: trip.usualBoat
    val count = trip.people.size
    val sum = trip.people.sum()
    val percent = minOf(WHOLE, rounded(WHOLE * sum, count * size.people))
    val level = BusyLevel.entries.first { percent >= it.from }
    val title = tr(lang, level.key)
    val about = maxOf(NEAREST, NEAREST * rounded(sum, NEAREST * count))
    val warning = bikesText(trip, size, known = boat != null, lang)
    val rowBikes = warning?.let { tr(lang, "busy.rowBikes") }
    return BusyText(
        demo = doc.synthetic,
        percent = percent,
        level = level,
        icons = icons(percent, ICONS),
        eyebrow = tr(lang, "busy.on", "days" to days(localDate(departure, doc.timeZone), lang)),
        title = title,
        detail = tr(lang, if (boat != null) "busy.people" else "busy.peopleUsual", "people" to "$about", "capacity" to "${size.people}"),
        bikes = warning,
        row =
            BusyRow(
                percent = percent,
                icons = icons(percent, ROW_ICONS),
                label = if (level == BusyLevel.Busier || level == BusyLevel.Almost) tr(lang, "busy.rowBusier") else null,
                bikes = rowBikes,
                spoken = listOfNotNull(title, rowBikes).joinToString(tr(lang, "punct.sentenceJoin")),
            ),
        past = pastText(doc, trip, size, lang),
    )
}

/**
 * The warning, when at least half of the trips filled the boat's bike spots.
 *
 * Flow: docs/flows/how-full.md#warn-about-bike-spots
 */
private fun bikesText(
    trip: BusyTrip,
    size: BoatSize,
    known: Boolean,
    lang: String,
): BusyBikes? {
    val n = trip.bikes.count { it >= size.bikes }
    if (size.bikes == 0 || 2 * n < trip.bikes.size) return null
    val key = if (known) "busy.bikes" else "busy.bikesUsual"
    return BusyBikes(
        title = tr(lang, "busy.bikesTitle"),
        detail = tr(lang, key, "n" to "$n", "of" to "${trip.bikes.size}", "spots" to "${size.bikes}"),
    )
}

private fun pastText(
    doc: BusyDoc,
    trip: BusyTrip,
    size: BoatSize,
    lang: String,
): BusyPast =
    BusyPast(
        people = BusyLimit(tr(lang, "busy.onBoard"), tr(lang, "busy.holds", "n" to "${size.people}"), size.people),
        bikes = BusyLimit(tr(lang, "busy.bikesOnBoard"), tr(lang, "busy.spots", "n" to "${size.bikes}"), size.bikes),
        trips =
            trip.on.mapIndexed { i, date ->
                val (_, month, day) = date.split("-").map { it.toInt() }
                val people = trip.people[i]
                val bikes = trip.bikes[i]
                BusyPastTrip(
                    day = tr(lang, "busy.date", "month" to tr(lang, "month.$month"), "day" to "$day"),
                    people = people,
                    bikes = bikes,
                    spoken = tr(lang, "busy.trip", "date" to absoluteDate(date, lang), "people" to "$people", "bikes" to "$bikes"),
                )
            },
        how = tr(lang, "busy.how"),
        source =
            tr(
                lang,
                "busy.source",
                "name" to doc.source,
                "date" to absoluteDate(doc.to, lang),
                "year" to doc.to.substringBefore("-"),
            ),
    )

/** The line under a timetable day that shows a level: `How full: from past Wednesdays, not live`. */
fun busyNote(
    date: String,
    lang: String = ENGLISH,
): String = tr(lang, "busy.note", "days" to days(date, lang))
