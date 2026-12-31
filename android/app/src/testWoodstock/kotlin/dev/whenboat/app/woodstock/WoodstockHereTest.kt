package dev.whenboat.app.woodstock

import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.here.HereState
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.settings.AccessMode
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.BrowseSettings
import dev.whenboat.app.ui.FootnoteLink
import dev.whenboat.app.ui.HereInputs
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.TravelMode
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/**
 * Location in Woodstock (docs/domain/travel-time.md, "Interactions",
 * Woodstock): the same rules and table, `T` the rider's own time to the dock,
 * the `Getting there` mode, the footer's attribution link, the widget typed,
 * and the other-end rule between the two docks.
 */
class WoodstockHereTest {
    private fun on(
        direction: ShuttleDirection = ShuttleDirection.TowardsOakland,
        mode: AccessMode = AccessMode.Walk,
    ): AppSettings =
        ShuttleFixture.dockSettings(direction).let { s -> s.copy(estimateFromLocation = true, browse = s.browse.copy(mode = mode)) }

    private fun located(
        inputs: UiInputs,
        fix: Fix,
    ): UiInputs {
        val probe = ShuttleFixture.main(inputs.copy(here = HereInputs(HereState.Empty, LocationAccess.Precise)))
        val state = HereState.Empty.located(fix, DemoTravel.table, assertNotNull(probe.hereRoute), inputs.now)
        return inputs.copy(here = HereInputs(state, LocationAccess.Precise))
    }

    private fun spotFix(
        latE6: Long,
        lonE6: Long,
    ) = Fix(latE6, lonE6, 10.0, null, ShuttleFixture.TUE, injected = true)

    private val demoSpot = DemoTravel.defaultLocation().let { spotFix(it.latE6, it.lonE6) }

    @Test
    fun theDockTimeIsTheRidersOwnAndTheBandIsToTheFromDock() {
        val inputs = located(ShuttleFixture.inputs(settings = on()), demoSpot)
        val main = ShuttleFixture.main(inputs)
        val route = assertNotNull(main.hereRoute)
        assertEquals(Docks.ALAMEDA to Docks.JACK_LONDON, route.from to route.to)
        assertEquals(8 to true, route.accessMinutes to route.ownMinutes)
        assertEquals(TravelMode.Walk, route.mode)
        val ui = ShuttleFixture.ui(inputs)
        assertTrue(
            main.answer!!
                .text.detail
                .startsWith("Leave here by "),
            main.answer!!.text.detail,
        )
        assertTrue(
            ui.footer.endsWith(
                "min walk from here + 2 min margin · Demo timetable · © OpenStreetMap contributors · Demo location · Demo travel times",
            ),
            ui.footer,
        )
        assertEquals(
            listOf(
                FootnoteLink(
                    "© OpenStreetMap contributors",
                    "Copyright OpenStreetMap contributors",
                    "https://www.openstreetmap.org/copyright",
                ),
            ),
            ui.footerLinks,
        )
        // TalkBack hears the engine's spoken forms, never the en dash and `©`.
        assertTrue(
            ui.footerSpoken.endsWith(
                "minutes' walk from here, plus 2 minutes' margin. Demo timetable. " +
                    "Copyright OpenStreetMap contributors. Demo location. Demo travel times",
            ),
            ui.footerSpoken,
        )
        assertTrue(" to " in ui.footerSpoken && "–" !in ui.footerSpoken && "©" !in ui.footerSpoken, ui.footerSpoken)
    }

