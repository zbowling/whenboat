package dev.whenboat.app

import dev.whenboat.app.data.DemoLocation
import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.data.DriverDefaults
import dev.whenboat.app.here.HereRoute
import dev.whenboat.app.here.HereState
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.here.TripSide
import dev.whenboat.app.here.grant
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.SettingsSerializer
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.settings.TripSeed
import dev.whenboat.app.settings.typedTime
import dev.whenboat.app.trips.StoredHint
import dev.whenboat.app.trips.TripDevice
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.DeepLink
import dev.whenboat.app.ui.HINT_VISITS
import dev.whenboat.app.ui.HereInputs
import dev.whenboat.app.ui.PickReason
import dev.whenboat.app.ui.SetupUi
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.noTripSetup
import dev.whenboat.app.ui.tripHint
import dev.whenboat.app.ui.widgetUiState
import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Decision
import dev.whenboat.core.engine.DecisionLeg
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.OffReason
import dev.whenboat.core.engine.Pick
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.TripChoice
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.engine.TripSource
import dev.whenboat.core.engine.UsualSource
import dev.whenboat.core.engine.UsualTime
import dev.whenboat.core.engine.parseInstant
import kotlinx.coroutines.runBlocking
import org.junit.Test
import java.io.ByteArrayInputStream
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Commute-model regressions (docs/domain/commute-model.md): the
 * gate result goes stale with its fix; a first fix between close terminals
 * waits for its confirming fix rather than say `a long way from the ferry`;
 * migration never moves a leave-by later (a drive leg beside a walk leg, the
 * browse time on the way back, the largest margin, the longer of two times);
 * a widget's own link is never a pick; a widget never uses fewer minutes than
 * the usual time now.
 */
class TripReviewTest {
    private companion object {
        const val OAKLAND = "oakland"
        const val HARBOR_BAY = "harbor-bay"
    }

    private val at1648 = Demo.now
    private val at0625 = parseInstant("2026-12-07T06:25:00-08:00")
    private val seeded = TripDemo.located.copy(seed = TripSeed(TripDemo.SEAPLANE, TripDemo.SF))

    private fun main(inputs: UiInputs) = mainUiState(inputs, null)

    private fun fix(
        spot: DemoLocation,
        at: Instant,
    ) = Fix(spot.latE6, spot.lonE6, spot.accuracyMeters, null, at, injected = true)

    // --- The gate goes stale with its fix ---------------------------------

    /** The scene at the gate, then [later] with no new fix: the screen was shown again and the fix failed. */
    private fun gateLater(later: Instant): UiInputs {
        val inputs = TripDemo.inputs(at1648, spot = TripDemo.atSf)
        val route = assertNotNull(main(inputs).hereRoute)
        val state =
            inputs.here!!
                .state
                .shown(route, later)
                .attempting()
                .failed(OffReason.NoFix)
        return inputs.copy(now = later, here = HereInputs(state, LocationAccess.Precise))
    }

    @Test
    fun atTheGateOnlyWhileTheFixIsCurrent() {
        val gate = main(TripDemo.inputs(at1648, spot = TripDemo.atSf))
        assertTrue(assertNotNull(gate.answer).atTerminal)
        // The answer refreshes when the fix stops being current (120 s), not only at the next minute.
        assertTrue(at1648.plusSeconds(120).plusMillis(1) in assertNotNull(gate.answer).hereChanges)

        // Within the fix's age it still stands.
        assertTrue(assertNotNull(main(gateLater(at1648.plusSeconds(100))).answer).atTerminal)

        // Walked away and reopened where no fix arrives: never still "at the terminal", at +3, +10 and +40 min.
        listOf(3L, 10L, 14L, 40L).forEach { minutes ->
            val later = at1648.plusSeconds(minutes * 60)
            val m = main(gateLater(later))
            val answer = assertNotNull(m.answer, "+$minutes min")
            assertFalse(answer.atTerminal, "+$minutes min")
            assertFalse("at the terminal" in answer.text.detail, answer.text.detail)
            if (minutes < 15) {
                // The gate's own band is held for 15 minutes: it places the rider within the usual time.
                assertEquals(AnswerState.Leave, answer.state, "+$minutes min")
                assertTrue(m.footnote.startsWith("10 min to the terminal"), m.footnote)
            } else {
                // Nothing says how long the rider takes from wherever they are now: the boat, and no leave time.
                assertEquals(AnswerState.Untimed, answer.state, "+$minutes min")
                assertTrue(m.footnote.startsWith("No estimate from here"), m.footnote)
            }
        }
    }

