package dev.whenboat.app

import dev.whenboat.app.here.HereState
import dev.whenboat.app.ui.HereInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.tileUiState
import dev.whenboat.app.ui.widgetUiState
import dev.whenboat.core.engine.parseInstant
import org.junit.Test
import java.io.File
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Typed-only surfaces (docs/domain/travel-time.md, "Interactions"): the
 * widget, the Quick Settings tile's text, the live countdown,
 * shortcuts, notifications and background work never receive `here`. They
 * plan from settings with typed minutes, even
 * while a hold is in memory and the main screen says `Leave here by`.
 */
class HereTypedSurfacesTest {
    private val now = parseInstant("2026-12-07T16:36:00-08:00")

    /** The main screen's inputs, a walk of 33 minutes held against the rider's own 15. */
    private val located =
        TripDemo
            .inputs(
                now,
                settings = Demo.settings.copy(useLocation = true),
                spot = TripDemo.downtown,
            ).copy(reminders = listOf(Demo.reminder))
    private val typed = located.copy(here = null)

    @Test
    fun theMainScreenUsesTheHold() {
        assertEquals("Leave by 5:00 · 5:20 ferry", mainUiState(typed, null).answer!!.text.detail)
        assertEquals("Leave here by 4:42 · 5:20 ferry", mainUiState(located, null).answer!!.text.detail)
    }

    @Test
    fun theWidgetIsTypedWhileAHoldIsInMemory() {
        assertEquals(widgetUiState(typed), widgetUiState(located))
        assertEquals("Leave 5:00", widgetUiState(located).headline)
    }

    @Test
    fun theTilesTextIsTypedWhileAHoldIsInMemory() {
        assertEquals(tileUiState(typed), tileUiState(located))
        assertEquals("Leave 5:00", tileUiState(located).label)
    }

    /**
     * Structural guard: the code behind every typed-only surface never names
     * the location session, its state or the engine's `here` input. A change
     * that wires location into one of them fails here first.
     */
    @Test
    fun typedOnlySurfacesNeverReachForLocation() {
        val src = File(System.getProperty("user.dir"), "src")
        val typedOnly =
            listOf(
                "main/kotlin/dev/whenboat/app/widget",
                "main/kotlin/dev/whenboat/app/tile",
                "main/kotlin/dev/whenboat/app/shortcuts",
                "main/kotlin/dev/whenboat/app/reminders",
                "main/kotlin/dev/whenboat/app/telemetry",
                "main/kotlin/dev/whenboat/app/data/SyncWorker.kt",
                "main/kotlin/dev/whenboat/app/ui/WidgetUiState.kt",
                "woodstock/kotlin/dev/whenboat/app/woodstock/WoodstockWidget.kt",
            ).map { File(src, it) }
        val files = typedOnly.flatMap { f -> if (f.isDirectory) f.walk().filter { it.extension == "kt" }.toList() else listOf(f) }
        assertTrue(files.size >= 12, "found ${files.map { it.name }}")
        val forbidden =
            listOf(
                "dev.whenboat.app.here",
                "HereState",
                "HereInputs",
                "HereSession",
                "graph.here",
                ".here",
                "here =",
                "travelBand",
                "holdBasis",
            )
        files.forEach { f ->
            val text = f.readText()
            forbidden.forEach { word -> assertTrue(word !in text, "${f.name} mentions $word") }
        }
    }
}
