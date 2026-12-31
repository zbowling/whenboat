package dev.whenboat.app.woodstock

import dev.whenboat.app.data.DemoLocation
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.ui.FootnoteLink
import dev.whenboat.core.engine.Pick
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
    /** Eight minutes to each dock, location on, getting there by [way]. */
    private fun on(
        direction: ShuttleDirection = ShuttleDirection.TowardsOakland,
        way: String = "walk",
    ): AppSettings = ShuttleFixture.settings(direction).copy(useLocation = true, gettingThere = way)

    @Test
    fun theDockTimeIsTheRidersOwnAndTheBandIsToTheFromDock() {
        val inputs = ShuttleFixture.tripScene(ShuttleFixture.aWalkAway, on())
        val main = ShuttleFixture.main(inputs)
        val route = assertNotNull(main.hereRoute)
        assertEquals(Docks.ALAMEDA to Docks.JACK_LONDON, route.from to route.to)
        assertEquals(8, route.trip.usual.minutes)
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
                "min walk from here + 2 min early · Demo timetable · © OpenStreetMap contributors · Demo location · Demo travel times",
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
        // TalkBack hears the engine's spoken forms, never `©`.
        assertTrue(
            ui.footerSpoken.endsWith(
                "minutes' walk from here, plus 2 minutes early. Demo timetable. " +
                    "Copyright OpenStreetMap contributors. Demo location. Demo travel times",
            ),
            ui.footerSpoken,
        )
        assertTrue("©" !in ui.footerSpoken, ui.footerSpoken)
    }

    /** About 5 km from the dock by car. */
    @Test
    fun gettingThereByDriveUsesTheDriveTable() {
        val inputs = ShuttleFixture.tripScene(DemoLocation(37_790_900 - 45_000, -122_279_400, 10.0), on(way = "drive"))
        assertEquals(TravelMode.Drive, ShuttleFixture.main(inputs).hereRoute?.mode)
        assertTrue("min drive from here" in ShuttleFixture.ui(inputs).footer, ShuttleFixture.ui(inputs).footer)
    }

    @Test
    fun withTheSwitchOffTheFooterIsTheDockTime() {
        val located = ShuttleFixture.tripScene(ShuttleFixture.aWalkAway, on())
        val off = located.copy(settings = ShuttleFixture.settings(), trips = located.trips.copy(locationOn = false))
        val typed = ShuttleFixture.ui(ShuttleFixture.inputs())
        assertEquals("8 min to the dock + 2 min early · Demo timetable", typed.footer)
        assertEquals(typed.footer, ShuttleFixture.ui(off).footer)
        assertEquals(typed.footerSpoken, ShuttleFixture.ui(off).footerSpoken)
        assertEquals(emptyList(), ShuttleFixture.ui(off).footerLinks)
    }

    /** The widget follows the direction with the dock time, never location. */
    @Test
    fun theWidgetIsTypedWhileAHoldIsInMemory() {
        val inputs = ShuttleFixture.tripScene(ShuttleFixture.aWalkAway, on())
        assertTrue("from here" in ShuttleFixture.ui(inputs).footer)
        assertEquals(woodstockWidgetUiState(inputs.copy(here = null)), woodstockWidgetUiState(inputs))
        assertEquals("Leave 5:16", woodstockWidgetUiState(inputs).headline)
    }

    /**
     * Standing at the Alameda Landing dock while looking at Towards Alameda
     * (from Jack London Square): the band to the other dock is shorter than
     * the reach to this one, so no boat says `Can't walk to …`.
     */
    @Test
    fun atTheOtherDockNoBoatSaysCantWalk() {
        val now = ShuttleFixture.TUE
        val back = Pick(Docks.JACK_LONDON, Docks.ALAMEDA, now, now, emptyList())
        val atTheDock = DemoLocation(37_790_900, -122_279_400, 10.0)
        val main = ShuttleFixture.main(ShuttleFixture.tripScene(atTheDock, on(), pick = back))
        assertEquals(Docks.JACK_LONDON, main.hereRoute?.from)
        val words = main.answer!!.text.notes + main.rows.map { it.leave }
        assertTrue(words.none { it.startsWith("Can't") || it.startsWith("can't") }, "$words")
    }
}
