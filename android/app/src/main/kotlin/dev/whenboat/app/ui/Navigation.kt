package dev.whenboat.app.ui

import android.net.Uri
import dev.whenboat.app.reminders.ArmOutcome
import dev.whenboat.app.settings.AccessMode
import dev.whenboat.core.engine.ReminderSound
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

sealed interface Screen {
    data object Main : Screen

    data class Timetable(
        val from: String,
        val to: String,
        val date: String?,
    ) : Screen

    data object Settings : Screen

    data class EditCommute(
        val id: String?,
    ) : Screen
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
)

/** A tiny back stack; the app has four screens and no nested graphs. */
class Navigator {
    private val state = MutableStateFlow<List<Screen>>(listOf(Screen.Main))
    val stack: StateFlow<List<Screen>> = state.asStateFlow()

    fun push(screen: Screen) {
        state.value = state.value + screen
    }

    fun pop(): Boolean {
        if (state.value.size <= 1) return false
        state.value = state.value.dropLast(1)
        return true
    }

    fun reset(vararg screens: Screen) {
        state.value = listOf(Screen.Main) + screens
    }
}

/**
 * `whenboat://board?from=…&to=…[&commute=…]`, `whenboat://sailing/{id}`, and the
 * same paths on the verified https host (`/board`, `/sailing/{id}`).
 */
sealed interface DeepLink {
    data class Board(
        val from: String,
        val to: String,
        val commute: String?,
    ) : DeepLink

    data class Sailing(
        val id: String,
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
                    "whenboat" -> uri.host to segments.firstOrNull()
                    "https" -> segments.firstOrNull() to segments.getOrNull(1)
                    else -> null to null
                }
            val from = uri.getQueryParameter("from")
            val to = uri.getQueryParameter("to")
            return when {
                target == "board" && from != null && to != null -> Board(from, to, uri.getQueryParameter("commute"))
                target == "sailing" && id != null -> Sailing(id)
                else -> null
            }
        }

        fun sailingParts(id: String): SailingParts? {
            val parts = id.split(":")
            return if (parts.size < MIN_SAILING_ID_PARTS) null else SailingParts(parts[1], parts[parts.size - 2], parts.last())
        }
    }
}
