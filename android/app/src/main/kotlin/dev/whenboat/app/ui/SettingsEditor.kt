package dev.whenboat.app.ui

import dev.whenboat.app.AppGraph
import dev.whenboat.app.Profile
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.settings.AppSettings
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

/** Settings edits. Every change re-runs the reminders and widgets via the graph. */
class SettingsEditor(
    private val graph: AppGraph,
    private val profile: StateFlow<Profile>,
    private val scope: CoroutineScope,
    /** Called when the shown route should return to the automatic commute. */
    private val onRouteReset: () -> Unit,
) {
    fun update(transform: (AppSettings) -> AppSettings) {
        scope.launch {
            val p = profile.value
            p.settings.update(transform)
            graph.afterDataChange(p)
        }
    }

    fun resetAll(done: () -> Unit) {
        scope.launch {
            graph.resetAll()
            onRouteReset()
            done()
        }
    }

    fun setDemo(on: Boolean) {
        scope.launch {
            graph.setDemo(if (on) DemoConfig() else null)
            onRouteReset()
        }
    }
}
