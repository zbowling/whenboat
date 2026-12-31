package dev.whenboat.app

import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.here.HereState
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.ui.HereInputs
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.tileUiState
import dev.whenboat.app.ui.widgetUiState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.parseInstant
import org.junit.Test
import java.io.File
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/**
 * Typed-only surfaces (docs/domain/travel-time.md, "Interactions"): the
 * widget, the Quick Settings tile's text, the live countdown, the heads-up,
 * shortcuts, notifications and background work never receive `here`. They
 * plan from settings with typed minutes, exactly as before location, even
 * while a hold is in memory and the main screen says `Leave here by`.
 */
class HereTypedSurfacesTest {
    private val now = parseInstant("2026-12-07T16:36:00-08:00")
    private val settings = Demo.commuteSettings.copy(estimateFromLocation = true)
    private val typed = UiInputs(Demo.snapshot(), settings, listOf(Demo.reminder), now, "America/Los_Angeles", ClockFormat.H12)

    /** The same inputs with a band and a hold in memory, as the main screen has them. */
    private val located: UiInputs by lazy {
        val probe = mainUiState(typed.copy(here = HereInputs(HereState.Empty, LocationAccess.Precise)), null)
        val spot = DemoTravel.defaultLocation()
        val fix = Fix(spot.latE6, spot.lonE6, spot.accuracyMeters, null, now, injected = true)
        val state = HereState.Empty.located(fix, DemoTravel.table, assertNotNull(probe.hereRoute), now)
        assertNotNull(state.held)
        typed.copy(here = HereInputs(state, LocationAccess.Precise))
    }

    @Test
    fun theMainScreenUsesTheHold() {
        assertNotEquals(mainUiState(typed, null).answer!!.text, mainUiState(located, null).answer!!.text)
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
