package dev.whenboat.app.woodstock

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import dev.whenboat.app.Variant
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.here.TripSide
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.SettingsSerializer
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.settings.TripSeed
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.DeepLink
import dev.whenboat.app.ui.RouteContext
import dev.whenboat.app.ui.TripsInputs
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.defaultPair
import dev.whenboat.app.ui.dotLines
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.planFor
import dev.whenboat.app.ui.resolveRoute
import dev.whenboat.app.ui.theme.WoodstockDarkHighContrastTokens
import dev.whenboat.app.ui.theme.WoodstockDarkTokens
import dev.whenboat.app.ui.theme.WoodstockLightHighContrastTokens
import dev.whenboat.app.ui.theme.WoodstockLightTokens
import dev.whenboat.app.ui.theme.tokens
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.app.variant.variantNamedBoard
import dev.whenboat.app.variant.variantRoutes
import dev.whenboat.app.variant.variantTimetable
import dev.whenboat.core.engine.AccessTo
import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Decision
import dev.whenboat.core.engine.DecisionLeg
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.ReminderRequest
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.TooFarFlag
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.UsualSource
import dev.whenboat.core.engine.UsualTime
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.planReminder
import dev.whenboat.core.model.TelemetrySource
import dev.whenboat.core.model.Terminal
import kotlinx.coroutines.runBlocking
import org.junit.Test
import java.io.ByteArrayInputStream
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Woodstock's pure model over the shared engine and screen models: the
 * direction switch, the dock labels, the footer, the widget's text, and that
 * every answer string is still the engine's (docs/design/woodstock.md).
 */
class WoodstockModelTest {
    @Test
    fun thisBuildIsWoodstockWithItsOwnLinkSchemeAndNoCommuteSurfaces() {
        assertEquals(Variant.Woodstock, Variant.current)
        assertEquals("woodstock", Variant.current.linkScheme)
        assertEquals(false, Variant.current.commuteSurfaces)
        assertEquals("woodstock://board?from=a&to=b", DeepLink.boardLink("a", "b"))
        assertEquals("woodstock://board", DeepLink.boardLink())
    }

    /** An earlier version's settings: the minutes to each dock and the direction stay when its own copy of them is deleted. */
    @Test
    fun anEarlierVersionsDockTimesAndDirectionStay() {
        val old =
            """"commutes":[],"minutesToTerminal":{"${Docks.ALAMEDA}":8,"${Docks.JACK_LONDON}":6},
               "browse":{"from":"${Docks.JACK_LONDON}","to":"${Docks.ALAMEDA}","accessMinutes":10,"marginMinutes":3}"""
        val trip =
            """"tripModel":true,"bufferMinutes":3,"seed":{"from":"${Docks.JACK_LONDON}","to":"${Docks.ALAMEDA}"},
               "terminals":{"${Docks.ALAMEDA}":{"typedMinutes":8},"${Docks.JACK_LONDON}":{"typedMinutes":6}}"""
        for (file in listOf("""{"schemaVersion":6,$old}""", """{"schemaVersion":10,$trip,$old}""")) {
            val s = runBlocking { SettingsSerializer.readFrom(ByteArrayInputStream(file.toByteArray())) }
            assertEquals(ShuttleDirection.TowardsAlameda, ShuttleDirection.remembered(s), file)
            assertEquals(mapOf(Docks.ALAMEDA to TerminalTime(8), Docks.JACK_LONDON to TerminalTime(6)), s.terminals)
            assertEquals(3, s.bufferMinutes)
            assertTrue(s.pendingCleanup)
        }
    }

    @Test
    fun theDirectionsAreDefinedByTerminalIds() {
        assertEquals(ShuttleDirection.TowardsOakland, ShuttleDirection.of(Docks.ALAMEDA, Docks.JACK_LONDON))
        assertEquals(ShuttleDirection.TowardsAlameda, ShuttleDirection.of(Docks.JACK_LONDON, Docks.ALAMEDA))
        assertNull(ShuttleDirection.of("sf-ferry-building", Docks.ALAMEDA))
        assertEquals(listOf("Towards Oakland", "Towards Alameda"), ShuttleDirection.entries.map { it.label })
    }

