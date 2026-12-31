package dev.whenboat.app

import dev.whenboat.app.here.HereState
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.CommuteSettings
import dev.whenboat.app.ui.HereInputs
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.attribution
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.timetableSummary
import dev.whenboat.app.ui.widgetUiState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.parseInstant
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Two operators in one region, as the screens read it: the main screen's
 * model, the widget's and Settings → About, over [TwoOperators] (real data,
 * never the demo marker). The engine's rules are pinned by :core's
 * OperatorsFixtureTest.
 */
class TwoOperatorModelTest {
    private val tz = "America/Los_Angeles"

    private fun inputs(
        instant: String,
        settings: AppSettings,
    ) = parseInstant(instant).let { now -> UiInputs(TwoOperators.snapshot(now), settings, emptyList(), now, tz, ClockFormat.H12) }

    private fun main(
        instant: String,
        to: String,
    ) = mainUiState(inputs(instant, TwoOperators.browsing(to)), null)

    @Test
    fun theSecondOperatorsPairNamesItsOwnTimetable() {
        val s = main("${TwoOperators.MON}T16:51:00-08:00", "larkspur")
        assertEquals("Larkspur Ferry Terminal", s.toName)
        // 10 min to the terminal + 5 min margin: the 5:28 means leaving by 5:13.
        assertEquals("Leave here in 22 min", s.answer!!.text.headline)
        assertEquals("Leave by 5:13 · 5:28 ferry", s.answer!!.text.detail)
        // In departure order, whichever arrives first.
        assertEquals(listOf("5:28", "5:38", "6:03"), s.rows.map { it.departs })
        assertEquals("10 min to the terminal + 5 min margin · Golden Gate Ferry timetable", s.footnote)
        assertEquals("10 minutes to the terminal, plus 5 minutes' margin. Golden Gate Ferry timetable", s.footnoteSpoken)
        assertFalse(s.footnote.contains("Demo"))
        // No operator alert banner on a pair without a realtime operator.
        assertNull(s.advisory)
    }

    @Test
    fun theFirstOperatorsPairFromTheSharedTerminalNamesItsOwn() {
        val s = main("${TwoOperators.MON}T16:51:00-08:00", "oakland")
        assertEquals("10 min to the terminal + 5 min margin · San Francisco Bay Ferry timetable", s.footnote)
    }

    /** `Estimate from my location` on, no fix yet, at 4:51 on Monday from the shared terminal. */
    private fun located(
        to: String,
        access: LocationAccess,
    ) = inputs("${TwoOperators.MON}T16:51:00-08:00", TwoOperators.browsing(to).copy(estimateFromLocation = true))
        .copy(here = HereInputs(HereState.Empty, access))
        .let { mainUiState(it, null) }

    @Test
    fun theSecondOperatorsGatesHaveNoEstimateAndSaySo() {
        // The travel table holds the first operator's gates: the typed plan answers,
        // and near departure the footnote says there is no estimate (pairHere).
        val s = located("larkspur", LocationAccess.Precise)
        assertEquals("Leave here in 22 min", s.answer!!.text.headline)
        assertEquals("Leave by 5:13 · 5:28 ferry", s.answer!!.text.detail)
        assertEquals("10 min to the terminal + 5 min margin · no estimate from here · Golden Gate Ferry timetable", s.footnote)
        // The first operator's pair is as it was: a fix is still coming, nothing said.
        assertEquals(
            "10 min to the terminal + 5 min margin · San Francisco Bay Ferry timetable",
            located("oakland", LocationAccess.Precise).footnote,
        )
        // Location denied says nothing on any pair.
        assertEquals(
            "10 min to the terminal + 5 min margin · Golden Gate Ferry timetable",
            located("larkspur", LocationAccess.Denied).footnote,
        )
    }

