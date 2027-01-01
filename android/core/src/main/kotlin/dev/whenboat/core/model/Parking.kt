// `GET /v1/regions/{region}/parking` (service/contracts/openapi.yaml
// `Parking`), the fields the text reads. Rules: docs/domain/parking.md.
package dev.whenboat.core.model

import kotlinx.serialization.Serializable

@Serializable
data class ParkingSpaces(
    val cars: Int,
    val ev: Int? = null,
    val ada: Int? = null,
    val motorcycles: Int? = null,
)

@Serializable
data class PaidHours(
    /** ISO weekdays, Monday = 1. */
    val days: List<Int>,
    val start: String,
    val end: String,
    val hourlyCents: Int,
    val dailyCents: Int,
    val mobileFeeCents: Int,
)

@Serializable
data class ParkingRule(
    val from: IsoDate,
    val until: IsoDate? = null,
    val paid: List<PaidHours>,
    /** Kinds of space that are free during paid hours too. */
    val exempt: List<String> = emptyList(),
    val unknownOn: List<IsoDate>,
)

@Serializable
data class ParkingSource(
    val name: String,
    val url: String,
    val checked: IsoDate,
)

@Serializable
data class ParkingTextToPay(
    val word: String,
    val to: String,
    val zone: String,
)

@Serializable
data class ParkingPay(
    val machine: Boolean,
    val app: String? = null,
    val text: ParkingTextToPay? = null,
)

@Serializable
data class ParkingLot(
    val id: String,
    val terminal: String,
    val spaces: ParkingSpaces,
    val rules: List<ParkingRule>,
    val pay: ParkingPay? = null,
    val source: ParkingSource,
)

/** A garage that validates a rider's parking ticket at the dock or on the boat. */
@Serializable
data class ParkingGarage(
    val id: String,
    val terminal: String,
    val address: String,
    val freeHours: Int,
    val overnight: Boolean,
    val source: ParkingSource,
)

@Serializable
data class ParkingInterval(
    val start: IsoDateTime,
    val end: IsoDateTime,
)

@Serializable
data class ParkingReading(
    val lot: String,
    val spaceType: String,
    val countType: String,
    val value: Int,
    val effectiveCapacity: Int? = null,
    val interval: ParkingInterval,
    val liveUntil: IsoDateTime,
)

@Serializable
data class ParkingLive(
    val status: String,
    val synthetic: Boolean,
    val readings: List<ParkingReading>,
)

/** How full a lot usually is on the weekdays that were counted. */
@Serializable
data class UsualLevels(
    val lot: String,
    val days: List<Int>,
    val from: IsoDate,
    val to: IsoDate,
    val daysCounted: Int,
    val notOn: List<IsoDate>,
    val start: String,
    val stepMinutes: Int,
    val levels: List<Int>,
)

@Serializable
data class ParkingUsual(
    val synthetic: Boolean = false,
    val profiles: List<UsualLevels> = emptyList(),
)

@Serializable
data class ParkingDoc(
    val timeZone: String,
    val lots: List<ParkingLot>,
    /** Empty from servers that predate it. */
    val garages: List<ParkingGarage> = emptyList(),
    val live: ParkingLive,
    /** Empty from servers that predate it. */
    val usual: ParkingUsual = ParkingUsual(),
)