    @Test
    fun firstLaunchAndResetShowTowardsOaklandAndTheChoiceIsRemembered() {
        // AppSettings.fresh() is what Reset leaves.
        assertEquals(ShuttleDirection.TowardsOakland, ShuttleDirection.remembered(AppSettings.fresh()))
        val first = ShuttleFixture.ui(ShuttleFixture.inputs(settings = AppSettings.fresh()))
        assertEquals(ShuttleDirection.TowardsOakland, first.direction)
        assertEquals(
            Docks.ALAMEDA,
            first.main
                ?.route
                ?.from
                ?.id,
        )
        val remembered = ShuttleFixture.ui(ShuttleFixture.inputs(settings = ShuttleFixture.settings(ShuttleDirection.TowardsAlameda)))
        assertEquals(ShuttleDirection.TowardsAlameda, remembered.direction)
        assertEquals(
            Docks.JACK_LONDON,
            remembered.main
                ?.route
                ?.from
                ?.id,
        )
    }

    @Test
    fun theStudysTuesdayIsTheEnginesAnswerVerbatim() {
        val ui = ShuttleFixture.ui()
        val a = assertNotNull(ui.main?.answer)
        assertEquals("Leave here in 12 min", a.text.headline)
        assertEquals("Leave by 5:16 · 5:26 ferry", a.text.detail)
        assertEquals("Next option: leave 5:38", a.text.next)
        assertEquals(
            listOf("5:26" to "leave 5:16", "5:48" to "leave 5:38", "6:10" to "leave 6:00"),
            ui.main!!.rows.map {
                it.departs to
                    it.leave
            },
        )
        assertEquals("Alameda Landing", ui.fromLabel)
        assertEquals("Jack London Square", ui.toLabel)
        assertEquals(
            "From Alameda Landing, Alameda Bohol Circle Dock, to Jack London Square, Jack London Square Water Shuttle Dock.",
            ui.spokenRoute,
        )
        assertEquals("8 min to the dock + 2 min early · Demo timetable", ui.footer)
        assertEquals("8 minutes to the dock, plus 2 minutes early. Demo timetable", ui.footerSpoken)
    }

    /** Chinese has its own comma and full stop, and what TalkBack hears is joined with them. */
    @Test
    fun heardListsAreJoinedWithTheLanguagesPunctuation() {
        val inputs = ShuttleFixture.inputs().copy(lang = "zh-Hant")
        val ui = woodstockUiState(mainUiState(inputs, null), inputs.settings, inputs.snapshot, inputs.now, lang = "zh-Hant")
        assertEquals("到碼頭 8 分鐘，再提前 2 分鐘。示範時刻表", ui.footerSpoken)
        assertTrue(ui.spokenRoute.startsWith("From Alameda Landing，Alameda Bohol Circle Dock"), ui.spokenRoute)
        val widget = woodstockWidgetUiState(inputs).spoken
        assertTrue("。" in widget && ". " !in widget, widget)
    }

    /**
     * Monday: the engine's per-pair `No boats today`. The rows are WhenBoat's
     * (shared, docs/design/components.md "A row from another day"): tomorrow's
     * first boats, each with `tomorrow` under its time, so no time ever
     * describes another day's boat without its day.
     */
    @Test
    fun mondayHasNoBoatsForThePairNeverNoMoreBoats() {
        val ui = ShuttleFixture.ui(ShuttleFixture.inputs(ShuttleFixture.MON))
        val a = assertNotNull(ui.main?.answer)
        assertEquals(AnswerState.NoServiceToday, a.state)
        assertEquals("No boats today", a.text.headline)
        assertEquals("Next: tomorrow 7:10 AM ferry · leave by 7:00 AM", a.text.detail)
        assertEquals(
            listOf("tomorrow"),
            ui.main!!
                .rows
                .map { it.day }
                .distinct(),
        )
        assertEquals(
            "7:10",
            ui.main!!
                .rows
                .first()
                .departs,
        )
    }

