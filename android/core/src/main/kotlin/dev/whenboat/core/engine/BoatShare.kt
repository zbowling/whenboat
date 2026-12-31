// What a rider shares from Live boats: the words on the picture, the message
// and the link, and what that link says later. Pinned by
// service/fixtures/boat-share/cases.json. A link names a boat and, for an
// arrival, a stop and the timetable's time there: nothing about the rider.
package dev.whenboat.core.engine

import kotlinx.serialization.Serializable
import java.time.Instant

@Serializable
data class SharedBoat(
    val name: String,
    /** When it was last seen. */
    val seen: String,
    /** The place it is docked at. */
    val dock: String? = null,
    /** Its next stop while it is on its way there. */
    val arrival: Arrival? = null,
) {
    /** [due]: the timetable's time. */
    @Serializable
    data class Arrival(
        val id: String,
        val place: String,
        val due: String,
    )
}

enum class ShareKind { ARRIVAL, BOAT }

@Serializable
data class ShareCard(
    val lead: String,
    /** Large: a time or a boat's name. */
    val value: String,
    val period: String?,
    val detail: String,
    /** An email's subject line. */
    val subject: String,
    /** The caption until the rider edits it; the link follows it. */
    val text: String,
    val url: String,
)

/** [due]: local time at the stop [to], `2026-12-26T1125`. */
@Serializable
data class BoatLink(
    val boat: String,
    val to: String?,
    val due: String?,
)

private val NOT_SLUG = Regex("[^a-z0-9]+")
private val SLUG = Regex("[a-z0-9][a-z0-9-]{0,62}")
private val DUE = Regex("([0-9]{4}-[0-9]{2}-[0-9]{2})T([01][0-9]|2[0-3])([0-5][0-9])")
private const val NOON = 12

/** A boat's name in a link: `MV Mare Island` is `mare-island`. */
fun boatSlug(name: String): String =
    name
        .trim()
        .lowercase()
        .removePrefix("mv ")
        .replace(NOT_SLUG, "-")
        .trim('-')

/**
 * The picture's words, the message and the link. An arrival the boat doesn't have falls back to the boat.
 * Null when the time it needs can't be read.
 *
 * Flow: docs/flows/share-a-boat.md#say-it-on-the-card
 */
fun shareCard(
    boat: SharedBoat,
    kind: ShareKind,
    timeZone: String,
    clock: ClockFormat,
    origin: String,
    lang: String = "en",
): ShareCard? {
    val link = "$origin/boat/${boatSlug(boat.name)}"
    val arrival = boat.arrival?.takeIf { kind == ShareKind.ARRIVAL }
    val at = instantOrNull(if (arrival != null) arrival.due else boat.seen)
    return when {
        at == null -> null
        arrival != null -> arrivalCard(boat, arrival, at, Said(timeZone, clock, lang), link)
        else -> boatCard(boat, at, Said(timeZone, clock, lang), link)
    }
}

/** How a card says its times. */
private class Said(
    val timeZone: String,
    val clock: ClockFormat,
    val lang: String,
)

private fun arrivalCard(
    boat: SharedBoat,
    arrival: SharedBoat.Arrival,
    due: Instant,
    said: Said,
    link: String,
): ShareCard =
    with(said) {
        val date = localDate(due, timeZone)
        val time = fullTime(due, timeZone, clock, lang)
        val morning = localDateTime(due, timeZone).hour < NOON
        ShareCard(
            lead = tr(lang, "share.due", "place" to arrival.place),
            value = clockTime(due, timeZone, clock),
            period = if (clock == ClockFormat.H24) null else tr(lang, if (morning) "time.am" else "time.pm"),
            detail = "${boat.name} · ${absoluteDate(date, lang)}",
            subject = tr(lang, "share.dueAt", "place" to arrival.place, "time" to time),
            text = tr(lang, "share.textArrival", "place" to arrival.place, "time" to time, "boat" to boat.name),
            url = "$link?to=${arrival.id}&due=${date}T${clockTime(due, timeZone, ClockFormat.H24).replace(":", "")}",
        )
    }

private fun boatCard(
    boat: SharedBoat,
    seen: Instant,
    said: Said,
    link: String,
): ShareCard =
    with(said) {
        val dock = boat.dock
        val lead = if (dock != null) tr(lang, "share.docked", "place" to dock) else tr(lang, "share.out")
        ShareCard(
            lead = lead,
            value = boat.name,
            period = null,
            detail = "${absoluteDate(localDate(seen, timeZone), lang)} · ${fullTime(seen, timeZone, clock, lang)}",
            subject = "${boat.name} · $lead",
            text =
                if (dock != null) {
                    tr(lang, "share.textDocked", "boat" to boat.name, "place" to dock)
                } else {
                    tr(lang, "share.textOut", "boat" to boat.name)
                },
            url = link,
        )
    }

/**
 * What another app is given: the rider's caption, then the link.
 *
 * Flow: docs/flows/share-a-boat.md#write-a-caption
 */
fun shareMessage(
    caption: String,
    url: String,
): String = "${caption.trim()} $url".trim()

/**
 * The boat a link names, read by hand so that every platform reads it alike; null for any other address.
 *
 * Flow: docs/flows/share-a-boat.md#open-the-link
 */
fun parseBoatLink(
    url: String,
    origins: List<String>,
): BoatLink? {
    val base = origins.map { "$it/boat/" }.firstOrNull { url.startsWith(it) }
    val address = base?.let { url.removePrefix(it).substringBefore('#') }.orEmpty()
    val boat = address.substringBefore('?').removeSuffix("/").lowercase()
    if (!SLUG.matches(boat)) return null
    val query = address.substringAfter('?', "").split('&')

    fun value(key: String) = query.firstOrNull { it.startsWith("$key=") }?.removePrefix("$key=").orEmpty()
    val to = value("to")
    val due = value("due")
    val trip = SLUG.matches(to) && sharedDate(due) != null
    return BoatLink(boat, to.takeIf { trip }, due.takeIf { trip })
}

/** The date in a link's `due`; null unless it is a real local time. */
private fun sharedDate(due: String): String? {
    val date = DUE.matchEntire(due)?.groupValues?.get(1) ?: return null
    return date.takeIf { runCatching { addDays(it, 0) }.isSuccess }
}

/**
 * What a shared arrival says now: due, was due, or the day it was.
 *
 * Flow: docs/flows/share-a-boat.md#never-show-an-old-time-as-one-to-come
 */
fun sharedTrip(
    due: String,
    place: String,
    now: Instant,
    timeZone: String,
    clock: ClockFormat,
    lang: String = "en",
): String? {
    val date = sharedDate(due) ?: return null
    val (_, hour, minute) = DUE.matchEntire(due)!!.destructured
    val at = zonedInstant(date, hour.toInt(), minute.toInt(), timeZone)
    val time = fullTime(at, timeZone, clock, lang)
    return when {
        now < at -> tr(lang, "share.dueAt", "place" to place, "time" to time)
        localDate(now, timeZone) == date -> tr(lang, "share.wasDue", "place" to place, "time" to time)
        else -> tr(lang, "share.tripOver", "date" to absoluteDate(date, lang))
    }
}
