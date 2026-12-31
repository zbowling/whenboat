// The rider's settings, stored as JSON in DataStore with an explicit schema
// version. This is the only file that backup rules include.
package dev.whenboat.app.settings

import dev.whenboat.app.Variant
import dev.whenboat.core.engine.Commute
import dev.whenboat.core.engine.CommuteWindow
import dev.whenboat.core.engine.Direction
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.Override
import dev.whenboat.core.engine.PaceTuning
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.RoutePair
import dev.whenboat.core.engine.SharingChoice
import dev.whenboat.core.engine.WelcomeState
import dev.whenboat.core.engine.accessTotal
import dev.whenboat.core.engine.validateCommute
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.time.DayOfWeek
import java.time.Instant

const val SETTINGS_SCHEMA_VERSION = 10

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
    fun problems(lang: String = ENGLISH): List<String> =
        validateCommute(days, home, work, morning.toWindow("home"), evening.toWindow("work"), lang)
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
     * `Wave motion` (Settings → Display; motion spec §7): on by default
     * (since v6). Off, the panel's wave and boats stay still while the
     * timetable steps and sail-offs still run. Reset turns it back on.
     */
    val waveMotion: Boolean = true,
    /** `Light on the 3D map` (Settings → Display): a `MapLight` id. One this build doesn't know reads as daylight. */
    val mapLight: String = "day",
    /**
     * The commute model (docs/domain/commute-model.md; since v7): the trip on
     * screen comes from `chooseTrip`, the time to the terminal from the pace,
     * the buffer and the usual time, and [commutes], [defaultCommuteId],
     * [overrides], [browse], [minutesToTerminal], [estimateFromLocation] and
     * [headsUp] above are a legacy passthrough, kept for a downgrade and not
     * read. Every stored file has it on (the v7 migration and [fresh]); only
     * an `AppSettings()` built in code (the commute-era tests) has the old
     * shape.
     */
    val tripModel: Boolean = false,
    /** `Use my location`: the rider's wish. The OS grant is never stored; the switch reads on only with both. */
    val useLocation: Boolean = false,
    /** `Your pace`: a step id of `:core` PaceSteps (`quick`, `usual`, `unhurried`); an unknown one counts as 100%. */
    val pace: String = "usual",
    /**
     * `Arrive early`: minutes added to every leave-by, 0…30. A new install
     * ([fresh]) starts at the variant's default (WhenBoat 5, Woodstock 2). A
     * 0 stored at v7 (when the default was 0) becomes that default once
     * (`SettingsMigrations` v7 to v8); any other stored value, and a 0 chosen
     * since, is the rider's and is kept.
     */
    val bufferMinutes: Int = PaceTuning.BUFFER_DEFAULT_MINUTES,
    /**
     * `Getting there`: `walk`, `bike`, `drive` or `other` (`:core` GettingThere); WhenBoat never assumes a car. The
     * DEFAULT for a terminal with no way of its own ([TerminalTime.gettingThere], read through
     * [gettingThereFrom]). A stored `auto` (`Walk or drive`, removed in 1.1) becomes per-terminal choices in
     * v10 ([pendingGettingThereMigration]); any value `:core` doesn't know reads as walk.
     */
    val gettingThere: String = "walk",
    /**
     * The rider has chosen how they get there (Settings' `Getting there` or the
     * main screen's row). Nothing reads it; it is kept so a rider who chose can
     * be told from one who never did.
     */
    val gettingThereAsked: Boolean = false,
    /** A time the rider chose to a terminal (or one migration carried over), and whether they get there their own way. */
    val terminals: Map<String, TerminalTime> = emptyMap(),
    /**
     * A time the rider had set for every route without a commute (the old
     * browse time, when they changed it): the typed time to any terminal with
     * none of its own in [terminals], so no route's leave-by moves later.
     * Null for a new install.
     */
    val carriedMinutes: Int? = null,
    /** The fallback's pick or the migrated commute: the trip shown until the trip memory has entries. */
    val seed: TripSeed? = null,
    /** What the v7 migration still owes the device file (seeded entries, setup shown), and what it dropped. */
    val carryOver: CarryOver? = null,
    /**
     * What the v10 step still owes: a stored `auto` became walk, with Drive at every `drove` terminal; Drive at each
     * terminal the trip memory (the device file, which the settings migration can't read) shows the rider drove to
     * is applied once by the app (`AppGraph.settleTrips`). Until then those terminals read the walk.
     */
    val pendingGettingThereMigration: Boolean = false,
    /** `Help improve WhenBoat` (docs/flows/sharing.md): nothing until the rider chooses. Reset asks again. */
    val sharing: SharingChoice = SharingChoice(),
    /** How far the first launch is, and the news the rider has seen (docs/flows/welcome.md). Reset starts over. */
    val welcome: WelcomeState = WelcomeState(),
    /** `Your ferries`: the routes the rider pinned, in the order they did. On this phone only. */
    val pins: List<RoutePair> = emptyList(),
) {
    val defaultCommute: CommuteSettings?
        get() = commutes.firstOrNull { it.id == defaultCommuteId } ?: commutes.firstOrNull()

    companion object {
        /** A new install, Reset, or an unreadable file: the commute model with every default ([variant]'s buffer). */
        fun fresh(variant: Variant = Variant.current): AppSettings =
            AppSettings(tripModel = true, bufferMinutes = variant.bufferDefaultMinutes)
    }
}

