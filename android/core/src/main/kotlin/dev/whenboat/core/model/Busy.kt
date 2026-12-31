// `GET /v1/regions/{region}/busy` (service/contracts/openapi.yaml `Busy`), the
// fields the words read. Rules: docs/flows/how-full.md.
package dev.whenboat.core.model

import kotlinx.serialization.Serializable

@Serializable
data class BoatSize(
    val people: Int,
    val bikes: Int,
)

/** The last trips of one departure on one weekday, oldest first; [on], [people] and [bikes] line up. */
@Serializable
data class BusyTrip(
    val from: String,
    /** Every later stop. */
    val to: List<String>,
    /** Local `HH:MM`. */
    val departs: String,
    /** ISO weekday, Monday = 1. */
    val day: Int,
    val on: List<IsoDate>,
    val people: List<Int>,
    val bikes: List<Int>,
    /** The size that ran most often on these trips. */
    val usualBoat: BoatSize,
)

@Serializable
data class BusyDoc(
    val timeZone: String,
    val synthetic: Boolean,
    /** Whose counts they are. */
    val source: String,
    val from: IsoDate,
    val to: IsoDate,
    val notOn: List<IsoDate>,
    val trips: List<BusyTrip>,
)
