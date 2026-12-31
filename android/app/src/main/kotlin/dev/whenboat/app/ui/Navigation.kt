package dev.whenboat.app.ui

import android.net.Uri
import androidx.core.net.toUri
import dev.whenboat.app.BuildConfig
import dev.whenboat.app.Variant
import dev.whenboat.app.data.StoreJson
import dev.whenboat.app.data.isIsoDate
import dev.whenboat.app.reminders.ArmOutcome
import dev.whenboat.app.settings.AccessMode
import dev.whenboat.app.settings.CommuteSettings
import dev.whenboat.core.engine.BoatLink
import dev.whenboat.core.engine.Direction
import dev.whenboat.core.engine.FootnoteSegment
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.SeenSailing
import dev.whenboat.core.engine.parseBoatLink
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.sameSailing
import dev.whenboat.core.model.DepartureBoard
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
sealed interface Screen {
    @Serializable
    @SerialName("main")
    data object Main : Screen

    @Serializable
    @SerialName("timetable")
    data class Timetable(
        val from: String,
        val to: String,
        val date: String?,
        /** The sailing whose row it opens at, highlighted: a tapped alert's. */
        val focus: String? = null,
    ) : Screen

    @Serializable
    @SerialName("editCommute")
    data class EditCommute(
        val id: String?,
    ) : Screen

    /** Settings' `Trips WhenBoat remembers`. */
    @Serializable
    @SerialName("tripMemory")
    data object TripMemory : Screen
}

/** "Remind me to leave" sheet inputs. Derived values are computed at render time. */
data class SheetState(
    val fromId: String,
    val toId: String,
    val date: String,
    val sailingId: String,
    val accessMinutes: Int,
    val marginMinutes: Int,
    val mode: AccessMode?,
    val sound: ReminderSound,
    val outcome: ArmOutcome? = null,
    val busy: Boolean = false,
    /**
     * Why the travel stepper starts where it does, when location set its
     * default (the engine's sheetAccessMinutes caption: the band label, the
     * attribution, any demo marker); empty otherwise, and once the rider
     * changes the stepper.
     */
    val caption: List<FootnoteSegment> = emptyList(),
    /** The default without location (the armed minutes, else `T`): what a saved sheet keeps instead of a location-set default. */
    val typedAccessMinutes: Int = accessMinutes,
    /**
     * The tile or `Remind me` opened this sailing because of a hold in memory
     * (remindTarget), not the typed one: a location-derived choice, so the
     * sheet is never saved.
     */
    val chosenByLocation: Boolean = false,
    /** The timetable departure the sheet last showed, or its alert saved; null until a board has listed the sailing. */
    val scheduledDeparture: String? = null,
) {
    /** The sailing as last shown, to find it, or the boats after it, on another board. */
    val seen: SeenSailing get() = SeenSailing(sailingId, date, scheduledDeparture?.let(::parseInstant))

    /** This about the same sailing as [board] lists it, maybe under a new trip id; unchanged when it is gone. */
    fun following(board: DepartureBoard): SheetState =
        sameSailing(board, seen)?.let { copy(sailingId = it.id, scheduledDeparture = it.scheduledDeparture) } ?: this
}

/** A tiny back stack; the app has a few screens and no nested graphs. */
class Navigator {
    private val state = MutableStateFlow<List<Screen>>(listOf(Screen.Main))
    val stack: StateFlow<List<Screen>> = state.asStateFlow()

    private val returned = MutableStateFlow<Screen?>(null)

    /**
     * The screen the last Back (or save, or delete) closed, until the screen
     * underneath has put focus back on the control that opened it
     * ([focusReturned]).
     */
    val returnedFrom: StateFlow<Screen?> = returned.asStateFlow()

    fun push(screen: Screen) {
        returned.value = null
        state.value = state.value + screen
    }

    fun pop(): Boolean {
        if (state.value.size <= 1) return false
        returned.value = state.value.last()
        state.value = state.value.dropLast(1)
        return true
    }

    fun focusReturned() {
        returned.value = null
    }