    @Test
    fun theSharedTerminalOffersBothOperatorsDestinations() {
        val sf = TwoOperators.snapshot(parseInstant("${TwoOperators.MON}T16:51:00-08:00")).terminal("sf-ferry-building")!!
        assertEquals(listOf("sfbayferry", "goldengateferry"), sf.operators)
        assertTrue(sf.destinations.containsAll(listOf("larkspur", "sausalito", "tiburon", "angel-island", "oakland", "alameda-seaplane")))
    }

    @Test
    fun aCarriedForwardDateAnswersAsUsualAndSaysUsualSchedule() {
        val s = main("${TwoOperators.MON14}T16:51:00-08:00", "larkspur")
        assertEquals("Leave here in 22 min", s.answer!!.text.headline)
        assertEquals("Leave by 5:13 · 5:28 ferry", s.answer!!.text.detail)
        assertEquals("10 min to the terminal + 5 min margin · Golden Gate Ferry usual schedule", s.footnote)
        assertEquals("10 minutes to the terminal, plus 5 minutes' margin. Golden Gate Ferry usual schedule", s.footnoteSpoken)
        // The other operator's pair on the same day is from its feed.
        assertTrue(main("${TwoOperators.MON14}T09:00:00-08:00", "oakland").footnote.endsWith(" · San Francisco Bay Ferry timetable"))
    }

    @Test
    fun aLapsedOperatorSaysExpiredWhileTheOtherStillAnswers() {
        val lapsed = main("${TwoOperators.JAN11}T08:00:00-08:00", "larkspur")
        assertEquals("Timetable expired", lapsed.answer!!.text.headline)
        // The last date was carried forward: not called "Verified".
        assertEquals("Timetable ended Sun Jan 10", lapsed.answer!!.text.detail)
        assertEquals("Check the operator for current times", lapsed.answer!!.text.next)
        assertTrue(lapsed.footnote.endsWith(" · Golden Gate Ferry timetable"))
        val running = main("${TwoOperators.JAN11}T08:00:00-08:00", "oakland")
        assertTrue(
            running.answer!!
                .text.headline
                .startsWith("Leave "),
        )
        assertEquals(listOf("10:30"), running.rows.map { it.departs }.take(1))
        assertTrue(running.footnote.endsWith(" · San Francisco Bay Ferry timetable"))
    }

    /** The widget follows: a commute to Larkspur reads the second operator's boats, with no demo marker. */
    @Test
    fun theWidgetReadsTheSecondOperatorsBoats() {
        val commute = CommuteSettings(id = "c-lark", name = "", home = "larkspur", work = "sf-ferry-building")
        val settings = AppSettings(commutes = listOf(commute), defaultCommuteId = commute.id)
        // Evening, 15 min walk + 5 min margin: the 5:28 means leaving by 5:08.
        val w = widgetUiState(inputs("${TwoOperators.MON14}T16:51:00-08:00", settings))
        assertEquals("Leave 5:08", w.headline)
        assertEquals("Larkspur", w.toName)
        assertFalse(w.demo)
        val lapsed = widgetUiState(inputs("${TwoOperators.JAN11}T16:51:00-08:00", settings))
        assertEquals("Timetable expired", lapsed.headline)
    }

    /** Settings → About: every operator's credit, and each one's own last date in the engine's words. */
    @Test
    fun aboutCreditsEveryOperatorAndListsEachLastDate() {
        val snap = TwoOperators.snapshot(parseInstant("${TwoOperators.MON}T16:51:00-08:00"))
        assertEquals(
            "Timetable data from San Francisco Bay Ferry. Timetable data from Golden Gate Ferry. " +
                "WhenBoat is an independent app and is not affiliated with or endorsed by any ferry operator. " +
                "Always check official notices.",
            attribution(snap),
        )
        assertTrue(
            timetableSummary(snap).startsWith(
                "San Francisco Bay Ferry through Sun Feb 28 · Golden Gate Ferry through Sun Jan 10 · version sfbay-fx-0002 · ",
            ),
        )
    }
}