    @Test
    fun atAGateWithNoBandTheNextFixIsStillScheduled() {
        val inputs = TripDemo.inputs(at1648, spot = TripDemo.atSf)
        val route = assertNotNull(main(inputs).hereRoute)
        val state = inputs.here!!.state
        // Whatever the gate cell holds, a fix at the gate gives the re-fix timer a time to count from.
        assertEquals(at1648, state.tripBandTime(route, at1648)?.first)
        // And once it is too old to stand on, there is nothing to wait for: the next show takes a fix at once.
        assertNull(state.tripBandTime(route, at1648.plusSeconds(180)))
    }

    // --- Close terminals: the confirming fix --------------------------------

    /** About 400 m west of the Seaplane Lagoon gate: plainly nearest it, and inside Main Street's walk grid too. */
    private val westAlameda = DemoLocation(37_776_400, -122_303_300, 10.0)

    @Test
    fun aCloseFirstFixWaitsForItsSecondAndIsNeverFarAway() {
        val grant = LocationAccess.Precise.grant()
        val first = HereState.Empty.attempting().located(fix(westAlameda, at1648), DemoTravel.table, null, at1648, grant)
        // One fix between close terminals names none yet: it waits, and a confirming fix is due 20 s later.
        assertNull(first.located())
        assertTrue(first.waiting)
        // The first run starts a trip from it, never as a confirmed terminal.
        val likely = assertNotNull(first.likely())
        assertEquals(TripDemo.SEAPLANE, likely.terminal)
        assertFalse(likely.confirmed)
        assertFalse(first.far)
        assertEquals(at1648.plusSeconds(20), first.confirmDue(null, at1648))
        assertEquals(SetupUi.Finding, noTripSetup(true, LocationAccess.Precise, first), "never `a long way from the ferry`")

        // The second fix, 20 s later, confirms the terminal.
        val t2 = at1648.plusSeconds(20)
        val second = first.attempting().located(fix(westAlameda, t2), DemoTravel.table, null, t2, grant)
        val located = assertNotNull(second.located())
        assertEquals(TripDemo.SEAPLANE, located.terminal)
        assertTrue(located.confirmed)
        assertFalse(second.waiting)
        assertNull(second.likely())
        assertNull(second.confirmDue(null, t2))

        // No second fix came (the tries ran out): the list, with `Couldn't find you`, not `a long way`.
        assertEquals(SetupUi.Pick(PickReason.NoFix), noTripSetup(true, LocationAccess.Precise, first.settled()))
        // 55 s after the ask was answered `Finding…` gives up, a confirming fix still due or not (as on Apple).
        assertEquals(SetupUi.Pick(PickReason.NoFix), noTripSetup(true, LocationAccess.Precise, first, gaveUp = true))
        assertEquals(SetupUi.Pick(PickReason.NoFix), noTripSetup(true, LocationAccess.Precise, HereState.Empty, gaveUp = true))
    }

    @Test
    fun theLongWayLineIsOnlyForAFixThatSaidSo() {
        val grant = LocationAccess.Precise.grant()
        val far = HereState.Empty.attempting().located(fix(TripDemo.farAway, at1648), DemoTravel.table, null, at1648, grant)
        assertTrue(far.far)
        assertEquals(SetupUi.Pick(PickReason.Far), noTripSetup(true, LocationAccess.Precise, far))
        // Nothing asked yet, a fix on its way: finding.
        assertEquals(SetupUi.Finding, noTripSetup(true, LocationAccess.Precise, HereState.Empty))
        assertEquals(SetupUi.Finding, noTripSetup(true, LocationAccess.Precise, far.attempting()))
        // No fix at all.
        val none = HereState.Empty.attempting().failed(OffReason.NoFix)
        assertEquals(SetupUi.Pick(PickReason.NoFix), noTripSetup(true, LocationAccess.Precise, none))
        // The rider's own choice, a refusal and approximate access never wait for a fix.
        assertEquals(SetupUi.Pick(PickReason.Chosen), noTripSetup(false, LocationAccess.Precise, HereState.Empty))
        assertEquals(SetupUi.Pick(PickReason.Refused), noTripSetup(true, LocationAccess.Denied, HereState.Empty))
        assertEquals(SetupUi.Pick(PickReason.Approximate), noTripSetup(true, LocationAccess.Approximate, HereState.Empty))
    }

