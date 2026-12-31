package dev.whenboat.app.ui

import dev.whenboat.app.AppGraph
import dev.whenboat.app.Profile
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.settings.AppSettings
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

/**
 * Saves each change the rider makes in Settings. Every change re-runs the
 * reminders and widgets via the graph.
 *
 * Rules: docs/platforms/android.md.
 */
class SettingsEditor(
    private val graph: AppGraph,
    private val profile: StateFlow<Profile>,
    private val scope: CoroutineScope,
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
            done()
        }
    }

    fun setDemo(on: Boolean) {
        scope.launch {
            graph.setDemo(if (on) DemoConfig() else null)
        }
    }
}
