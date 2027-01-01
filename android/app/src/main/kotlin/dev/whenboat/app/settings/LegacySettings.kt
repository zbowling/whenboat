// The settings of versions before the commute model, as the migration reads
// them: saved commutes, the browsed route and Woodstock's minutes to each
// dock. Read once, by TripMigration.kt, and never written:
// `SettingsMigrations.withoutTheOldCopy` drops the old keys as the file is
// read, and `AppGraph.settleTrips` has it saved without them at the same start.
// Rules: docs/domain/commute-model.md#8-migration-from-todays-commutes.
package dev.whenboat.app.settings

import dev.whenboat.core.engine.accessTotal
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull

/**
 * The parking and walk to the gate a stored commute's drive counts when its
 * minutes leave it out and the file holds no number of the rider's.
 */
const val DEFAULT_PARKING_AND_WALK_MINUTES = 5

@Serializable
enum class AccessMode(
    val wire: String,
) {
    @SerialName("walk")
    Walk("walk"),

    @SerialName("bike")
    Bike("bike"),

    @SerialName("drive")
    Drive("drive"),

    @SerialName("transit")
    Transit("transit"),

    @SerialName("other")
    Other("other"),
}

/** One direction of a saved commute. */
@Serializable
data class WindowSettings(
    /** `HH:MM` operator time, inclusive. */
    val start: String,
    /** `HH:MM` operator time, exclusive. */
    val end: String,
    val mode: AccessMode = AccessMode.Walk,
    /** Minutes the rider entered for [mode]. */
    val minutes: Int = 15,
    /** Drive only: do [minutes] already include parking and the walk to the gate? */
    val includesParkingAndWalk: Boolean? = null,
    val parkingAndWalkMinutes: Int? = null,
    val marginMinutes: Int = 5,
    /** A walking estimate's path, when the rider had typed one. Only the one-time note reads it. */
    val walkPathMeters: Int? = null,
    /** The timed walks, in seconds. Only the one-time note asks whether there were any. */
    val walkSamplesSeconds: JsonElement? = null,
) {
    val walkWasTimed: Boolean get() = !(walkSamplesSeconds as? JsonArray).isNullOrEmpty()

    /**
     * A drive's parking when its minutes leave it out: the rider's number, else
     * the [DEFAULT_PARKING_AND_WALK_MINUTES] they were shown. Null for
     * anything else.
     */
    val parkingMinutes: Int?
        get() =
            (parkingAndWalkMinutes ?: DEFAULT_PARKING_AND_WALK_MINUTES).takeIf {
                mode == AccessMode.Drive && includesParkingAndWalk == false
            }

    val totalAccessMinutes: Int get() = accessTotal(mode.wire, minutes, includesParkingAndWalk, parkingMinutes).totalMinutes
}

@Serializable
data class CommuteSettings(
    val id: String,
    /** Terminal ids. */
    val home: String,
    val work: String,
    val morning: WindowSettings = WindowSettings(start = "06:30", end = "10:00"),
    val evening: WindowSettings = WindowSettings(start = "16:00", end = "19:30"),
)

/** The route picked without a commute, and the time that counted for every such route. */
@Serializable
data class BrowseSettings(
    val from: String? = null,
    val to: String? = null,
    val accessMinutes: Int = 10,
    val marginMinutes: Int = 5,
    /** How a location estimate got there: walk or drive. */
    val mode: AccessMode = AccessMode.Walk,
    /** The rider's own `Parking and walk to the gate`. */
    val parkingMinutes: Int? = null,
)

/** A stored file of schema 6, whatever version it started as. */
@Serializable
data class LegacySettings(
    val commutes: List<CommuteSettings> = emptyList(),
    val defaultCommuteId: String? = null,
    val browse: BrowseSettings = BrowseSettings(),
    /** Woodstock's time to each dock, by terminal id. */
    val minutesToTerminal: Map<String, Int> = emptyMap(),
    /** `Estimate from my location`. */
    val estimateFromLocation: Boolean = false,
    /** The heads-up's switch. Only the one-time note reads it. */
    val headsUp: JsonElement? = null,
) {
    val hadHeadsUp: Boolean get() = (headsUp as? JsonPrimitive)?.booleanOrNull == true

    val defaultCommute: CommuteSettings?
        get() = commutes.firstOrNull { it.id == defaultCommuteId } ?: commutes.firstOrNull()
}
