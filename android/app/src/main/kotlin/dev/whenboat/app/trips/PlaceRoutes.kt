// The router's answers for a pinned place (docs/domain/travel-router.md), kept
// with the place, and what is still to be asked. Pure; data/PlaceRouter.kt asks.
package dev.whenboat.app.trips

import dev.whenboat.app.data.StoreJson
import dev.whenboat.core.engine.PlaceLeg
import dev.whenboat.core.engine.RoutedPaths
import dev.whenboat.core.engine.TravelMode
import kotlinx.serialization.Serializable

/** The answer for one place, terminal and direction; a mode is null where the router has no path. */
@Serializable
data class PlaceRoutes(
    val walk: RoutedPaths?,
    val bike: RoutedPaths?,
    val drive: RoutedPaths?,
) {
    fun paths(mode: TravelMode): RoutedPaths? =
        when (mode) {
            TravelMode.Walk -> walk
            TravelMode.Bike -> bike
            TravelMode.Drive -> drive
            else -> null
        }

    private val sound: Boolean
        get() =
            listOfNotNull(walk, bike, drive)
                .flatMap { listOf(it.quickest, it.slowest) }
                .all { it.seconds in 0..MOST_SECONDS && it.meters in 0..MOST_METERS }

    override fun toString(): String = "PlaceRoutes(redacted)"

    companion object {
        private const val MOST_SECONDS = 1_000_000L
        private const val MOST_METERS = 10_000_000L

        /** Null unless every mode is a pair of paths or null. */
        fun read(body: String): PlaceRoutes? =
            runCatching { StoreJson.decodeFromString(serializer(), body) }.getOrNull()?.takeIf { it.sound }

        /** How a place keeps an answer: by the side of the ferry and the terminal. */
        fun key(
            leg: PlaceLeg,
            terminal: String,
        ) = "${leg.key}|$terminal"
    }
}

/** What the router is asked: a place's point, the terminal and the side of the ferry. */
data class RouteQuestion(
    val latE6: Int,
    val lonE6: Int,
    val terminal: String,
    val leg: PlaceLeg,
) {
    override fun toString(): String = "RouteQuestion(redacted)"
}

/**
 * What is still to be asked about a place in use: nothing where the router has
 * answered, or for a place the rider set without being told it is sent.
 * Flow: docs/flows/arrive-by.md#ask-the-router
 */
fun SavedPlace.question(
    terminal: String,
    leg: PlaceLeg,
): RouteQuestion? = RouteQuestion(latE6, lonE6, terminal, leg).takeIf { asks && PlaceRoutes.key(leg, terminal) !in routes }

/** Keeps an answer with every place it is about; one moved or removed meanwhile gets none. */
fun TripEnds.answered(
    q: RouteQuestion,
    answer: PlaceRoutes,
): TripEnds =
    copy(
        places =
            places.map {
                if (it.asks && it.latE6 == q.latE6 && it.lonE6 == q.lonE6) {
                    it.copy(routes = it.routes + (PlaceRoutes.key(q.leg, q.terminal) to answer))
                } else {
                    it
                }
            },
    )