    @Test
    fun aPreciseBandIsConfirmedTwentySecondsLater() {
        // A walk away, one fix: precise but nothing older agrees with it yet.
        val inputs = TripDemo.inputs(at1648, spot = TripDemo.downtown)
        val route = assertNotNull(main(inputs).hereRoute)
        assertEquals(at1648.plusSeconds(20), inputs.here!!.state.confirmDue(route, at1648))
        // The second fix agrees: nothing more to confirm.
        val t2 = at1648.plusSeconds(20)
        val second = inputs.here!!.state.located(fix(TripDemo.downtown, t2), DemoTravel.table, route, t2, LocationAccess.Precise.grant())
        assertNull(second.confirmDue(route, t2))
    }

    // --- The other end (the engine's other-end rule) -----------------------

    @Test
    fun aRideBesideTheOtherEndCarriesItsBandToTheEngine() {
        // A trip from Harbor Bay to Oakland by bike, the fix at Oakland's gate: the band to FROM is
        // a ride the length of Alameda, and the band to TO (the other end) is the shorter one.
        val side = TripSide(GettingThere.Bike, UsualTime(10, UsualSource.Typed, null), "usual")
        val route = HereRoute(HARBOR_BAY, OAKLAND, TravelMode.Bike, 10, false, null, true, side)
        val atOakland = DemoLocation(37_795_400, -122_279_500, 10.0)
        val grant = LocationAccess.Precise.grant()
        val state = HereState.Empty.attempting().located(fix(atOakland, at1648), DemoTravel.table, route, at1648, grant)
        val here = assertNotNull(state.travel(route, LocationAccess.Precise, true, at1648).here)
        assertEquals(TravelMode.Bike, here.mode)
        val band = assertNotNull(here.band)
        val other = assertNotNull(here.other, "Apple and the web pass the band to the other end; so must Android")
        assertTrue(other.hiMinutes < band.reachMinutes, "${other.hiMinutes} vs ${band.reachMinutes}")
    }

    // --- Migration never moves a leave-by later ----------------------------

    private fun migrate(body: String): AppSettings =
        runBlocking { SettingsSerializer.readFrom(ByteArrayInputStream("""{"schemaVersion":6,$body}""".toByteArray())) }

    private fun legacy(body: String): AppSettings = migrate(body).copy(tripModel = false)

    private fun before(
        settings: AppSettings,
        now: Instant,
        browse: BrowseRoute? = null,
    ) = mainUiState(
        UiInputs(
            Demo.snapshot(),
            settings,
            emptyList(),
            now,
            "America/Los_Angeles",
            ClockFormat.H12,
            driver = DriverDefaults.of(DemoTravel.table),
        ),
        browse,
    )

    private fun carried(settings: AppSettings) =
        settings.carryOver!!.trips.map { TripEntry("2026-12-06", null, it.from, it.to, it.at, it.at, null, it.picked, false, null, true) }

    private val mixed =
        """"defaultCommuteId":"c1","commutes":[{"id":"c1","name":"","home":"alameda-seaplane","work":"sf-ferry-building",
           "days":[1,2,3,4,5],
           "morning":{"start":"06:30","end":"10:00","mode":"drive","minutes":4,"includesParkingAndWalk":false,
                      "parkingAndWalkMinutes":12,"marginMinutes":5},
           "evening":{"start":"16:00","end":"19:30","mode":"walk","minutes":15,"marginMinutes":5}}]"""

    @Test
    fun aDriveLegBesideAWalkLegKeepsItsDrive() {
        val migrated = migrate(mixed)
        // The walk by default since 1.1 (no `Walk or drive`); Seaplane, driven every time, gets its own Drive (`drove`).
        assertEquals("walk", migrated.gettingThere)
        assertEquals(TerminalTime(16, drove = true, gettingThere = "drive"), migrated.terminals[TripDemo.SEAPLANE])
        assertEquals(TerminalTime(15), migrated.terminals[TripDemo.SF])

        val old = assertNotNull(before(legacy(mixed), at0625).answer?.primary)
        val new = main(TripDemo.inputs(at0625, settings = migrated, device = TripDevice(memory = carried(migrated))))
        val now = assertNotNull(new.answer?.primary)
        assertEquals(TripDemo.SEAPLANE, new.route?.from?.id)
        assertEquals(old.sailingId, now.sailingId)
        assertTrue(now.leaveBy <= old.leaveBy, "the day of the update: ${now.leaveBy} is never later than ${old.leaveBy}")
        assertTrue("boarding line may be long at this time" in new.footnote, new.footnote)
    }

