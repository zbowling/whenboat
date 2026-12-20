// Live boat positions: the API's `/v1/regions/{region}/vessels` (the operator's
// GTFS-realtime vehicle positions joined to the timetable). Shown on the Live
// boats tab only; never an input to an answer, row or reminder.
package dev.whenboat.app.data

import kotlinx.serialization.Serializable

@Serializable
data class LiveTerminal(
    val id: String,
    val shortName: String,
    val lat: Double,
    val lon: Double,
)

@Serializable
data class VesselTrip(
    val routeId: String = "",
    val routeName: String = "",
    /** `#RRGGBB`, or null: the route's color on the map and in the list. */
    val routeColor: String? = null,
    val from: String? = null,
    val to: String? = null,
    val scheduledDeparture: String? = null,
    val nextStop: String? = null,
    val nextStopScheduled: String? = null,
)

@Serializable
data class NextSailing(
    val routeId: String,
    val routeName: String,
    val routeColor: String? = null,
    val to: String? = null,
    val scheduledDeparture: String,
)

@Serializable
data class Vessel(
    val id: String,
    val name: String,
    val lat: Double,
    val lon: Double,
    val bearing: Double? = null,
    val speedKnots: Double? = null,
    /** `docked`, `underway` or `stopped`. */
    val state: String,
    val at: String? = null,
    val trip: VesselTrip? = null,
    /** For a docked boat with no trip: its terminal's next sailing (not a claim that this boat runs it). */
    val nextSailing: NextSailing? = null,
    val observedAt: String,
)

@Serializable
data class VesselsDoc(
    /** `live`, `unavailable` or `off`. */
    val status: String,
    val observedAt: String? = null,
    val attribution: String? = null,
    val terminals: List<LiveTerminal> = emptyList(),
    val vessels: List<Vessel> = emptyList(),
)

/** One request; null when the API can't be reached or answers anything but a document. */
suspend fun fetchVessels(
    api: WhenBoatApi,
    region: String,
): VesselsDoc? =
    when (val r = api.get("/v1/regions/$region/vessels")) {
        is Fetch.Ok -> runCatching { StoreJson.decodeFromString(VesselsDoc.serializer(), r.body) }.getOrNull()
        else -> null
    }