    fun reset(vararg screens: Screen) {
        returned.value = null
        state.value = listOf(Screen.Main) + screens
    }

    /** Back to where the rider was before Android ended the process in the background. */
    fun restore(screens: List<Screen>) {
        returned.value = null
        state.value = listOf(Screen.Main) + screens.filterNot { it == Screen.Main }
    }
}

/** A sheet's inputs as saved across process death (the OS outcome is not: it is re-asked). */
@Serializable
data class SavedSheet(
    val fromId: String,
    val toId: String,
    val date: String,
    val sailingId: String,
    val accessMinutes: Int,
    val marginMinutes: Int,
    val mode: AccessMode?,
    val sound: ReminderSound,
    val scheduledDeparture: String? = null,
) {
    fun toState() =
        SheetState(
            fromId,
            toId,
            date,
            sailingId,
            accessMinutes,
            marginMinutes,
            mode,
            sound,
            scheduledDeparture = scheduledDeparture,
        )

    companion object {
        /**
         * What the activity's saved state keeps of [s]: nothing for a sheet
         * whose sailing location chose ([SheetState.chosenByLocation]), so
         * process death closes it and the main screen shows; otherwise [of].
         */
        fun kept(s: SheetState?): SavedSheet? = s?.takeUnless { it.chosenByLocation }?.let(::of)

        /**
         * A default location set (a caption shows) is never saved: the saved
         * state keeps the typed default instead, so no location-derived number
         * reaches the activity's saved state. Minutes the rider chose are theirs.
         */
        fun of(s: SheetState) =
            SavedSheet(
                s.fromId,
                s.toId,
                s.date,
                s.sailingId,
                if (s.caption.isEmpty()) s.accessMinutes else s.typedAccessMinutes,
                s.marginMinutes,
                s.mode,
                s.sound,
                s.scheduledDeparture,
            )
    }
}

/**
 * The screen stack, an open reminder sheet and an unsaved commute draft, kept
 * in the activity's saved state so a rider who switches apps comes back to the
 * same place even if Android ended the process meanwhile.
 */
@Serializable
data class SavedUi(
    val stack: List<Screen>,
    val sheet: SavedSheet? = null,
    val editing: CommuteSettings? = null,
    /** The Settings tab was chosen. */
    val settingsTab: Boolean = false,
) {
    fun encode(): String = StoreJson.encodeToString(serializer(), this)

    companion object {
        fun decode(text: String?): SavedUi? = text?.let { runCatching { StoreJson.decodeFromString(serializer(), it) }.getOrNull() }
    }
}

/**
 * `whenboat://board?from=…&to=…[&commute=…][&auto=1]` and `whenboat://sailing/{id}`.
 * A shared boat's address, `https://whenboat.app/boat/…`, is the one https link
 * read (docs/platforms/android.md "Deep links"). `MainActivity` is exported, so
 * any other can come in an explicit intent, and it is ignored. App
 * shortcuts and the Quick Settings tile also send `whenboat://commute/{evening|morning}`
 * and `whenboat://remind[?sailing={id}]` in explicit intents; those hosts are
 * not in the manifest's intent filter, so browsers can't open them.
 * Woodstock uses its own scheme (`woodstock://board…`, `woodstock://sailing/{id}`,
 * [Variant.linkScheme]) in explicit intents only: it claims no scheme or host,
 * so it parses none of the shortcut and
 * tile links ([Variant.commuteSurfaces]). Which pairs a parsed link may show is
 * the view model's check ([BrowseRoute.inProduct]), as links come from anywhere.
 */
sealed interface DeepLink {
    data class Board(
        val from: String,
        val to: String,
        val commute: String?,
        /**
         * The link is a widget's own (`&auto=1`): it opens the main screen on
         * the trip the app chooses and is never a pick, as the commute id made
         * a widget's link the automatic commute view (commute-model.md "A
         * manual pick": only an explicit open of a pair is one).
         */
        val auto: Boolean = false,
        /**
         * A route alert's tap (`&either=1`): the pair in either direction. The
         * trip the app chooses is shown when it runs between the same two.
         */
        val eitherWay: Boolean = false,
    ) : DeepLink