    private val browsed =
        """"commutes":[],
           "browse":{"from":"alameda-seaplane","to":"sf-ferry-building","accessMinutes":25,"marginMinutes":5}"""

    @Test
    fun theBrowseTimeAlsoHoldsOnTheWayBack() {
        val migrated = migrate(browsed)
        assertEquals(25, migrated.carriedMinutes)
        assertEquals(TerminalTime(25), migrated.terminals[TripDemo.SEAPLANE])
        assertEquals(TerminalTime(25), migrated.terminals[TripDemo.SF])
        // Every other terminal too: the old time applied to every route.
        assertEquals(25, migrated.typedTime("oakland")?.typedMinutes)

        // One flip away, and what `YOUR WAY BACK` offers: San Francisco to the Seaplane Lagoon.
        val old = assertNotNull(before(legacy(browsed), at1648, BrowseRoute(TripDemo.SF, TripDemo.SEAPLANE)).answer?.primary)
        val flip = Pick(TripDemo.SF, TripDemo.SEAPLANE, at1648, at1648, emptyList())
        val new = main(TripDemo.inputs(at1648, settings = migrated, device = TripDevice(pick = flip)))
        val now = assertNotNull(new.answer?.primary)
        assertEquals(TripDemo.SF, new.route?.from?.id)
        assertEquals(old.sailingId, now.sailingId)
        assertTrue(now.leaveBy <= old.leaveBy, "${now.leaveBy} is never later than ${old.leaveBy}")
        assertTrue("25 min to the terminal + 5 min early" in new.footnote, new.footnote)
    }

    @Test
    fun aBrowseTimeWithNoBrowsedPairIsKeptForEveryTerminal() {
        val migrated = migrate(""""commutes":[],"browse":{"accessMinutes":25,"marginMinutes":5}""")
        assertTrue(migrated.terminals.isEmpty())
        assertEquals(25, migrated.carriedMinutes)
        val new = main(TripDemo.inputs(at1648, settings = migrated.copy(seed = TripSeed(TripDemo.SF, TripDemo.SEAPLANE))))
        assertTrue("25 min to the terminal + 5 min early" in new.footnote, new.footnote)
        // A time the rider then chooses for a terminal is theirs; the carried one stays for the others.
        val chosen = migrated.copy(terminals = mapOf(TripDemo.SF to TerminalTime(10)))
        assertEquals(10, chosen.typedTime(TripDemo.SF)?.typedMinutes)
        assertEquals(25, chosen.typedTime(TripDemo.SEAPLANE)?.typedMinutes)
        // The default browse time carries nothing.
        assertNull(migrate(""""commutes":[]""").carriedMinutes)
    }

    @Test
    fun theBufferIsTheLargestMarginTheRiderHadAnywhere() {
        fun commute(
            id: String,
            home: String,
            minutes: Int,
            margin: Int,
        ) = """{"id":"$id","name":"$id","home":"$home","work":"sf-ferry-building","days":[1,2,3,4,5],
                "morning":{"start":"06:30","end":"10:00","mode":"walk","minutes":$minutes,"marginMinutes":$margin},
                "evening":{"start":"16:00","end":"19:30","mode":"walk","minutes":$minutes,"marginMinutes":$margin}}"""
        // The default commute has no margin; browsing had 5: a pair outside the commute keeps its 5.
        val zero =
            migrate(""""defaultCommuteId":"a","commutes":[${commute("a", "alameda-seaplane", 12, 0)}],"browse":{"marginMinutes":5}""")
        assertEquals(5, zero.bufferMinutes)
        // A second commute's larger margin and its longer time from the same terminal both stay.
        val two =
            migrate(
                """"defaultCommuteId":"a","commutes":[${commute(
                    "a",
                    "alameda-seaplane",
                    12,
                    2,
                )},${commute("b", "alameda-seaplane", 20, 9)}],
                   "browse":{"marginMinutes":0}""",
            )
        assertEquals(9, two.bufferMinutes)
        assertEquals(20, two.terminals[TripDemo.SEAPLANE]?.typedMinutes)
        assertEquals(20, two.terminals[TripDemo.SF]?.typedMinutes)
    }

