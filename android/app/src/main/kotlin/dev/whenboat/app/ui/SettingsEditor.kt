package dev.whenboat.app.ui

import dev.whenboat.app.AppGraph
import dev.whenboat.app.Profile
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.CommuteSettings
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

/** Settings and commute edits. Every change re-runs reminders/widget/heads-up via the graph. */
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

    /** Saves [c] unless the engine's commute validation finds a problem. Returns whether it saved. */
    fun saveCommute(
        c: CommuteSettings,
        makeDefault: Boolean,
    ): Boolean {
        if (c.problems().isNotEmpty()) return false
        update { s ->
            val list = if (s.commutes.any { it.id == c.id }) s.commutes.map { if (it.id == c.id) c else it } else s.commutes + c
            s.copy(commutes = list, defaultCommuteId = if (makeDefault || s.defaultCommuteId == null) c.id else s.defaultCommuteId)
        }
        onRouteReset()
        return true
    }

    fun deleteCommute(id: String) {
        update { s ->
            val list = s.commutes.filterNot { it.id == id }
            s.copy(
                commutes = list,
                overrides = s.overrides - id,
                defaultCommuteId = if (s.defaultCommuteId == id) list.firstOrNull()?.id else s.defaultCommuteId,
            )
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
