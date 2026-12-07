// The rider's settings, stored as JSON in DataStore with an explicit schema
// version. This is the only file that backup rules include.
package dev.whenboat.app.settings

import dev.whenboat.core.engine.Commute
import dev.whenboat.core.engine.CommuteWindow
import dev.whenboat.core.engine.Direction
import dev.whenboat.core.engine.Override
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.accessTotal
import dev.whenboat.core.engine.validateCommute
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.time.DayOfWeek

const val SETTINGS_SCHEMA_VERSION = 6

/**
 * `Parking and walk to the gate` for a drive whose minutes leave it out, until
 * the rider moves the stepper: what the commute editor shows, so what counts.
 */
const val DEFAULT_PARKING_AND_WALK_MINUTES = 5

/** ISO Monday..Friday, the default commute days. */
val WEEKDAYS: List<Int> = (DayOfWeek.MONDAY.value..DayOfWeek.FRIDAY.value).toList()

@Serializable
enum class ClockPreference {
    @SerialName("system")
    System,

    @SerialName("h12")
    H12,

    @SerialName("h24")
    H24,
}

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
    /** Optional walking estimate inputs the rider typed (path distance, pace). */
    val walkPathMeters: Int? = null,
    val walkPaceKmh: Double? = null,
    /** "Time my walk" samples the rider chose to keep, in seconds. */
    val walkSamplesSeconds: List<Long> = emptyList(),
) {
    /**
     * A drive's parking when its minutes leave it out: the rider's number, else
     * the [DEFAULT_PARKING_AND_WALK_MINUTES] the editor shows (an earlier build
     * saved no number until the stepper moved, and those minutes counted as 0).
     * Null for anything else.
     */
    val parkingMinutes: Int?
        get() =
            (parkingAndWalkMinutes ?: DEFAULT_PARKING_AND_WALK_MINUTES).takeIf {
                mode == AccessMode.Drive && includesParkingAndWalk == false
            }

    val totalAccessMinutes: Int get() = accessTotal(mode.wire, minutes, includesParkingAndWalk, parkingMinutes).totalMinutes

    fun toWindow(placeLabel: String) = CommuteWindow(start, end, totalAccessMinutes, marginMinutes, mode.wire, placeLabel)
}

@Serializable
data class CommuteSettings(
    val id: String,
    val name: String,
    val region: String = "sfbay",
    /**
     * Unused. Earlier builds stored the region's first operator here; it stays so
     * their saved commutes read back unchanged. A commute's operators are its
     * terminals' (`pairOperators`), never a stored choice.
     */
    val operatorId: String? = null,
    val home: String,
    val work: String,
    val days: List<Int> = WEEKDAYS,
    val morning: WindowSettings = WindowSettings(start = "06:30", end = "10:00"),
    val evening: WindowSettings = WindowSettings(start = "16:00", end = "19:30"),
) {
    fun window(direction: Direction) = if (direction == Direction.Morning) morning else evening

    fun toCommute(timeZone: String) =
        Commute(
            id = id,
            name = name,
            timeZone = timeZone,
            days = days,
            home = home,
            work = work,
            morning = morning.toWindow(placeLabel = "home"),
            evening = evening.toWindow(placeLabel = "work"),
        )

    /** The engine's reasons this commute can't be saved, in display order; empty when it can. */
    fun problems(): List<String> = validateCommute(days, home, work, morning.toWindow("home"), evening.toWindow("work"))
}

@Serializable
data class BrowseSettings(
    val from: String? = null,
    val to: String? = null,
    /** Assumed minutes to the terminal while browsing without a commute (10 + 5, as on Apple and the web). */
    val accessMinutes: Int = 10,
    val marginMinutes: Int = 5,
    /**
     * `Getting there when browsing` (Woodstock: `Getting there`): how a
     * location estimate gets there, [AccessMode.Walk] or [AccessMode.Drive]
     * only (since v5). Commutes use each window's own mode.
     */
    val mode: AccessMode = AccessMode.Walk,
    /**
     * `Parking and walk to the gate` for a drive estimate while browsing; null
     * until the rider sets it, and then the terminal's usual value (the travel
     * table's) applies (since v5).
     */
    val parkingMinutes: Int? = null,
)

@Serializable
data class AppSettings(
    val schemaVersion: Int = SETTINGS_SCHEMA_VERSION,
    val commutes: List<CommuteSettings> = emptyList(),
    val defaultCommuteId: String? = null,
    /** Manual direction flips, per commute id. Each expires at the next window end. */
    val overrides: Map<String, Override> = emptyMap(),
    val browse: BrowseSettings = BrowseSettings(),
    val clock: ClockPreference = ClockPreference.System,
    /**
     * "Share anonymous route counts": opt-in, so off until the rider turns it
     * on (since v4; earlier builds defaulted it on, and v4 turns every stored
     * value off). Read only when BuildConfig.TELEMETRY_AVAILABLE; v1 has no
     * switch, so it stays off.
     */
    val telemetryEnabled: Boolean = false,
    /** Reminder preference: horn or quiet alerts by default. */
    val reminderSound: ReminderSound = ReminderSound.Horn,
    /** Optional quiet routine heads-up inside commute windows. Off by default. */
    val headsUp: Boolean = false,
    /**
     * The rider's minutes to a terminal, by terminal id, for routes from it
     * that aren't a commute direction (instead of [BrowseSettings.accessMinutes]).
     * Woodstock's "Time to Alameda Landing" and "Time to Jack London Square"
     * (since v3); WhenBoat doesn't set it, so it stays empty there.
     */
    val minutesToTerminal: Map<String, Int> = emptyMap(),
    /**
     * `Estimate from my location` (docs/domain/travel-time.md, "Opt-in and
     * permissions"): off by default (since v5). Only the switch is stored:
     * a position, a band or a hold never is. Reset turns it off.
     */
    val estimateFromLocation: Boolean = false,
    /**
     * `Wave motion` (Settings → Display; DRAFT motion spec §7): on by default
     * (since v6). Off, the panel's wave and boats stay still while the
     * timetable steps and sail-offs still run. Reset turns it back on.
     */
    val waveMotion: Boolean = true,
) {
    val defaultCommute: CommuteSettings?
        get() = commutes.firstOrNull { it.id == defaultCommuteId } ?: commutes.firstOrNull()
}