    /** A tapped alert, countdown or removal notice: the full timetable at the sailing's row, with nothing over it. */
    data class Sailing(
        val id: String,
    ) : DeepLink

    /** "Evening commute" / "Morning commute": the default commute in that direction. */
    data class Commute(
        val direction: Direction,
    ) : DeepLink

    /** "Remind me for the next boat": the reminder sheet for [sailingId], or for the answer's boat. */
    data class Remind(
        val sailingId: String?,
    ) : DeepLink

    /** A boat someone shared: `https://whenboat.app/boat/vela?to=…&due=…`. */
    data class Boat(
        val link: BoatLink,
    ) : DeepLink

    /** Parts of a sailing id `{region}:{serviceDate}:{tripId}:{from}:{to}` (trip ids may contain ':'). */
    data class SailingParts(
        val date: String,
        val from: String,
        val to: String,
    )

    companion object {
        private const val MIN_SAILING_ID_PARTS = 5

        fun parse(uri: Uri): DeepLink? {
            val segments = uri.pathSegments
            val (target, id) =
                when (uri.scheme) {
                    Variant.current.linkScheme -> uri.host to segments.firstOrNull()
                    else -> null to null
                }
            val from = uri.getQueryParameter("from")
            val to = uri.getQueryParameter("to")
            return when {
                target == "board" && from != null && to != null -> {
                    Board(
                        from,
                        to,
                        uri.getQueryParameter("commute"),
                        uri.getQueryParameter("auto") == "1",
                        uri.getQueryParameter("either") == "1",
                    )
                }

                target == "sailing" && id != null -> {
                    Sailing(id)
                }

                uri.scheme == Variant.current.linkScheme && Variant.current.commuteSurfaces -> {
                    internal(uri, target, id)
                }

                // WhenBoat only: Woodstock shows one boat.
                else -> {
                    parseBoatLink(uri.toString(), listOf(BuildConfig.BOARD_ORIGIN))
                        ?.takeIf { Variant.current == Variant.WhenBoat }
                        ?.let(::Boat)
                }
            }
        }

        /** Shortcut and tile links, which only arrive in explicit intents (WhenBoat only: Woodstock has neither). */
        private fun internal(
            uri: Uri,
            target: String?,
            id: String?,
        ): DeepLink? =
            when {
                target == "commute" && id == "evening" -> Commute(Direction.Evening)
                target == "commute" && id == "morning" -> Commute(Direction.Morning)
                target == "remind" -> Remind(uri.getQueryParameter("sailing"))
                else -> null
            }

        /** The app's own link to a sailing (a notification's tap): `whenboat://sailing/{id}`. */
        fun sailingLink(id: String): Uri = "${Variant.current.linkScheme}://sailing/${Uri.encode(id)}".toUri()

        /**
         * The app's own link to a route (a widget's or a route alert's tap):
         * `whenboat://board?from=…&to=…[&commute=…][&auto=1][&either=1]`, or just `whenboat://board`.
         */
        fun boardLink(
            from: String? = null,
            to: String? = null,
            commute: String? = null,
            auto: Boolean = false,
            eitherWay: Boolean = false,
        ): String {
            val query =
                listOfNotNull(
                    from?.let { "from=$it" },
                    to?.let { "to=$it" },
                    commute?.let { "commute=$it" },
                    "auto=1".takeIf { auto },
                    "either=1".takeIf { eitherWay },
                )
            return "${Variant.current.linkScheme}://board" + if (query.isEmpty()) "" else query.joinToString("&", prefix = "?")
        }

        /** Null unless [id] has all its parts and a real service date (links come from anywhere). */
        fun sailingParts(id: String): SailingParts? {
            val parts = id.split(":")
            if (parts.size < MIN_SAILING_ID_PARTS || !isIsoDate(parts[1])) return null
            return SailingParts(parts[1], parts[parts.size - 2], parts.last())
        }
    }
}
