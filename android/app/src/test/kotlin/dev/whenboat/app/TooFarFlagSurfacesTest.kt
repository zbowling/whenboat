package dev.whenboat.app

import dev.whenboat.app.ui.TripsInputs
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.tileUiState
import dev.whenboat.app.ui.widgetUiState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.TooFarFlag
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.parseInstant
import org.junit.Test
import java.time.Duration
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The too-far flag on the widget and the tile (docs/domain/travel-time.md "The too-far flag"): they read it through
 * `widgetUiState` with no location, and show the app's too-far state while it is fresh for the terminal and way.
 */
class TooFarFlagSurfacesTest {
    private val now = parseInstant("2026-12-07T16:36:00-08:00")
    private val typed = UiInputs(Demo.snapshot(), Demo.settings, listOf(Demo.reminder), now, "America/Los_Angeles", ClockFormat.H12)
    private val from = mainUiState(typed, null).route!!.from.id

    private fun flag(
        terminal: String = from,
        way: TravelMode = TravelMode.Walk,
        age: Duration = Duration.ofSeconds(60),
    ) = TooFarFlag(terminal, way, now.minus(age))

    private fun with(flag: TooFarFlag?) = typed.copy(trips = TripsInputs(tooFarFlag = flag))

    @Test
    fun aFreshFlagShowsTheShortFormAndTheHint() {
        assertEquals("Leave 5:00", widgetUiState(typed).headline)
        val w = widgetUiState(with(flag()))
        assertEquals("Too far to walk", w.headline)
        assertEquals("Pick another way to the terminal, or switch direction", w.detail)
        assertNull(w.leave)
        assertNull(w.ferry)
        assertNull(w.sailingId)
        assertTrue(w.spoken.startsWith("Too far to walk from here"), w.spoken)
        // The widget turns back to the usual answer when the flag stops counting.
        assertEquals(now.plus(Duration.ofSeconds(540)), w.nextUpdate)
    }

    @Test
    fun theTileSaysTheSameAndOffersNoSailing() {
        val t = tileUiState(with(flag()))
        assertEquals("Too far to walk", t.label)
        assertNull(t.sailingId)
        assertEquals(false, t.armed)
    }

    @Test
    fun aStaleOrForeignFlagChangesNothing() {
        val usual = widgetUiState(typed)
        assertEquals(usual, widgetUiState(with(flag(age = Duration.ofMinutes(10)))))
        assertEquals(usual, widgetUiState(with(flag(terminal = "somewhere-else"))))
        assertEquals(usual, widgetUiState(with(flag(way = TravelMode.Bike))))
        assertEquals(tileUiState(typed), tileUiState(with(flag(age = Duration.ofMinutes(10)))))
    }
}
