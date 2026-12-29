// Both ends of the trip (docs/design/arrive-by.md): the places a rider saved,
// where they leave from, where they go after the ferry and the time they need
// to be there. In the device file (TripStore.kt): out of backups, erased by
// Reset. Only a pin's point is asked about (data/PlaceRouter.kt). Pure;
// ui/Ends.kt answers with them.
package dev.whenboat.app.trips

import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.PlaceLeg
import dev.whenboat.core.engine.nextTimeOfDay
import dev.whenboat.core.engine.tr
import kotlinx.serialization.Serializable
import java.time.Instant
import java.time.ZoneId
import java.util.UUID

/** A point the rider picked on the map. Printed redacted. */
@Serializable
data class SavedPlace(
    val id: String,
    /** Empty: `Pinned spot`. */
    val name: String,
    val latE6: Int,
    val lonE6: Int,
    /** Set on a map that said the pin is sent to work out the time. Without it the point never leaves this device. */
    val asks: Boolean = false,
    /** The router's answers, by [PlaceRoutes.key]. */
    val routes: Map<String, PlaceRoutes> = emptyMap(),
) {
    /** `Home`, or `Pinned spot`. */
    fun label(lang: String): String = name.ifEmpty { tr(lang, "ends.pinned") }

    override fun toString(): String = "SavedPlace(redacted)"

    companion object {
        /** The longest name kept: it has to fit the headline. */
        const val NAME_LENGTH = 24

        fun of(
            name: String,
            latE6: Int,
            lonE6: Int,
            id: String = UUID.randomUUID().toString(),
        ) = SavedPlace(id, name.trim().take(NAME_LENGTH).trim(), latE6, lonE6)
    }
}

/** A saved place at one end of the trip: how the rider gets between it and the ferry. */
data class PlaceChoice(
    val place: String,
    /** [GettingThere.Other]: the rider's own minutes. */
    val mode: GettingThere,
    /** The rider's own minutes, used with [GettingThere.Other] and where the table has none. */
    val minutes: Int? = null,
)

/** What the rider chose above a FROM terminal. No choice is `Where you are now`, or their typed time. */
sealed interface FromChoice {
    /** The ×: no place and no time, until they choose again. */
    data object None : FromChoice

    data class Place(
        val choice: PlaceChoice,
    ) : FromChoice
}

/** What the rider chose below a TO terminal. */
sealed interface ToChoice {
    data class Place(
        val choice: PlaceChoice,
    ) : ToChoice

    data class Minutes(
        val minutes: Int,
    ) : ToChoice

    data object Usual : ToChoice

    data object Terminal : ToChoice
}

/** The time to be there by, for one trip. */
data class ArriveTime(
    val at: Instant,
    val setAt: Instant,
    val from: String,
    val to: String,
) {
    override fun toString(): String = "ArriveTime(redacted)"
}

