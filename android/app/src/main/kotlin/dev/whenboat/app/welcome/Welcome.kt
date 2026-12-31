// The first launch after the trip is set up, and the sheet after an update
// (docs/flows/welcome.md): what this process knows about them. The place the
// rider is at is saved in the settings; the rules are :core's WelcomeState.
package dev.whenboat.app.welcome

import dev.whenboat.app.settings.AppSettings
import dev.whenboat.core.engine.RoutePair
import dev.whenboat.core.engine.WelcomeState
import dev.whenboat.core.engine.absorbPicks
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn

class Welcome(
    /** The settings as read from the disk, never a default standing in for them. */
    settings: Flow<AppSettings>,
    scope: CoroutineScope,
    private val update: ((AppSettings) -> AppSettings) -> Unit,
) {
    /** Null until the settings are read. */
    val state: StateFlow<WelcomeState?> = settings.map { it.welcome }.stateIn(scope, SharingStarted.Eagerly, null)

    private val openedByIcon = MutableStateFlow(false)

    /** Opened by its icon, not from a widget, a notification or a link: those riders want their answer. */
    val ordinary: StateFlow<Boolean> = openedByIcon.asStateFlow()

    private val another = MutableStateFlow(false)

    /** Another question, or this sheet, has shown since the app was opened. */
    val asked: StateFlow<Boolean> = another.asStateFlow()

    /** The sheet after an update is what the rider sees. */
    var newsOnScreen = false

    fun opened(ordinary: Boolean) {
        openedByIcon.value = ordinary
    }

    fun asked() {
        another.value = true
    }

    fun go(change: (WelcomeState) -> WelcomeState) = update { it.copy(welcome = change(it.welcome)) }

    fun newsDone() {
        asked()
        go(WelcomeState::newsDone)
    }

    /** The app left the front. */
    fun left() {
        if (!newsOnScreen) return
        asked()
        go(WelcomeState::newsLeft)
    }

    /** Flow: docs/flows/welcome.md#pin-a-route */
    fun pin(pairs: List<RoutePair>) = update { it.copy(pins = absorbPicks(it.pins, pairs)) }

    /** The pin alone; its alerts are turned off first (ui/YourFerries.kt). */
    fun unpin(pair: RoutePair) = update { it.copy(pins = it.pins - pair) }
}