    @Test
    fun theTimeToTheDockFollowsTheFromDock() {
        val settings = ShuttleFixture.settings(ShuttleDirection.TowardsAlameda, toAlameda = 8, toJackLondon = 12, margin = 3)
        val ui = ShuttleFixture.ui(ShuttleFixture.inputs(settings = settings))

        // The rider's own time to the dock (ownMinutes), named `to the dock` in the footer.
        fun own(minutes: Int) = Plan(minutes, 3, null, ownMinutes = true, accessTo = AccessTo.Dock)
        assertEquals(
            own(12),
            ui.main
                ?.route
                ?.plan
                ?.copy(paced = null),
        )
        assertEquals("12 min to the dock + 3 min early · Demo timetable", ui.footer)
        // The reminder sheet's pre-filled minutes come from the same place.
        val back = planFor(settings, Docks.ALAMEDA, ShuttleFixture.TUE, ShuttleFixture.ZONE)
        assertEquals(own(8), back.copy(paced = null))
        // No time set for a dock yet: the default 10 and Woodstock's own `Arrive early` 2, not the study's examples.
        val fresh = planFor(AppSettings.fresh(), Docks.JACK_LONDON, ShuttleFixture.TUE, ShuttleFixture.ZONE)
        assertEquals(Plan(10, 2, null, ownMinutes = true, accessTo = AccessTo.Dock), fresh.copy(paced = null))
    }

    @Test
    fun aboutCreditsTheTimetableInTheOneWordingThenSaysNotAffiliated() {
        assertEquals("Timetable data from San Francisco Bay Ferry.", attributionOf(ShuttleFixture.withOperatorAttribution()))
        // The demo's synthetic operator says what it is.
        assertEquals("Synthetic demo data. Not real ferry times.", attributionOf(ShuttleFixture.snapshot()))
    }

    /** `DotSeparatedText`: one line when it fits, else broken only at a dot, which is then dropped. */
    @Test
    fun theFooterBreaksOnlyAtADotAndDropsItThere() {
        val parts = listOf("8 min to the dock + 2 min margin", "Demo timetable")
        val width: (String) -> Int = { it.length }
        assertEquals(listOf("8 min to the dock + 2 min margin · Demo timetable"), dotLines(parts, 60, width))
        assertEquals(parts, dotLines(parts, 40, width))
        assertEquals(listOf("a · b", "c"), dotLines(listOf("a", "b", "c"), 5, width))
        // A part wider than the line still gets its own line (the text then wraps inside it).
        assertEquals(parts, dotLines(parts, 10, width))
        assertEquals(listOf("8 min to the dock + 2 min margin"), dotLines(listOf("8 min to the dock + 2 min margin"), 10, width))
    }

    @Test
    fun theFooterOnRealDataHasNoDemoMarker() {
        assertEquals("8 min to the dock + 2 min margin", dockFooter(Plan(8, 2, null), synthetic = false))
    }

    @Test
    fun anUnknownDockFallsBackToTheCatalogsNameNeverAnInventedLabel() {
        assertEquals("Alameda Landing", Docks.label(Docks.ALAMEDA, "Alameda Bohol Circle Dock"))
        assertEquals("Oakland Ferry Terminal", Docks.label("oakland", "Oakland Ferry Terminal"))
        assertEquals("Oakland Ferry Terminal", Docks.spoken("oakland", "Oakland Ferry Terminal"))
    }

    /**
     * No arrival on Woodstock's rows, timetable or a boat-you're-on row: the
     * ride is 7 minutes (docs/domain/commute-model.md section 4). The engine
     * still has them; Woodstock leaves them out by layout.
     */
    @Test
    fun theShuttleShowsNoArrivalsAndNoBoatYoureOn() {
        assertFalse(Variant.current.arrivals)
        val inputs = ShuttleFixture.inputs(now = parseInstant("2026-12-08T17:28:00-08:00"))
        assertFalse(inputs.arrivals)
        val main = assertNotNull(ShuttleFixture.ui(inputs).main)
        assertNotNull(main.answer?.departed, "the engine has the 5:26 in transit")
        assertTrue(main.answer!!.rows.any { it.arrival != null }, "the engine has arrivals")
        assertNull(main.departed)
        assertTrue(main.rows.all { it.arrival == null && "arrives" !in it.spokenDeparture })
        val d = ShuttleDirection.TowardsOakland
        val rows = timetableUiState(inputs, d.from, d.to, null).sections.flatMap { it.rows }
        assertTrue(rows.isNotEmpty())
        assertTrue(rows.all { it.arrival == null && "arrives" !in it.spoken })
    }

