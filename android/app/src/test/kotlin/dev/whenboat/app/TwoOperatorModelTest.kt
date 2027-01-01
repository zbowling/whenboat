package dev.whenboat.app

import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.data.DriverDefaults
import dev.whenboat.app.here.HereState
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.ui.HereInputs
import dev.whenboat.app.ui.TripsInputs
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.attribution
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.timetableSummary
import dev.whenboat.app.ui.widgetUiState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.ManifestSchedule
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
    ) = mainUiState(inputs(instant, TwoOperators.trip(to)), null)

    @Test
    fun theSecondOperatorsPairNamesItsOwnTimetable() {
        val s = main("${TwoOperators.MON}T16:51:00-08:00", "larkspur")
        assertEquals("Larkspur Ferry Terminal", s.toName)
        // 10 min to the terminal + 5 min early: the 5:28 means leaving by 5:13.
        assertEquals("Leave here in 22 min", s.answer!!.text.headline)
        assertEquals("Leave by 5:13 · 5:28 ferry", s.answer!!.text.detail)
        // In departure order, whichever arrives first.
        assertEquals(listOf("5:28", "5:38", "6:03"), s.rows.map { it.departs })
        assertEquals("10 min to the terminal + 5 min early · Golden Gate Ferry timetable", s.footnote)
        assertEquals("10 minutes to the terminal, plus 5 minutes early. Golden Gate Ferry timetable", s.footnoteSpoken)
        assertFalse(s.footnote.contains("Demo"))
        // No operator alert banner on a pair without a realtime operator.
        assertNull(s.advisory)
    }

    @Test
    fun theFirstOperatorsPairFromTheSharedTerminalNamesItsOwn() {
        val s = main("${TwoOperators.MON}T16:51:00-08:00", "oakland")
        assertEquals("10 min to the terminal + 5 min early · San Francisco Bay Ferry timetable", s.footnote)
    }

    /** `Use my location` on, no fix yet, at 4:51 on Monday from the shared terminal. */
    private fun located(
        to: String,
        access: LocationAccess,
    ) = inputs("${TwoOperators.MON}T16:51:00-08:00", TwoOperators.trip(to).copy(useLocation = true))
        .copy(here = HereInputs(HereState.Empty, access), trips = TripsInputs(locationOn = access == LocationAccess.Precise))
        .let { mainUiState(it, null) }

    @Test
    fun theSecondOperatorsGatesAnswerWithTheUsualTime() {
        // The travel table holds the first operator's gates: the usual time answers, and nothing is said of location.
        val s = located("larkspur", LocationAccess.Precise)
        assertEquals("Leave here in 22 min", s.answer!!.text.headline)
        assertEquals("Leave by 5:13 · 5:28 ferry", s.answer!!.text.detail)
        assertEquals("10 min to the terminal + 5 min early · Golden Gate Ferry timetable", s.footnote)
        // The first operator's pair is as it was: a fix is still coming, nothing said.
        assertEquals(
            "10 min to the terminal + 5 min early · San Francisco Bay Ferry timetable",
            located("oakland", LocationAccess.Precise).footnote,
        )
        // Location denied says nothing on any pair.
        assertEquals(
            "10 min to the terminal + 5 min early · Golden Gate Ferry timetable",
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
        assertEquals("10 min to the terminal + 5 min early · Golden Gate Ferry usual schedule", s.footnote)
        assertEquals("10 minutes to the terminal, plus 5 minutes early. Golden Gate Ferry usual schedule", s.footnoteSpoken)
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

    /** A manifest and a catalog with no day file to hand: the footnote still names the pair's own operator, from the manifest. */
    @Test
    fun withNoDayFileTheFootnoteStillNamesThePairsOperator() {
        fun bare(
            to: String,
            lang: String = "en",
        ) = inputs("${TwoOperators.MON}T16:51:00-08:00", TwoOperators.trip(to))
            .let { it.copy(snapshot = it.snapshot.copy(days = emptyMap()), lang = lang) }
        val s = mainUiState(bare("larkspur"), null)
        assertEquals("Timetable unverified", s.answer!!.text.headline)
        assertEquals("10 min to the terminal + 5 min early · Golden Gate Ferry timetable", s.footnote)
        assertEquals("10 minutes to the terminal, plus 5 minutes early. Golden Gate Ferry timetable", s.footnoteSpoken)
        val schedule = s.board!!.schedule
        assertEquals(listOf("goldengateferry"), schedule.operators?.map { it.id })
        assertNull(schedule.coverage)
        assertTrue(mainUiState(bare("oakland"), null).footnote.endsWith(" · San Francisco Bay Ferry timetable"))
        assertTrue(mainUiState(bare("larkspur", "es"), null).footnote.endsWith(" · Horario de Golden Gate Ferry"))
    }

    /** The widget follows: a trip to Larkspur reads the second operator's boats, with no demo marker. */
    @Test
    fun theWidgetReadsTheSecondOperatorsBoats() {
        val settings = TwoOperators.trip("larkspur")
        // 10 min to the terminal + 5 min early: the 5:28 means leaving by 5:13.
        val w = widgetUiState(inputs("${TwoOperators.MON14}T16:51:00-08:00", settings))
        assertEquals("Leave 5:13", w.headline)
        assertEquals("Larkspur", w.toName)
        assertFalse(w.demo)
        val lapsed = widgetUiState(inputs("${TwoOperators.JAN11}T16:51:00-08:00", settings))
        assertEquals("Timetable expired", lapsed.headline)
    }

    /**
     * With location on and no time set, the widget agrees with the main screen: the app never times the way to the
     * second operator's gates, so the default stays. The first operator's are timed, so there is no leave time yet.
     */
    @Test
    fun theWidgetKeepsTheUsualTimeForTheSecondOperatorsGates() {
        fun widget(to: String) =
            inputs("${TwoOperators.MON}T16:51:00-08:00", TwoOperators.trip(to).copy(useLocation = true, terminals = emptyMap()))
                .copy(driver = DriverDefaults.of(DemoTravel.table), trips = TripsInputs(locationOn = true))
                .let { widgetUiState(it).headline }
        assertEquals("Leave 5:13", widget("larkspur"))
        assertEquals("Departs at 6:05", widget("oakland"))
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
        val lines = timetableSummary(snap)
        assertEquals(
            listOf(
                "San Francisco Bay Ferry through Sun Feb 28",
                "Golden Gate Ferry through Sun Jan 10",
                "Timetable version sfbay-fx-0002",
            ),
            lines.take(3),
        )
        assertEquals(4, lines.size)
        assertTrue(lines.last().startsWith("${snap.days.size} days saved offline ("), lines.last())
    }

    /** One operator: the timetable's name, then its last date. What isn't known has no line. */
    @Test
    fun aboutNamesOneOperatorsTimetableAndLeavesOutWhatItLacks() {
        val snap = TwoOperators.snapshot(parseInstant("${TwoOperators.MON}T16:51:00-08:00"))
        val schedule = snap.manifest!!.schedule

        fun one(edit: (ManifestSchedule) -> ManifestSchedule = { it }) =
            snap.copy(manifest = snap.manifest!!.copy(schedule = edit(schedule.copy(operators = schedule.operators!!.take(1)))))
        val version = "Timetable version sfbay-fx-0002"
        val saved = timetableSummary(snap).last()
        val name =
            one().let {
                it.sourceName() ?: it.manifest!!
                    .schedule.source.name
            }
        assertEquals(listOf(name, "Verified through Sun Feb 28", version, saved), timetableSummary(one()))
        // Woodstock's attribution names its operator.
        assertEquals(listOf("Verified through Sun Feb 28", version, saved), timetableSummary(one(), named = false))
        assertEquals(listOf(name, version, saved), timetableSummary(one { it.copy(coverage = null) }))
        assertEquals(listOf(name, "Verified through Sun Feb 28", version), timetableSummary(one().copy(days = emptyMap())))
        assertEquals(listOf("No timetable downloaded yet."), timetableSummary(snap.copy(manifest = null)))
        assertEquals("Demo timetable (synthetic)", timetableSummary(Demo.snapshot(), named = false).first())
    }
}