/** Everything stored for both ends. */
@Suppress("TooManyFunctions") // One small change each, so every rule about them is in one place.
data class TripEnds(
    val places: List<SavedPlace> = emptyList(),
    /** Per FROM terminal. */
    val from: Map<String, FromChoice> = emptyMap(),
    /** Per TO terminal. */
    val to: Map<String, ToChoice> = emptyMap(),
    /** The rider's own minutes by place and terminal ([key]), kept while another choice is used. */
    val minutes: Map<String, Int> = emptyMap(),
    val time: ArriveTime? = null,
) {
    override fun toString(): String = "TripEnds(redacted)"

    val isFull: Boolean get() = places.size >= MAX_PLACES

    fun place(id: String): SavedPlace? = places.firstOrNull { it.id == id }

    /** The same when there are [MAX_PLACES] already. */
    fun adding(place: SavedPlace): TripEnds = if (isFull) this else copy(places = places + place)

    /** Without the place, and without every choice of the rider's that used it. */
    fun removing(id: String): TripEnds =
        copy(
            places = places.filter { it.id != id },
            from = from.filterValues { (it as? FromChoice.Place)?.choice?.place != id },
            to = to.filterValues { (it as? ToChoice.Place)?.choice?.place != id },
            minutes = minutes.filterKeys { !it.startsWith("$id|") },
        )

    /** Null forgets the choice: where the rider is now, or their typed time. */
    fun leaving(
        terminal: String,
        choice: FromChoice?,
    ): TripEnds =
        when (choice) {
            null -> {
                copy(from = from - terminal)
            }

            FromChoice.None -> {
                copy(from = from + (terminal to choice))
            }

            is FromChoice.Place -> {
                val s = remembering(choice.choice, terminal, PlaceLeg.To)
                s.copy(from = from + (terminal to FromChoice.Place(s.recalled(choice.choice, terminal, PlaceLeg.To))))
            }
        }

    fun going(
        terminal: String,
        choice: ToChoice,
    ): TripEnds =
        if (choice is ToChoice.Place) {
            val s = remembering(choice.choice, terminal, PlaceLeg.After)
            s.copy(to = to + (terminal to ToChoice.Place(s.recalled(choice.choice, terminal, PlaceLeg.After))))
        } else {
            copy(to = to + (terminal to choice))
        }

    /** The rider's own minutes for a place and terminal, last used or not. */
    fun ownMinutes(
        place: String,
        terminal: String,
        leg: PlaceLeg,
    ): Int? = minutes[key(place, terminal, leg)]

    private fun remembering(
        c: PlaceChoice,
        terminal: String,
        leg: PlaceLeg,
    ): TripEnds = c.minutes?.let { copy(minutes = minutes + (key(c.place, terminal, leg) to it)) } ?: this

    private fun recalled(
        c: PlaceChoice,
        terminal: String,
        leg: PlaceLeg,
    ) = c.copy(minutes = ownMinutes(c.place, terminal, leg))

    /**
     * Below TO: the rider's choice, else the place they leave from when this
     * terminal is FROM, else their usual time, else the terminal.
     */
    fun goingTo(
        terminal: String,
        usual: Int?,
    ): ToChoice {
        val leaves = (from[terminal] as? FromChoice.Place)?.choice
        return to[terminal]
            ?: leaves?.let { ToChoice.Place(it.copy(minutes = ownMinutes(it.place, terminal, PlaceLeg.After))) }
            ?: if (usual == null) ToChoice.Terminal else ToChoice.Usual
    }

    /** The time set for this trip, while it is still to come. */
    fun time(
        from: String,
        to: String,
        now: Instant,
    ): ArriveTime? = time?.takeIf { it.from == from && it.to == to && it.at > now }

    /** A time belongs to one trip: the rider picking another ends it. */
    fun only(
        from: String,
        to: String,
    ): TripEnds = if (time == null || (time.from == from && time.to == to)) this else copy(time = null)

    /**
     * Every terminal id as [now] names it (a renamed terminal keeps its
     * choices). Where two ids are one terminal now, the entry stored under
     * today's id counts, else the first old id in alphabetical order.
     */
    fun following(now: (String) -> String): TripEnds =
        copy(
            places =
                places.map { p ->
                    p.copy(routes = p.routes.renamed { it.substringBefore('|') + "|" + now(it.substringAfter('|')) })
                },
            from = from.renamed(now),
            to = to.renamed(now),
            minutes = minutes.renamed { it.substringBeforeLast('|') + "|" + now(it.substringAfterLast('|')) },
            time = time?.let { it.copy(from = now(it.from), to = now(it.to)) },
        )

    /** The last entry for a key is the one a map keeps. */
    private fun <T> Map<String, T>.renamed(now: (String) -> String): Map<String, T> =
        entries
            .sortedByDescending { it.key }
            .sortedBy { now(it.key) == it.key }
            .associate { now(it.key) to it.value }

    companion object {
        const val MAX_PLACES = 12

        /** The minutes offered beside the modes. */
        val MINUTE_CHOICES = listOf(5, 10, 15, 20, 30, 45, 60, 90)

        private const val HOUR_SECONDS = 3_600L

        private fun key(
            place: String,
            terminal: String,
            leg: PlaceLeg,
        ) = "$place|${leg.key}|$terminal"

        /**
         * The time a sheet opens at before one is set: the next full hour at least an hour away.
         * Flow: docs/flows/arrive-by.md#set-the-time
         */
        fun firstTime(now: Instant): Instant {
            // A part of a second counts as the next one, so the time is never less than an hour away.
            val seconds = now.epochSecond + (if (now.nano > 0) 1 else 0) + HOUR_SECONDS
            return Instant.ofEpochSecond(-Math.floorDiv(-seconds, HOUR_SECONDS) * HOUR_SECONDS)
        }

        /**
         * [minutes] earlier or later on the terminal's clock, as the next time it
         * reads that. A time a clock change skips is stepped over.
         * Flow: docs/flows/arrive-by.md#set-the-time
         */
        fun step(
            at: Instant,
            minutes: Int,
            now: Instant,
            timeZone: String,
        ): Instant {
            val clock = at.atZone(ZoneId.of(timeZone)).toLocalTime()
            return (1..STEPS_OVER_A_CHANGE).firstNotNullOfOrNull { i ->
                val wall = clock.plusMinutes(minutes.toLong() * i)
                nextTimeOfDay(wall.hour, wall.minute, now, timeZone).takeIf {
                    val read = it.atZone(ZoneId.of(timeZone))
                    read.hour == wall.hour && read.minute == wall.minute
                }
            } ?: at
        }

        /** Two hours of steps: more than any clock change. */
        private const val STEPS_OVER_A_CHANGE = 8
    }
}

/** `to` and `after`: the engine's `ends.{leg}.{mode}` keys, and the stored minutes'. */
internal val PlaceLeg.key: String get() = if (this == PlaceLeg.To) "to" else "after"