    @Test
    fun theTimetableIsTitledWithTheDockLabelsInTheSelectedDirection() {
        val inputs = ShuttleFixture.inputs()
        val d = ShuttleDirection.TowardsAlameda
        val state = variantTimetable(timetableUiState(inputs, d.from, d.to, null), d.from, d.to, inputs.snapshot)
        assertEquals("Jack London Square → Alameda Landing", state.subtitle)
        assertEquals("Jack London Square" to "Alameda Landing", state.fromName to state.toName)
    }

    @Test
    fun theAdvisoryOnTheShuttlesRouteIsABannerAndNeverChangesTheAnswer() {
        val plain = ShuttleFixture.ui()
        val withAdvisory = ShuttleFixture.ui(ShuttleFixture.inputs(advisories = ShuttleFixture.advisories))
        assertNull(plain.main?.advisory)
        assertEquals(
            "Woodstock runs every 44 minutes today while one engine is repaired.",
            withAdvisory.main
                ?.advisory
                ?.banner
                ?.header,
        )
        assertEquals(plain.main?.answer, withAdvisory.main?.answer)
        assertEquals(plain.main?.rows, withAdvisory.main?.rows)
    }

    /**
     * The reminder's words name the docks as the sheet's rows do, never the
     * data's `Alameda Bohol Circle` and `Jack London Water Shuttle`. Only the short names change: ids and the
     * official names stay the data's. WoodstockReminderNamesTest checks the
     * sheet and the notification end to end.
     */
    @Test
    fun theReminderWordsNameTheDocks() {
        val snap = ShuttleFixture.snapshot()
        val board = snap.dayBoard(Docks.ALAMEDA, Docks.JACK_LONDON, "2026-12-08", ShuttleFixture.TUE)!!
        val named = variantNamedBoard(board)
        assertEquals(board.from.id to board.to.id, named.from.id to named.to.id)
        assertEquals(board.from.name to board.to.name, named.from.name to named.to.name)
        val sailing = board.sailings.first { it.scheduledDeparture == "2026-12-08T17:26:00-08:00" }
        val plan = planReminder(named, ReminderRequest(sailing.id, Plan(8, 2), ReminderSound.Horn), ShuttleFixture.TUE, ClockFormat.H12)
        assertEquals(parseInstant("2026-12-08T17:11:00-08:00"), plan.fireAt)
        assertEquals("Get ready to leave for the ferry", plan.text.title)
        assertEquals("Leave by 5:16 PM for the 5:26 PM ferry from Alameda Landing to Jack London Square.", plan.text.body)
        assertEquals(
            "Alameda Landing → Jack London Square · 5:26 PM ferry · 8 min travel + 2 min margin · alert at 5:11 PM",
            plan.text.summary,
        )
    }

    // ---- Only the shuttle, whatever a link, a stored setting or the data says -----

    /** Another route's two terminals, added to the demo week, so a pair that isn't the shuttle can resolve. */
    private val sf = Terminal("sf-ferry-building", "San Francisco Ferry Building", "SF", "demo", destinations = listOf("oakland"))
    private val oakland = Terminal("oakland", "Oakland Ferry Terminal", "Oakland", "demo", destinations = listOf("sf-ferry-building"))
    private val sfToOakland = BrowseRoute(sf.id, oakland.id)

    private fun TimetableSnapshot.withTerminals(terminals: List<Terminal>) = copy(catalog = catalog!!.copy(terminals = terminals))

    @Test
    fun onlyTheShuttlesTwoDirectionsAreInTheProduct() {
        assertEquals(listOf(ShuttleDirection.TowardsOakland.route, ShuttleDirection.TowardsAlameda.route), variantRoutes)
        assertTrue(ShuttleDirection.TowardsOakland.route.inProduct())
        assertTrue(ShuttleDirection.TowardsAlameda.route.inProduct())
        assertFalse(sfToOakland.inProduct())
        assertFalse(BrowseRoute(Docks.ALAMEDA, "oakland").inProduct())
    }