    // --- The hint -------------------------------------------------------------

    @Test
    fun theHintIsOnlyForATripTheAppPicked() {
        fun choice(source: TripSource) = TripChoice(TripDemo.SEAPLANE, TripDemo.SF, source, false, null, null, null)
        val learned = TripEntry("2026-12-06", null, TripDemo.SEAPLANE, TripDemo.SF, 420, 420, null, false, false, null, false)
        val carriedOver = learned.copy(seeded = true)
        // Location found the terminal, or the app learned the trip: the hint shows.
        assertTrue(tripHint(choice(TripSource.Near), TripDevice()))
        assertTrue(tripHint(choice(TripSource.Trip), TripDevice(memory = listOf(learned))))
        // The rider's own choice never gets it: a pick, the terminal chosen at setup, a migrated commute.
        assertFalse(tripHint(choice(TripSource.Pick), TripDevice(memory = listOf(learned))))
        assertFalse(tripHint(choice(TripSource.Trip), TripDevice()))
        assertFalse(tripHint(choice(TripSource.Trip), TripDevice(memory = listOf(carriedOver))))
        assertFalse(tripHint(null, TripDevice(memory = listOf(learned))))
        // Seen three times, or the picker used once: gone for good.
        assertFalse(tripHint(choice(TripSource.Near), TripDevice(hint = StoredHint(visits = HINT_VISITS))))
        // The visit that counted the third showing keeps the hint to its end (as on Apple and the web board).
        assertTrue(tripHint(choice(TripSource.Near), TripDevice(hint = StoredHint(visits = HINT_VISITS)), counted = true))
        assertFalse(tripHint(choice(TripSource.Near), TripDevice(hint = StoredHint(done = true))))
    }

    // --- Widgets ------------------------------------------------------------

    @Test
    fun aWidgetsOwnLinkIsMarkedAutomatic() {
        val w = widgetUiState(TripDemo.inputs(at1648, settings = seeded.copy(useLocation = false)).copy(here = null))
        assertEquals(DeepLink.boardLink(TripDemo.SEAPLANE, TripDemo.SF, auto = true), w.deepLink)
        assertTrue(w.deepLink.endsWith("&auto=1"), "a tap on the widget opens the app's own choice: never a pick")
        // A shared or typed link to a pair carries no mark: it is a pick, as before.
        assertFalse("auto" in DeepLink.boardLink(TripDemo.SF, TripDemo.SEAPLANE))
    }

    @Test
    fun aWidgetNeverUsesFewerMinutesThanTheUsualTimeNow() {
        val typed = seeded.copy(useLocation = false, terminals = mapOf(TripDemo.SEAPLANE to TerminalTime(20)))
        val at0700 = parseInstant("2026-12-07T07:00:00-08:00")

        fun widget(minutes: Int): UiInputs {
            val decision = Decision(at0700, listOf(DecisionLeg(at0700, TripDemo.SEAPLANE, TripDemo.SF, minutes, null)))
            val inputs = TripDemo.inputs(at0700, settings = typed)
            return inputs.copy(here = null, trips = inputs.trips.copy(choice = null, decision = decision))
        }
        // A decision made before the rider chose 20 still says 10: the widget uses 20.
        val stale = main(widget(10))
        assertEquals(20, stale.route?.plan?.accessMinutes)
        // A decision that knows more time keeps it.
        assertEquals(30, main(widget(30)).route?.plan?.accessMinutes)
        assertEquals(widgetUiState(widget(10)).headline, widgetUiState(widget(20)).headline)
    }

    /** Logs and crash reports never print the decision: it is the rider's trip and their minutes. */
    @Test
    fun theDecisionIsNeverPrinted() {
        val leg = DecisionLeg(at1648, TripDemo.SEAPLANE, TripDemo.SF, 17, null)
        val printed = "${Decision(at1648, listOf(leg))} $leg"
        assertEquals("Decision(redacted) DecisionLeg(redacted)", printed)
    }
}
