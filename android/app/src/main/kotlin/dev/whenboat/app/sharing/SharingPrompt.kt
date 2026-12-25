// Asks the rider once whether to help improve WhenBoat (docs/flows/sharing.md).
// The choice is saved in the settings; the rule is :core's SharingChoice.
package dev.whenboat.app.sharing

import dev.whenboat.app.settings.AppSettings
import dev.whenboat.core.engine.AgeGroup
import dev.whenboat.core.engine.SharingAction
import dev.whenboat.core.engine.SharingAsk
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn

@Suppress("LongParameterList") // Each thing the rule waits for, as its own flow.
class SharingPrompt(
    /** This build has something to share (BuildConfig.SHARING_AVAILABLE) and the profile isn't the demo's. */
    available: Flow<Boolean>,
    /** The settings as read from the disk, never a default standing in for them. */
    settings: Flow<AppSettings>,
    age: Flow<AgeGroup>,
    /** A trip is on screen: the first run is over. */
    setUp: Flow<Boolean>,
    onTrip: Flow<Boolean>,
    scope: CoroutineScope,
    private val update: ((AppSettings) -> AppSettings) -> Unit,
) {
    /** Opened by its icon, and not asked since the app started. */
    private val open = MutableStateFlow(false)

    /** The question is what the rider sees: it waits while they are on another page. */
    var onScreen = false

    /** The screen to show over the answer. */
    val ask: StateFlow<SharingAsk> =
        combine(combine(available, open) { a, o -> a && o }, settings, age, setUp, onTrip) { ready, s, group, up, trip ->
            if (ready) s.sharing.ask(group, setUp = up, ordinary = true, onTrip = trip) else SharingAsk.None
        }.stateIn(scope, SharingStarted.Eagerly, SharingAsk.None)

    /** The app was opened: [ordinary] by its icon, else from a widget, a notification or a link. */
    fun opened(ordinary: Boolean) {
        open.value = ordinary
    }

    /** The rider chose on the screen. */
    fun choose(action: SharingAction) {
        open.value = false
        update { it.copy(sharing = it.sharing.after(action)) }
    }

    /** The screen went away without a choice: Back, or the app left the front. */
    fun left() {
        if (onScreen && ask.value == SharingAsk.Full) choose(SharingAction.Close)
    }
}