    /**
     * A pair that isn't the shuttle, stored as the seed or handed in as the browsed
     * pair, is skipped: Towards Oakland shows, never SF → Oakland under the
     * shuttle's labels.
     */
    @Test
    fun aStoredOrBrowsedPairThatIsntTheShuttleFallsBackToTowardsOakland() {
        val snap = ShuttleFixture.snapshot().let { it.withTerminals(it.terminals + sf + oakland) }
        val stored = ShuttleFixture.settings().copy(seed = TripSeed(sf.id, oakland.id))
        assertEquals(ShuttleDirection.TowardsOakland, ShuttleDirection.remembered(stored))
        for (browse in listOf(null, sfToOakland)) {
            val route = assertNotNull(resolveRoute(snap, stored, browse, ShuttleFixture.TUE))
            assertEquals(ShuttleDirection.TowardsOakland.route, BrowseRoute(route.from.id, route.to.id))
        }
        val inputs = UiInputs(snap, stored, emptyList(), ShuttleFixture.TUE, ShuttleFixture.ZONE, ClockFormat.H12)
        val ui = woodstockUiState(mainUiState(inputs, sfToOakland), stored, snap, inputs.now)
        assertEquals(ShuttleDirection.TowardsOakland, ui.direction)
        assertEquals(
            Docks.ALAMEDA,
            ui.main
                ?.route
                ?.from
                ?.id,
        )
        assertEquals(
            "Leave here in 12 min",
            ui.main
                ?.answer
                ?.text
                ?.headline,
        )
        assertEquals(
            ShuttleDirection.TowardsOakland.route.from,
            woodstockWidgetUiState(inputs).deepLink.substringAfter("from=").substringBefore("&"),
        )
    }

    /** A timetable without the shuttle shows the honest empty state, never the first route it does have. */
    @Test
    fun aTimetableWithoutTheShuttleShowsNoRouteRatherThanAnother() {
        val snap = ShuttleFixture.snapshot().withTerminals(listOf(sf, oakland))
        assertNull(defaultPair(snap))
        assertNull(resolveRoute(snap, AppSettings.fresh(), null, ShuttleFixture.TUE))
        val inputs = UiInputs(snap, AppSettings.fresh(), emptyList(), ShuttleFixture.TUE, ShuttleFixture.ZONE, ClockFormat.H12)
        val ui = woodstockUiState(mainUiState(inputs, null), AppSettings.fresh(), snap, inputs.now)
        assertEquals(false, ui.main?.hasData)
        assertEquals("Alameda Landing" to "Jack London Square", ui.fromLabel to ui.toLabel)
        assertEquals("No timetable yet", woodstockWidgetUiState(inputs).headline)
    }

    /** The screen model's own check: an answer for another pair is dropped, never shown under the shuttle's labels. */
    @Test
    fun anotherRoutesAnswerIsNeverShownUnderTheShuttlesLabels() {
        val side = TripSide(GettingThere.Walk, UsualTime(8, UsualSource.Typed, null), "usual")
        val elsewhere = ShuttleFixture.main().copy(route = RouteContext(sf, oakland, Plan(8, 2), TelemetrySource.Browse, side))
        val ui = woodstockUiState(elsewhere, ShuttleFixture.settings(), ShuttleFixture.snapshot(), ShuttleFixture.TUE)
        assertNull(ui.main)
        assertEquals(ShuttleDirection.TowardsOakland, ui.direction)
        assertEquals("Alameda Landing" to "Jack London Square", ui.fromLabel to ui.toLabel)
        assertFalse("San Francisco" in ui.spokenRoute, ui.spokenRoute)
    }

    private fun widget(inputs: UiInputs) = woodstockWidgetUiState(inputs)

    @Test
    fun theWidgetFollowsTheRememberedDirectionWithAbsoluteLeaveBy() {
        val w = widget(ShuttleFixture.inputs())
        assertEquals("Leave 5:16", w.headline)
        assertEquals("Leave" to "5:16", w.leave?.lead to w.leave?.time)
        assertEquals("5:26 ferry" to "Towards Oakland", w.ferry?.ferry to w.ferry?.destination)
        assertEquals("Alameda Landing" to "Jack London Square", w.fromName to w.toName)
        assertNull(w.fromLabel, "the route has no captions")
        assertEquals("Next option: leave 5:38", w.next)
        assertTrue(w.demo)
        assertEquals("woodstock://board?from=${Docks.ALAMEDA}&to=${Docks.JACK_LONDON}&auto=1", w.deepLink)
        assertEquals("Leave 5:16 PM. 5:26 PM ferry. Towards Oakland", w.spoken)
        // Never a countdown: it redraws once, just after leave-by, when `Leave 5:16` stops being true.
        val leaveBy = parseInstant("2026-12-08T17:16:00-08:00")
        val next = assertNotNull(w.nextUpdate)
        assertTrue(next > leaveBy && next <= leaveBy.plusSeconds(1), "next update $next")

        val back = widget(ShuttleFixture.inputs(settings = ShuttleFixture.settings(ShuttleDirection.TowardsAlameda)))
        assertEquals("Towards Alameda", back.ferry?.destination)
        assertEquals("Jack London Square" to "Alameda Landing", back.fromName to back.toName)
    }

