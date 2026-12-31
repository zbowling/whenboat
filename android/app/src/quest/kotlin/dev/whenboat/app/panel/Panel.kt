// The panel bridge, Horizon OS side (the quest flavor): the Meta VR Layout
// SDK's SpatialScene around the app, and the full timetable as its own
// window beside the main panel where Horizon OS can place one (v207 and
// later). Elsewhere the SDK falls back and the app keeps one window.
// src/phone has the phone side. Rules: docs/design/horizon-os.md.
package dev.whenboat.app.panel

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.whenboat.app.ui.theme.WhenBoatTheme
import metavrx.layout.compose.LocalSpatialSupported
import metavrx.layout.compose.SpatialScene
import metavrx.layout.window.compose.SpatialWindow
import metavrx.layout.window.compose.layout.WindowAnchor
import metavrx.layout.window.compose.layout.WindowModifier
import metavrx.layout.window.compose.layout.anchor
import metavrx.layout.window.compose.layout.matchParentHeight
import metavrx.layout.window.compose.layout.width
import metavrx.layout.window.compose.state.WindowFallback
import metavrx.layout.window.compose.state.WindowLifecycle
import metavrx.layout.window.compose.state.rememberWindowState

/** The timetable window's width; its height matches the main panel. */
private val TIMETABLE_WIDTH = 400.dp

/** The app's root: a SpatialScene, so its windows share WhenBoat's theme. */
@Composable
fun PanelScene(content: @Composable () -> Unit) {
    SpatialScene(theme = { inner -> WhenBoatTheme { inner() } }) { content() }
}

/** Whether this device places spatial windows (Horizon OS v207 and later). */
@Composable
fun sideWindows(): Boolean = LocalSpatialSupported.current

/**
 * The full timetable as a window on the main panel's end side, as tall as
 * the panel. Without a slot it isn't shown (the main screen keeps its rows
 * and its `Full timetable` link). True while the window is placed.
 */
@Composable
fun TimetableWindow(content: @Composable () -> Unit): Boolean {
    val state = rememberWindowState()
    val lifecycle by state.lifecycle.collectAsStateWithLifecycle()
    SpatialWindow(
        key = "timetable",
        windowState = state,
        modifier = WindowModifier.width(TIMETABLE_WIDTH).matchParentHeight().anchor(WindowAnchor.End),
        fallbackStrategy = WindowFallback.Drop,
    ) {
        Box(Modifier.fillMaxSize()) { content() }
    }
    return lifecycle is WindowLifecycle.Active
}
