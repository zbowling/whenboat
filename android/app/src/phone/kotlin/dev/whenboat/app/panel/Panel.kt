// The panel bridge, phone side (the whenboat and woodstock flavors): one
// window, no spatial windows. src/quest has the Horizon OS side, which uses
// the Meta VR Layout SDK (docs/design/horizon-os.md).
package dev.whenboat.app.panel

import androidx.compose.runtime.Composable

/** The app's root: on a phone, just [content]. */
@Composable
fun PanelScene(content: @Composable () -> Unit) = content()

/** Whether the timetable can open as its own window beside the main one: never on a phone. */
@Suppress("FunctionOnlyReturningConstant") // The quest flavor's answers at runtime.
@Composable
fun sideWindows(): Boolean = false

/** The timetable's own window: never placed on a phone. */
@Suppress("UnusedParameter", "FunctionOnlyReturningConstant") // Same signature as the quest flavor's.
@Composable
fun TimetableWindow(content: @Composable () -> Unit): Boolean = false