    /**
     * As Apple's widgets: with the device in another zone the widget's last
     * line is the engine's zone note; and the widget redraws at the
     * decision's next leg, so it turns to the other side
     * without the app.
     */
    @Test
    fun theWidgetSaysTheZoneAndTurnsAtTheDecisionsNextLeg() {
        val away = widget(ShuttleFixture.inputs().copy(deviceZone = "America/New_York"))
        assertEquals("Times in Pacific Time", away.next)
        assertEquals("Times in Pacific Time", away.spokenNext)
        assertEquals("Next option: leave 5:38", widget(ShuttleFixture.inputs()).next, "no note in the board's own zone")

        val now = ShuttleFixture.TUE
        val turn = now.plusSeconds(5 * 60)
        val decision =
            Decision(
                now,
                listOf(
                    DecisionLeg(now.minusSeconds(3600), Docks.ALAMEDA, Docks.JACK_LONDON, 8, null),
                    DecisionLeg(turn, Docks.JACK_LONDON, Docks.ALAMEDA, 8, null),
                ),
            )
        assertEquals(turn, widget(ShuttleFixture.inputs().copy(trips = TripsInputs(decision = decision))).nextUpdate)
    }

    /** With no time to the dock the boat still in port is the answer, and the line under it is where that boat goes. */
    @Test
    fun theWidgetWithNoLeaveTimeSaysWhereTheBoatGoes() {
        val inputs = ShuttleFixture.inputs()
        val flag = TooFarFlag(Docks.ALAMEDA, TravelMode.Walk, inputs.now.minusSeconds(60))
        val w = widget(inputs.copy(trips = TripsInputs(tooFarFlag = flag)))
        assertEquals("Departs at 5:04" to "Towards Oakland", w.headline to w.detail)
        assertNull(w.ferry)
        assertEquals("Departs at 5:04 PM. 5:04 PM ferry. Towards Oakland", w.spoken)
    }

    @Test
    fun theWidgetOnMondayShowsTheEnginesHeadlineAndDetail() {
        val w = widget(ShuttleFixture.inputs(ShuttleFixture.MON))
        assertEquals("No boats today", w.headline)
        assertNull(w.leave)
        assertNull(w.ferry)
        assertEquals("Next: tomorrow 7:10 AM ferry · leave by 7:00 AM", w.detail)
    }

    @Test
    fun thePaletteIsStudyD() {
        assertEquals(WoodstockLightTokens, tokens(dark = false, highContrast = false))
        assertEquals(WoodstockDarkTokens, tokens(dark = true, highContrast = false))
        assertEquals(WoodstockLightHighContrastTokens, tokens(dark = false, highContrast = true))
        assertEquals(WoodstockDarkHighContrastTokens, tokens(dark = true, highContrast = true))
        // Yellow means the boat and when to leave for it: the number is yellow only in dark, never text on light.
        assertEquals(WoodstockLightTokens.ink, WoodstockLightTokens.num)
        assertEquals(0xFFFFC93C.toInt(), WoodstockDarkTokens.num.toArgbInt())
        assertEquals(0xFFFFC93C.toInt(), WoodstockLightTokens.boat.toArgbInt())
        assertEquals(WoodstockLightTokens.ink, WoodstockLightTokens.boatEdge)
        // No text accent: actions are ink; the lead and the detail's dot are ink2.
        assertEquals(WoodstockLightTokens.ink, WoodstockLightTokens.blue)
        assertEquals(WoodstockDarkTokens.ink2, WoodstockDarkTokens.lead)
        assertEquals(WoodstockDarkTokens.ink2, WoodstockDarkTokens.dot)
        assertEquals(1f, WoodstockLightTokens.waveAlpha)
        assertEquals(1f, WoodstockLightTokens.routeAlpha)
    }

    private fun Color.toArgbInt(): Int = toArgb()
}
