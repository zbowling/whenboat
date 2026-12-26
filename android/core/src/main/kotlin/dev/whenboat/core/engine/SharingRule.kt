package dev.whenboat.core.engine

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** One kind of data a rider can choose to share. [wire] is saved. */
enum class SharedKind(
    val wire: String,
) {
    Crashes("crashes"),
    Features("features"),
    Distance("distance"),
}

/** What a feature count can name. Never a route or a terminal. */
enum class SharedFeature(
    val wire: String,
) {
    OnMyWay("on-my-way"),
    Reminders("reminders"),
    RouteAlerts("route-alerts"),
    Widget("widget"),
    LiveBoats("live-boats"),
    Timetable("timetable"),
    Directions("directions"),
    Location("location"),

    /** The app was opened. */
    Open("open"),

    /** The app was opened, once a month instead of once a day. */
    OpenMonth("open-month"),
}

private const val MM_PER_MILE = 1_609_344L
private const val MM_PER_METER = 1_000L

/** Where each range ends, in millimeters. */
@Suppress("MagicNumber") // Each number of miles is in the range beside it.
private val SHARED_MILES =
    listOf(
        MM_PER_MILE to "0-1",
        MM_PER_MILE * 2 to "1-2",
        MM_PER_MILE * 5 to "2-5",
        MM_PER_MILE * 10 to "5-10",
        MM_PER_MILE * 20 to "10-20",
    )

/**
 * The rough distance to share for a straight line of [meters], in miles.
 * Flow: docs/flows/sharing.md#send-what-was-shared
 */
fun sharedMiles(meters: Long): String = SHARED_MILES.firstOrNull { (end, _) -> meters * MM_PER_METER < end }?.second ?: "20+"

/** The kinds each version of the recommended set adds, oldest first. Add a new kind as a new version. */
val SHARING_SETS: List<List<String>> =
    listOf(listOf(SharedKind.Crashes, SharedKind.Features, SharedKind.Distance).map { it.wire })

/** The full screen shows this many times to a rider who leaves it without choosing. */
const val SHARING_SCREEN_SHOWS_AT_MOST = 2

/** What the app asks when it opens. */
enum class SharingAsk(
    val wire: String,
) {
    /** Nothing. */
    None("none"),

    /** The full screen with the three choices. */
    Full("full"),

    /** The one question about a newer recommended set. */
    More("more"),
}

/** What the rider did about sharing. */
sealed interface SharingAction {
    data object Recommended : SharingAction

    data object Nothing : SharingAction

    data class Custom(
        val kinds: List<String>,
    ) : SharingAction

    /** The full screen was left without a choice. */
    data object Close : SharingAction

    /** Yes to the question about a newer recommended set. */
    data object Add : SharingAction

    /** No to the question about a newer recommended set. */
    data object Decline : SharingAction

    /** The app store says the rider is under 18. */
    data object Minor : SharingAction
}

/**
 * The rider's choice to help improve WhenBoat, as saved on the device. Nothing is shared until they choose.
 * Kinds are kept as text, so a kind only a newer build knows is ignored rather than losing the choice.
 */
@Serializable
data class SharingChoice(
    val choice: Choice = Choice.NotSet,
    /** The recommended set the rider said yes to; 0 for none. */
    val version: Int = 0,
    /** The switches turned on by hand; read only for [Choice.Custom]. */
    val kinds: List<String> = emptyList(),
    /** How often the full screen was left without a choice. */
    val closed: Int = 0,
    /** The newest recommended set the rider has been asked about. */
    val offered: Int = 0,
) {
    @Serializable
    enum class Choice {
        @SerialName("notSet")
        NotSet,

        @SerialName("recommended")
        Recommended,

        @SerialName("nothing")
        Nothing,

        @SerialName("custom")
        Custom,
    }

    /**
     * The kinds that may be sent.
     * Flow: docs/flows/sharing.md#decide-what-may-be-sent
     */
    fun sends(
        group: AgeGroup,
        sets: List<List<String>> = SHARING_SETS,
    ): List<String> =
        when {
            !group.allowsSharing -> emptyList()
            choice == Choice.Recommended -> sets.take(version).flatten()
            choice == Choice.Custom -> sets.flatten().filter { it in kinds }
            else -> emptyList()
        }

    /**
     * What to ask when the app opens. [setUp]: the rider has a trip. [ordinary]: opened by its icon.
     * Flow: docs/flows/sharing.md#decide-whether-to-ask
     */
    fun ask(
        group: AgeGroup,
        setUp: Boolean,
        ordinary: Boolean,
        onTrip: Boolean,
        sets: List<List<String>> = SHARING_SETS,
    ): SharingAsk =
        when {
            !group.allowsSharing || !setUp || !ordinary || onTrip -> SharingAsk.None
            choice == Choice.NotSet && closed < SHARING_SCREEN_SHOWS_AT_MOST -> SharingAsk.Full
            choice == Choice.Recommended && maxOf(version, offered) < sets.size -> SharingAsk.More
            else -> SharingAsk.None
        }

    /**
     * The choice after the rider did something about it.
     * Flow: docs/flows/sharing.md#save-the-choice
     */
    fun after(
        action: SharingAction,
        sets: List<List<String>> = SHARING_SETS,
    ): SharingChoice =
        when (action) {
            SharingAction.Recommended, SharingAction.Add -> {
                SharingChoice(Choice.Recommended, version = sets.size, offered = sets.size)
            }

            SharingAction.Nothing -> {
                SharingChoice(Choice.Nothing)
            }

            is SharingAction.Custom -> {
                SharingChoice(Choice.Custom, kinds = action.kinds)
            }

            SharingAction.Close -> {
                copy(closed = closed + 1)
            }

            SharingAction.Decline -> {
                copy(offered = sets.size)
            }

            SharingAction.Minor -> {
                if (choice == Choice.NotSet) this else SharingChoice(Choice.Nothing)
            }
        }
}
