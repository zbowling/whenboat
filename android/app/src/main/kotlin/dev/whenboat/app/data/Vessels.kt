// Live boat positions: the API's `/v1/regions/{region}/vessels` (the operator's
// GTFS-realtime vehicle positions joined to the timetable). Shown on the Live
// boats tab only; never an input to an answer, row or reminder.
package dev.whenboat.app.data

import dev.whenboat.core.engine.BoatFacts
import kotlinx.serialization.Serializable

@Serializable
data class LiveTerminal(
    val id: String,
    val shortName: String,
    val lat: Double,
    val lon: Double,
    /** `yard` for a stop riders can't board at, else null. */
    val kind: String? = null,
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
    /** The gate it arrives at there (`F`); null where the terminal has none. */
    val nextStopGate: String? = null,
)

@Serializable
data class NextSailing(
    val routeId: String,
    val routeName: String,
    val routeColor: String? = null,
    val to: String? = null,
    val scheduledDeparture: String,
)

/** A boat carrying riders to or from a special event: at a dock the timetable never calls at, or lately left it. */
@Serializable
data class EventService(
    val dock: String,
    /** The dock's name (`Pier 48`): it isn't one of the document's terminals. */
    val name: String,
    /** True at the dock, false once the boat has left it. */
    val docked: Boolean,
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
    /** Special event service, which the timetable doesn't have. */
    val event: EventService? = null,
    /** Null when the service has no facts for the boat. */
    val facts: BoatFacts? = null,
    val observedAt: String,
    /** Its operator's id in [VesselsDoc.operators]. */
    val operator: String? = null,
)

@Serializable
data class LiveOperator(
    val id: String,
    val name: String,
)

@Serializable
data class VesselsDoc(
    /** `live`, `unavailable` or `off`. */
    val status: String,
    val observedAt: String? = null,
    val attribution: String? = null,
    val terminals: List<LiveTerminal> = emptyList(),
    val vessels: List<Vessel> = emptyList(),
    /** The operators whose boats are in [vessels]. */
    val operators: List<LiveOperator> = emptyList(),
) {
    /** What stays of a report too old to show: its docks. */
    val cleared: VesselsDoc get() = copy(status = "unavailable", observedAt = null, vessels = emptyList())
}

/** What a one-route app shows of the live boats: its docks, and the boats at or between them. */
data class LiveBoatsScope(
    /** The route's terminals, by id, with the app's own names for them. */
    val docks: Map<String, String>,
    /** The route's own boat, shown wherever it is. */
    val boatName: String? = null,
) {
    /** The document with only the docks, under the app's names, and the route's boats. */
    fun of(doc: VesselsDoc): VesselsDoc =
        doc.copy(
            terminals = doc.terminals.filter { it.id in docks }.map { it.copy(shortName = docks.getValue(it.id)) },
            vessels = doc.vessels.filter(::shown),
        )

    /** A boat's name as feeds vary it: any case, with or without `MV`. */
    private fun plain(name: String) = name.trim().lowercase().removePrefix("mv ")

    /** The named boat, and any boat sailing between the docks or tied up at one with no trip. */
    private fun shown(v: Vessel): Boolean {
        val t = v.trip
        val onRoute = if (t == null) v.at in docks else t.from in docks && t.to in docks
        return onRoute || (boatName != null && plain(v.name) == plain(boatName))
    }
}

/**
 * One request; null when the API can't be reached or answers anything but a document.
 * Flow: docs/flows/live-boats.md#poll-while-the-tab-is-open
 */
suspend fun fetchVessels(
    api: WhenBoatApi,
    region: String,
): VesselsDoc? =
    when (val r = api.get("/v1/regions/$region/vessels")) {
        is Fetch.Ok -> runCatching { StoreJson.decodeFromString(VesselsDoc.serializer(), r.body) }.getOrNull()
        else -> null
    }
