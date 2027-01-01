// The rider's settings, stored as JSON in DataStore with an explicit schema
// version. This is the only file that backup rules include.
package dev.whenboat.app.settings

import dev.whenboat.app.Variant
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.PaceTuning
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.RoutePair
import dev.whenboat.core.engine.SharingChoice
import dev.whenboat.core.engine.WelcomeState
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.time.Instant

const val SETTINGS_SCHEMA_VERSION = 11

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
data class AppSettings(
    val schemaVersion: Int = SETTINGS_SCHEMA_VERSION,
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
    /**
     * `Wave motion` (Settings → Display; motion spec §7): on by default
     * (since v6). Off, the panel's wave and boats stay still while the
     * timetable steps and sail-offs still run. Reset turns it back on.
     */
    val waveMotion: Boolean = true,
    /** `Light on the 3D map` (Settings → Display): a `MapLight` id. One this build doesn't know reads as daylight. */
    val mapLight: String = "day",
    /**
     * Always on: the trip comes from the commute model (docs/domain/commute-model.md; since v7). Nothing here reads
     * it. It is stored because builds 1.0 to 1.3 show the trip only when it is true.
     */
    val tripModel: Boolean = true,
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
    /**
     * The file held keys an older version left, dropped as it was read (`SettingsMigrations.withoutTheOldCopy`).
     * DataStore writes only a value that changed, so the app writes this one false once and they leave the disk
     * (`AppGraph.settleTrips`).
     */
    val pendingCleanup: Boolean = false,
    /** `Help improve WhenBoat` (docs/flows/sharing.md): nothing until the rider chooses. Reset asks again. */
    val sharing: SharingChoice = SharingChoice(),
    /** How far the first launch is, and the news the rider has seen (docs/flows/welcome.md). Reset starts over. */
    val welcome: WelcomeState = WelcomeState(),
    /** `Your ferries`: the routes the rider pinned, in the order they did. On this phone only. */
    val pins: List<RoutePair> = emptyList(),
) {
    companion object {
        /** A new install, Reset, or an unreadable file: the commute model with every default ([variant]'s buffer). */
        fun fresh(variant: Variant = Variant.current): AppSettings = AppSettings(bufferMinutes = variant.bufferDefaultMinutes)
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
 * switch, and only once this device's setup ask was
 * answered ([askedAt], the device file's), as on iOS. A restore brings
 * `useLocation` back without the device file (trips.json isn't backed up), so
 * no fix runs behind `Where are you leaving from?` before the rider answers it.
 */
fun AppSettings.locationSwitchOn(askedAt: Instant?): Boolean = useLocation && askedAt != null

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
 * rider is told once, so nothing goes silently. Each part is deleted once it
 * has been used ([settled], [afterNote]).
 */
@Serializable
data class CarryOver(
    val pending: Boolean = true,
    val locationWasOn: Boolean = false,
    /** Seeded trips: the migrated commute's two directions and a browsed pair. Empty once they are in the device file. */
    val trips: List<SeededTrip> = emptyList(),
    /** Commutes that are no longer kept as commutes, as `home ⇄ work` terminal ids (named when shown). */
    val dropped: List<String> = emptyList(),
    /** What else the note lists: `headsUpRetired`, `parking`, `walkTiming`, `labels`. */
    val notes: List<String> = emptyList(),
    /** The rider has seen (and closed) the note. */
    val seen: Boolean = false,
) {
    /** The rider has read the note: what it listed goes. */
    fun afterNote(): CarryOver = copy(seen = true, dropped = emptyList(), notes = emptyList())

    /** The device file has the seeded trips: this copy of them goes. */
    fun settled(): CarryOver = copy(pending = false, trips = emptyList())
}

@Serializable
data class SeededTrip(
    val from: String,
    val to: String,
    /** Minutes of the terminal's day, rounded down to 15. */
    val at: Int,
    val picked: Boolean = false,
)