    /**
     * A fresh install: no dock time set yet, so `T` is the default 10. It still
     * counts as the rider's own (travel-time.md "Inputs": a Woodstock dock time
     * is `ownMinutes`, as on Apple), so a band that brackets 10 keeps the
     * typed answer instead of `Leave here by` from the band's upper bound.
     */
    @Test
    fun aFreshInstallsDefaultDockTimeIsTheRidersOwn() {
        val fresh =
            AppSettings(
                tripModel = false,
                browse = BrowseSettings(from = Docks.ALAMEDA, to = Docks.JACK_LONDON),
                estimateFromLocation = true,
            )
        val typed = ShuttleFixture.inputs(settings = fresh.copy(estimateFromLocation = false))
        val inputs = located(ShuttleFixture.inputs(settings = fresh), demoSpot)
        val main = ShuttleFixture.main(inputs)
        val route = assertNotNull(main.hereRoute)
        assertEquals(10 to true, route.accessMinutes to route.ownMinutes)
        val state = inputs.here!!.state
        val band = assertNotNull(state.usableBand(route, inputs.now))
        assertTrue(band.loMinutes <= 10 && 10 <= band.hiMinutes, "the demo band brackets the default 10")
        assertEquals(10, state.held?.basisMinutes, "held at T: the band fits the rider's own minutes")
        val text = assertNotNull(main.answer).text
        assertEquals(assertNotNull(ShuttleFixture.main(typed).answer).text, text)
        assertTrue(text.detail.startsWith("Leave by "), text.detail)
        val footer = ShuttleFixture.ui(inputs).footer
        assertEquals(ShuttleFixture.ui(typed).footer, footer)
        assertTrue(footer.startsWith("10 min to the dock + 5 min margin"), footer)
    }

    /** About 5 km from the dock by car (a short drive is within the rider's own 8 minutes, so nothing changes). */
    @Test
    fun gettingThereByDriveUsesTheDriveTable() {
        val inputs = located(ShuttleFixture.inputs(settings = on(mode = AccessMode.Drive)), spotFix(37_790_900 - 45_000, -122_279_400))
        assertEquals(TravelMode.Drive, ShuttleFixture.main(inputs).hereRoute?.mode)
        assertTrue("min drive from here" in ShuttleFixture.ui(inputs).footer, ShuttleFixture.ui(inputs).footer)
    }

    @Test
    fun withTheSwitchOffTheFooterIsTheDockTime() {
        val inputs = located(ShuttleFixture.inputs(settings = on()), demoSpot)
        val off = inputs.copy(settings = inputs.settings.copy(estimateFromLocation = false))
        assertEquals(
            ShuttleFixture.ui(ShuttleFixture.inputs(settings = ShuttleFixture.dockSettings())).footer,
            ShuttleFixture.ui(off).footer,
        )
        assertEquals(
            ShuttleFixture.ui(ShuttleFixture.inputs(settings = ShuttleFixture.dockSettings())).footerSpoken,
            ShuttleFixture.ui(off).footerSpoken,
        )
        assertEquals(emptyList(), ShuttleFixture.ui(off).footerLinks)
    }

    /** The widget follows the direction with the dock time, never location. */
    @Test
    fun theWidgetIsTypedWhileAHoldIsInMemory() {
        val typed = ShuttleFixture.inputs(settings = on())
        val inputs = located(typed, demoSpot)
        assertNotNull(inputs.here!!.state.held)
        assertEquals(woodstockWidgetUiState(typed), woodstockWidgetUiState(inputs))
    }

    /**
     * Standing at the Alameda Landing dock while looking at Towards Alameda
     * (from Jack London Square): the band to the other dock is shorter than
     * the reach to this one, so no boat says `Can't walk to …`.
     */
    @Test
    fun atTheOtherDockNoBoatSaysCantWalk() {
        val settings = on(ShuttleDirection.TowardsAlameda)
        val inputs = located(ShuttleFixture.inputs(settings = settings), spotFix(37_790_900, -122_279_400))
        val main = ShuttleFixture.main(inputs)
        assertEquals(Docks.JACK_LONDON, main.hereRoute?.from)
        val words = main.answer!!.text.notes + main.rows.map { it.leave }
        assertTrue(words.none { it.startsWith("Can't") || it.startsWith("can't") }, "$words")
    }
}