@Serializable
data class TerminalTime(
    val typedMinutes: Int? = null,
    val ownTime: Boolean = false,
    /**
     * The typed time was a drive (a migrated commute leg by car, its parking
     * included): it stays a drive's time, whatever `Getting there` says. The
     * boarding line adds no minutes to it.
     */
    val drove: Boolean = false,
    /**
     * The rider's way of getting to this terminal: the main screen's row and Settings write it for the trip's
     * FROM. Null: [AppSettings.gettingThere], the default. A value this build doesn't know is kept as stored
     * and read as walk.
     */
    val gettingThere: String? = null,
)

/**
 * Whether location may run (fixes on the main screen, a trip's location): the
 * switch, and in the commute model only once this device's setup ask was
 * answered ([askedAt], the device file's), as on iOS. A restore brings
 * `useLocation` back without the device file (trips.json isn't backed up), so
 * no fix runs behind `Where are you leaving from?` before the rider answers it.
 */
fun AppSettings.locationSwitchOn(askedAt: Instant?): Boolean = if (tripModel) useLocation && askedAt != null else estimateFromLocation

/**
 * The typed time to [id]: the terminal's own, else the one carried for every other terminal; null with neither. A
 * terminal with only a way of getting there of its own still reads the carried time.
 */
fun AppSettings.typedTime(id: String): TerminalTime? {
    val own = terminals[id]
    val carried = carriedMinutes ?: return own
    return when {
        own == null -> TerminalTime(typedMinutes = carried)
        own.typedMinutes == null && !own.ownTime -> own.copy(typedMinutes = carried)
        else -> own
    }
}

/** The way of getting to [id]: its own choice, else the default (pace `gettingThereFor`). Every reader goes through this. */
fun AppSettings.gettingThereFrom(id: String): GettingThere =
    GettingThere.forTerminal(terminals[id]?.gettingThere, GettingThere.of(gettingThere))

/**
 * The way of getting to [id] as the main screen's mode row shows it: `Custom time` where the rider reaches it
 * their own way (`ownTime`), else [gettingThereFrom]. The location side ([dev.whenboat.app.ui.tripSide]) and
 * directions read it.
 */
fun AppSettings.shownGettingThere(id: String): GettingThere =
    if (typedTime(id)?.ownTime == true) GettingThere.Other else gettingThereFrom(id)

@Serializable
data class TripSeed(
    val from: String,
    val to: String,
)

/**
 * What the v7 migration found. [pending] until the app has written its
 * device-file part (the seeded trips; setup counted as shown when location
 * was already on and is still granted). [dropped] and [notes] are what the
 * rider is told once in Settings, so nothing goes silently.
 */
@Serializable
data class CarryOver(
    val pending: Boolean = true,
    val locationWasOn: Boolean = false,
    /** Seeded trips: the migrated commute's two directions and a browsed pair. */
    val trips: List<SeededTrip> = emptyList(),
    /** Commutes that are no longer kept as commutes, as `home ⇄ work` terminal ids (named when shown). */
    val dropped: List<String> = emptyList(),
    /** `headsUpRetired`, `parking`, `walkTiming`, `labels`. */
    val notes: List<String> = emptyList(),
    /** The rider has seen (and closed) the note. */
    val seen: Boolean = false,
)

@Serializable
data class SeededTrip(
    val from: String,
    val to: String,
    /** Minutes of the terminal's day, rounded down to 15. */
    val at: Int,
    val picked: Boolean = false,
)
