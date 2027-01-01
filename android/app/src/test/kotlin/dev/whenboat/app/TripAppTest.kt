package dev.whenboat.app

import android.Manifest
import android.app.Application
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Looper
import androidx.datastore.core.DataStore
import androidx.lifecycle.SavedStateHandle
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.data.DemoLocation
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.SettingsSerializer
import dev.whenboat.app.settings.SettingsStore
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.settings.TripSeed
import dev.whenboat.app.trips.ToChoice
import dev.whenboat.app.ui.AppViewModel
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.DeepLink
import dev.whenboat.app.ui.LookNow
import dev.whenboat.app.ui.PickReason
import dev.whenboat.app.ui.RouteStop
import dev.whenboat.app.ui.SetupUi
import dev.whenboat.app.ui.TripController
import dev.whenboat.app.ui.serves
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.PaceTuning
import dev.whenboat.core.engine.RoutePair
import dev.whenboat.core.engine.TripPair
import dev.whenboat.core.engine.TripSource
import dev.whenboat.core.engine.WelcomeState
import dev.whenboat.core.engine.parseInstant
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.job
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.io.File
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The commute model through the real app graph and view model
 * (docs/domain/commute-model.md): the first-run ask and its `Pick a terminal
 * myself` fallback, a pick that shows and is remembered at once, `Forget my
 * trips`, a rider migrated from a commute keeping their answer, a restored
 * backup, and the reminder sheet starting from the same usual time.
 * Robolectric grants no location permission here, and none is ever asked for.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class TripAppTest {
    private val app: Application = ApplicationProvider.getApplicationContext()

    private fun runMainUntil(done: () -> Boolean) {
        val until = System.currentTimeMillis() + 10_000
        while (!done() && System.currentTimeMillis() < until) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        assertTrue(done(), "timed out")
    }

    /** As if the settings file held [text]. The app's startup may have read the file already, so it goes through the store. */
    private fun stored(text: String) {
        runBlocking {
            val settings = SettingsSerializer.readFrom(text.byteInputStream())
            app.graph.live.settings
                .update { settings }
        }
    }

    private fun viewModel(): AppViewModel {
        runBlocking { app.graph.start() }
        return AppViewModel(app, SavedStateHandle())
    }

    private val commute =
        """{"id":"c1","name":"","home":"alameda-seaplane","work":"sf-ferry-building","days":[1,2,3,4,5,6,7],
           "morning":{"start":"06:30","end":"10:00","mode":"walk","minutes":23,"marginMinutes":4},
           "evening":{"start":"16:00","end":"19:30","mode":"walk","minutes":17,"marginMinutes":6}}"""

    @Test
    fun aNewInstallAsksOnceThenAPickedTerminalShowsAndIsRemembered() {
        val vm = viewModel()
        runMainUntil { vm.trips.setup.value == SetupUi.Ask }
        vm.trips.answerAsk(false)
        runMainUntil { vm.trips.setup.value == SetupUi.Pick(PickReason.Chosen) }
        assertFalse(
            runBlocking {
                app.graph.live.settings
                    .current()
            }.useLocation,
        )
        // The first launch's other screens follow the trip.
        assertEquals(WelcomeState.Started, vm.welcome.state.value)

        vm.trips.pickTerminal("alameda-seaplane")
        runMainUntil {
            vm.trips.setup.value == SetupUi.None && vm.main.value
                ?.route
                ?.tripChoice != null
        }
        val main = assertNotNull(vm.main.value)
        assertEquals("alameda-seaplane", main.route?.from?.id)
        // The list's choice is the seed, as on Apple: no caption, no pick, and it never lapses.
        assertEquals("", main.caption)
        val device = vm.trips.memory.value
        assertNull(device.pick)
        assertEquals(
            "alameda-seaplane",
            runBlocking {
                app.graph.live.settings
                    .current()
            }.seed?.from,
        )
        assertNotNull(device.askedAt)
        runMainUntil {
            app.graph.live.trips.decision.value
                ?.timeline
                ?.isNotEmpty() == true
        }
        assertTrue(File(app.noBackupFilesDir, "trips.json").exists(), "the device file lives outside backups")
        assertFalse(File(app.filesDir, "datastore/trips.json").exists())

        // A pinned route leaves from the terminal on screen.
        vm.openFerry(RoutePair.of("alameda-seaplane", "sf-ferry-building"))
        runMainUntil { vm.trips.memory.value.pick != null }
        assertEquals(
            "alameda-seaplane",
            vm.trips.memory.value.pick
                ?.from,
        )

        // Forget my trips: the memory and the pick go; the seed stays, so the terminal list never comes back.
        vm.trips.forget()
        runMainUntil {
            vm.trips.memory.value.memory
                .isEmpty() && vm.trips.setup.value == SetupUi.None
        }
        assertNull(vm.trips.memory.value.pick)
    }

    @Test
    fun aRiderWithACommuteKeepsTheirAnswer() {
        stored("""{"schemaVersion":6,"commutes":[$commute],"defaultCommuteId":"c1"}""")
        val vm = viewModel()
        // Location was off: one ask. Saying no leaves the screen what it was.
        runMainUntil { vm.trips.setup.value == SetupUi.Ask }
        vm.trips.answerAsk(false)
        runMainUntil {
            vm.trips.setup.value == SetupUi.None && vm.main.value
                ?.route
                ?.tripChoice != null
        }
        val route = assertNotNull(vm.main.value?.route)
        val pair = setOf(route.from.id, route.to.id)
        assertEquals(setOf("alameda-seaplane", "sf-ferry-building"), pair, "their commute's terminals, whichever way")
        // Their own minutes are the usual time; the buffer is the larger old margin: never a later leave time.
        assertEquals(if (route.from.id == "alameda-seaplane") 23 else 17, route.plan.accessMinutes)
        assertEquals(6, route.plan.marginMinutes)
        val seeded = vm.trips.memory.value.memory
        assertEquals(2, seeded.size)
        assertTrue(seeded.all { it.seeded })
        // The old keys are still in the file.
        val s =
            runBlocking {
                app.graph.live.settings
                    .current()
            }
        assertEquals(listOf("c1"), s.commutes.map { it.id })
        assertFalse(s.carryOver!!.pending)

        // A leave alert starts from the same usual time and buffer.
        val primary =
            vm.main.value
                ?.answer
                ?.primary
        if (primary != null) {
            vm.sheets.open(route.from.id, route.to.id, primary.sailing.serviceDate, primary.sailingId)
            val sheet = assertNotNull(vm.sheets.state.value)
            assertEquals(route.plan.accessMinutes to route.plan.marginMinutes, sheet.accessMinutes to sheet.marginMinutes)
        }
    }

    @Test
    fun aWidgetTapIsNeverAPickAndAPlainLinkIs() {
        stored("""{"schemaVersion":6,"commutes":[$commute],"defaultCommuteId":"c1"}""")
        val vm = viewModel()
        runMainUntil { vm.trips.setup.value == SetupUi.Ask }
        vm.trips.answerAsk(false)
        runMainUntil {
            vm.trips.setup.value == SetupUi.None && vm.main.value
                ?.route
                ?.tripChoice != null
        }
        // The widget's own link, to whichever leg it showed: the app opens on its own choice and nothing is picked.
        val widget = DeepLink.boardLink("sf-ferry-building", "alameda-seaplane", auto = true)
        assertEquals(DeepLink.Board("sf-ferry-building", "alameda-seaplane", auto = true), DeepLink.parse(Uri.parse(widget)))
        val opened = assertNotNull(vm.handleLink(Uri.parse(widget)))
        runMainUntil { opened.isCompleted }
        shadowOf(Looper.getMainLooper()).idle()
        assertNull(vm.trips.memory.value.pick, "a tap on a widget never overrides location or the app's choice")
        assertTrue(
            vm.trips.memory.value.memory
                .all { it.seeded },
            "and teaches nothing",
        )

        // A shared link or a plain board link names a pair on purpose: a pick.
        val plain = assertNotNull(vm.handleLink(Uri.parse(DeepLink.boardLink("sf-ferry-building", "alameda-seaplane"))))
        runMainUntil { plain.isCompleted && vm.trips.memory.value.pick != null }
        assertEquals(
            "sf-ferry-building",
            vm.trips.memory.value.pick
                ?.from,
        )
    }

    /** The icon's shortcuts: `Your trip` picks the rider's first trip, `Your way back` its reverse, whatever was picked before. */
    @Test
    fun theShortcutsPickTheFirstTripAndTheWayBack() {
        val seed = TripSeed("alameda-seaplane", "sf-ferry-building")
        val vm = locatedAt(TripDemo.atSf)
        runBlocking {
            app.graph.current.settings
                .update { it.copy(seed = seed) }
        }

        // The pick is stored before it shows, so wait for it, not only for the link to be handled.
        fun opens(
            link: String,
            pick: Pair<String, String>,
        ) {
            val opened = assertNotNull(vm.handleLink(Uri.parse(link)))
            runMainUntil {
                opened.isCompleted &&
                    vm.trips.memory.value.pick
                        ?.let { it.from to it.to } == pick
            }
        }
        opens("whenboat://commute/morning", seed.from to seed.to)
        opens("whenboat://commute/evening", seed.to to seed.from)
        opens("whenboat://commute/morning", seed.from to seed.to)
    }

    /** With no first trip there is nothing to go to or back from: the app opens on its own choice. */
    @Test
    fun withNoFirstTripTheShortcutsPickNothing() {
        val vm = locatedAt(TripDemo.atSf)
        assertNull(storedSettings().seed)
        for (link in listOf("whenboat://commute/morning", "whenboat://commute/evening")) {
            val opened = assertNotNull(vm.handleLink(Uri.parse(link)))
            runMainUntil { opened.isCompleted }
            shadowOf(Looper.getMainLooper()).idle()
            assertNull(vm.trips.memory.value.pick, link)
        }
    }

    /** Location off and no time set: the answer has no leave time, but a leave alert starts from the default minutes. */
    @Test
    fun aLeaveAlertWithNoTimeStartsFromTheDefaultMinutes() {
        shadowOf(app.packageManager).setSystemFeature(PackageManager.FEATURE_LOCATION, true)
        val vm = viewModel()
        runMainUntil { vm.trips.setup.value == SetupUi.Ask }
        vm.trips.answerAsk(false)
        runMainUntil { vm.trips.setup.value == SetupUi.Pick(PickReason.Chosen) }
        vm.trips.pickTerminal("alameda-seaplane")
        runMainUntil {
            vm.main.value
                ?.route
                ?.plan
                ?.untimed == true
        }
        val route = assertNotNull(vm.main.value?.route)
        // Any sailing: whatever the hour of the run, the minutes come from the plan.
        vm.sheets.open(route.from.id, route.to.id, "2026-12-07", "any")
        val sheet = assertNotNull(vm.sheets.state.value)
        assertEquals(PaceTuning.DEFAULT_MINUTES, sheet.accessMinutes)
        assertEquals(storedSettings().bufferMinutes, sheet.marginMinutes)
    }

    @Test
    fun locationThatWasAlreadyOnIsNotAskedAgain() {
        stored("""{"schemaVersion":6,"commutes":[$commute],"defaultCommuteId":"c1","estimateFromLocation":true}""")
        val vm = viewModel()
        runMainUntil {
            vm.trips.setup.value == SetupUi.None && vm.main.value
                ?.route
                ?.tripChoice != null
        }
        assertNotNull(vm.trips.memory.value.askedAt)
        assertTrue(
            runBlocking {
                app.graph.live.settings
                    .current()
            }.useLocation,
        )
        // No grant in this test: the answer is the usual time, never an estimate.
        assertFalse(vm.trips.inputs.value.locationOn)
    }

    /** The demo at [spot], location wished on, and the main screen up. */
    private fun locatedAt(spot: DemoLocation): AppViewModel {
        runBlocking {
            app.graph.start()
            app.graph.setDemo(DemoConfig())
            app.graph.setDemoLocation(spot)
            app.graph.current.settings
                .update { AppSettings.fresh().copy(useLocation = true) }
        }
        val vm = AppViewModel(app, SavedStateHandle())
        runMainUntil { vm.main.value != null }
        return vm
    }

    /** Another terminal to leave from, going to the same place: the time stays, and the answer is that terminal's. */
    @Test
    fun leavingFromAnotherTerminalKeepsTheTime() {
        val vm = locatedAt(TripDemo.atSf)

        fun ends() = vm.main.value?.ends

        fun pick(
            from: String,
            to: String,
        ) {
            vm.trips.pick(TripPair(from, to))
            runMainUntil {
                vm.main.value
                    ?.route
                    ?.let { it.from.id to it.to.id } == from to to
            }
        }
        val six = parseInstant("2026-12-07T18:00:00-08:00")
        pick(TripDemo.SEAPLANE, TripDemo.SF)
        vm.ends.arrive(six, ToChoice.Terminal)
        runMainUntil { ends()?.time?.at == six }
        assertNull(ends()?.arrive?.problem)

        // Oakland's last boat today has left.
        pick("oakland", TripDemo.SF)
        assertEquals(six, ends()?.time?.at)
        assertEquals(
            "Can't make 6:00 PM",
            ends()
                ?.arrive
                ?.problem
                ?.row
                ?.text,
        )

        // Somewhere else to go ends it, also once they go back.
        pick(TripDemo.SF, TripDemo.SEAPLANE)
        pick(TripDemo.SEAPLANE, TripDemo.SF)
        assertNull(ends()?.time)
    }

    /** One tap in the picker changes that stop: the other one stays, unless FROM's boats don't go there. A pick, never the seed. */
    @Test
    fun aPickChangesOneStop() {
        val vm = locatedAt(TripDemo.atSf)

        fun pair() =
            vm.main.value
                ?.route
                ?.let { it.from.id to it.to.id }

        fun tap(
            stop: RouteStop,
            terminal: String,
        ) = vm.trips.pickStop(stop, terminal, pair()!!.let { BrowseRoute(it.first, it.second) })
        vm.trips.pick(TripPair(TripDemo.SF, TripDemo.SEAPLANE))
        runMainUntil { pair() == TripDemo.SF to TripDemo.SEAPLANE }
        val seed = storedSettings().seed

        tap(RouteStop.To, "oakland")
        runMainUntil { pair() == TripDemo.SF to "oakland" }
        tap(RouteStop.To, TripDemo.SEAPLANE)
        runMainUntil { pair() == TripDemo.SF to TripDemo.SEAPLANE }

        // No boats from Oakland to Alameda Seaplane: Oakland's likely destination.
        val snapshot = app.graph.current.timetable.snapshot.value
        assertFalse(snapshot.serves(BrowseRoute("oakland", TripDemo.SEAPLANE)))
        tap(RouteStop.From, "oakland")
        runMainUntil { pair() == "oakland" to TripDemo.SF }
        // Boats from Alameda Seaplane go to San Francisco too: it stays.
        tap(RouteStop.From, TripDemo.SEAPLANE)
        runMainUntil { pair() == TripDemo.SEAPLANE to TripDemo.SF }
        // The terminal they were going to.
        tap(RouteStop.From, TripDemo.SF)
        runMainUntil { pair()?.first == TripDemo.SF && pair()?.second != TripDemo.SF }
        assertEquals(
            TripSource.Pick,
            vm.trips.choice.value
                ?.source,
        )
        assertEquals(seed, storedSettings().seed)
    }

    /** Two picks close together: the trip is the last one's, however long the first takes to read and save. */
    @Test
    fun theLastOfTwoQuickPicksStays() {
        heldFirst { trips ->
            trips.pick(TripPair(TripDemo.SF, TripDemo.SEAPLANE))
            trips.pickStop(RouteStop.To, "oakland", BrowseRoute(TripDemo.SF, TripDemo.SEAPLANE))
        }
        assertEquals(
            "oakland",
            app.graph.current.trips.device.value.pick
                ?.to,
        )
    }

    /** `Forget my trips` right after a pick: the pick, still being saved, doesn't come back. */
    @Test
    fun aPickBeforeForgetIsForgotten() {
        heldFirst { trips ->
            trips.pick(TripPair(TripDemo.SF, TripDemo.SEAPLANE))
            trips.forget()
        }
        val kept = app.graph.current.trips.device.value
        assertNull(kept.pick)
        assertEquals(emptyList(), kept.memory)
    }

    /** Does [taps] while the first of their settings reads is held up, lets it go, and waits until all they started is done. */
    private fun heldFirst(taps: (TripController) -> Unit) {
        locatedAt(TripDemo.atSf)
        val graph = app.graph
        val p = graph.current
        var held: CompletableDeferred<Unit>? = null
        val settings =
            SettingsStore(
                object : DataStore<AppSettings> {
                    override val data =
                        flow {
                            held?.also { held = null }?.await()
                            emitAll(p.settings.data)
                        }

                    override suspend fun updateData(transform: suspend (AppSettings) -> AppSettings) = error("not saved here")
                },
            )
        val slow = Profile(p.kind, p.timetable, settings, p.reminderStore, p.reminders, p.clock, trips = p.trips, live = p.live)
        val scope = CoroutineScope(Dispatchers.Main.immediate + SupervisorJob())
        val saved = runBlocking(Dispatchers.IO) { p.settings.current() }
        val trips =
            TripController(graph, MutableStateFlow(slow), MutableStateFlow(saved), p.timetable.snapshot, scope) {
                LookNow(null, null)
            }
        settled()
        val jobs = scope.coroutineContext.job.children
        val before = jobs.toSet()
        val gate = CompletableDeferred<Unit>()
        held = gate
        taps(trips)
        settled()
        gate.complete(Unit)
        runMainUntil { (jobs.toSet() - before).all { it.isCompleted } }
        scope.cancel()
    }

    /** A confirmed terminal fills in where a pick was made. A pick made meanwhile is the one that stays. */
    @Test
    fun aNewPickIsNotUndoneByTheOneBeforeItSettling() {
        val vm = locatedAt(TripDemo.atSf)
        val store = app.graph.current.trips

        fun at() =
            store.device.value.pick
                ?.at
        grantPrecise(vm)
        show(vm)
        vm.trips.pick(TripPair(TripDemo.SF, TripDemo.SEAPLANE))
        runMainUntil { at() == listOf(TripDemo.SF) }
        repeat(60) { round ->
            val last = if (round % 2 == 0) "oakland" else TripDemo.SEAPLANE
            app.graph.scope.launch { store.update { d -> d.copy(pick = d.pick?.copy(at = emptyList())) } }
            // The old pick is being settled, for a moment that differs from round to round.
            repeat(round % 6) {
                shadowOf(Looper.getMainLooper()).runOneTask()
                Thread.sleep(1)
            }
            vm.trips.pick(TripPair(TripDemo.SF, last))
            runMainUntil {
                store.device.value.pick
                    ?.to == last
            }
            settled()
            assertEquals(
                last,
                store.device.value.pick
                    ?.to,
                "round $round",
            )
        }
    }

    /** Time for what was asked to be saved and read back. */
    private fun settled() =
        repeat(6) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }

    private fun grantPrecise(vm: AppViewModel) {
        shadowOf(app).grantPermissions(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION)
        vm.here.refreshAccess()
        vm.here.locateNow()
    }

    /** The main screen comes up. In the graph's own scope: a store may be mid-write on this thread. */
    private fun show(vm: AppViewModel) {
        val shown = app.graph.scope.launch { vm.trips.onShow(app.graph.current) }
        runMainUntil { shown.isCompleted }
    }

    /** One visit: the main screen shows until [until], then goes away. */
    private fun visit(
        vm: AppViewModel,
        until: () -> Boolean,
    ) {
        show(vm)
        runMainUntil(until)
        shadowOf(Looper.getMainLooper()).idle()
        vm.trips.onHide()
    }

    /** The hint that comes with the fix, after the visit's first choice, counts that visit too: three visits see it. */
    @Test
    fun theHintCountsTheVisitItShowsUpIn() {
        val vm = locatedAt(TripDemo.atSf)

        fun near() =
            vm.trips.choice.value
                ?.source == TripSource.Near

        fun hint() = vm.main.value?.hint == true

        fun visits() = vm.trips.memory.value.hint.visits
        visit(vm) {
            if (!near()) grantPrecise(vm)
            near() && hint() && visits() == 1
        }
        visit(vm) { hint() && visits() == 2 }
        visit(vm) { hint() && visits() == 3 }
        visit(vm) { near() && !hint() }
        assertEquals(3, visits())
    }

    /** The first choice of a visit renews the pick on screen; a later one in the same visit doesn't. */
    @Test
    fun aPickOnScreenIsRenewedOnceAVisit() {
        val vm = locatedAt(TripDemo.atSf)
        val earlier = Demo.now.minusSeconds(600)

        fun pick() = vm.trips.memory.value.pick

        fun shownEarlier() {
            app.graph.scope.launch {
                app.graph.current.trips
                    .update { it.copy(pick = it.pick?.copy(lastShownAt = earlier)) }
            }
            runMainUntil { pick()?.lastShownAt == earlier }
        }
        vm.trips.pick(TripPair(TripDemo.SEAPLANE, TripDemo.SF))
        runMainUntil {
            vm.trips.choice.value
                ?.source == TripSource.Pick
        }
        shownEarlier()
        show(vm)
        runMainUntil { pick()?.lastShownAt?.isAfter(earlier) == true }
        shownEarlier()
        shadowOf(Looper.getMainLooper()).idle()
        assertEquals(earlier, pick()?.lastShownAt)
    }

    /**
     * The picker's `Near you` (commute-model.md "The one-tap override", :core
     * `nearYou`) through the real graph: the engine's rows while location is
     * on, and empty whenever it is off, even with the fix still held in
     * memory: the wish turned off behind the switch's back, and precise
     * location taken back in system settings. About 7 km south of the Ferry
     * Building the demo table names three candidates (the Ferry Building,
     * Seaplane Lagoon, Main Street), and Oakland, the demo's fourth terminal,
     * is more than 30 minutes away by either way there: the rows are the
     * candidates, in the hold's order.
     */
    @Test
    fun nearYouIsTheEnginesRowsAndOnlyWithLocationOn() {
        val g = app.graph
        val vm = locatedAt(TripDemo.between)
        val rows = listOf(TripDemo.SF, TripDemo.SEAPLANE, "main-street-alameda")
        // No grant yet, so no fix either.
        assertEquals(emptyList(), vm.trips.near.value)

        grantPrecise(vm)
        runMainUntil { vm.trips.near.value == rows }

        // The wish off without the switch (which would clear the fix): the fix is held, and still nothing is near.
        runBlocking { g.current.settings.update { it.copy(useLocation = false) } }
        runMainUntil {
            vm.trips.near.value
                .isEmpty()
        }
        assertNotNull(
            g.here.state.value
                .located(),
            "the fix is still held; the gate empties Near you",
        )
        runBlocking { g.current.settings.update { it.copy(useLocation = true) } }
        runMainUntil { vm.trips.near.value == rows }

        // Precise location taken back (approximate left): the fix is still held, and nothing is near.
        shadowOf(app).denyPermissions(Manifest.permission.ACCESS_FINE_LOCATION)
        vm.here.refreshAccess()
        runMainUntil {
            vm.trips.near.value
                .isEmpty()
        }
        assertNotNull(
            g.here.state.value
                .located(),
            "the fix is still held; the gate empties Near you",
        )
    }

    /**
     * At the Ferry Building the demo table gives every one of the demo's four
     * terminals a time, so `Near you` would be every terminal the picker
     * lists: there is no group, though the Ferry Building is held (`Closest
     * to me` names it).
     */
    @Test
    fun nearYouIsEmptyWhenItWouldListEveryTerminal() {
        val vm = locatedAt(TripDemo.atSf)
        grantPrecise(vm)
        runMainUntil {
            app.graph.here.state.value
                .located()
                ?.terminal == TripDemo.SF
        }
        shadowOf(Looper.getMainLooper()).idle()
        assertEquals(TripDemo.SF, vm.trips.closestTerminal())
        assertEquals(emptyList(), vm.trips.near.value)
    }

    /** The settings the screen reads: the demo profile here, as on the emulator. */
    private fun storedSettings(): AppSettings =
        runBlocking {
            app.graph.current.settings
                .current()
        }

    /**
     * The main screen's `Getting there` row through the real graph
     * (docs/design/mode-picker.md): MainActivity hands the row's taps to
     * [AppViewModel.chooseGettingThere] and [AppViewModel.typeTimeToFrom], which
     * write through [dev.whenboat.app.ui.TripController] with FROM the route
     * on screen's, and the main screen follows.
     */
    @Test
    fun theGettingThereRowWritesThroughTheTripController() {
        val vm = locatedAt(TripDemo.downtown)
        // Hidden until location is in use (wished on and precise).
        assertNull(vm.main.value?.gettingThere)
        grantPrecise(vm)
        runMainUntil { vm.main.value?.gettingThere == GettingThere.Walk }
        val from = assertNotNull(vm.main.value?.route).from.id

        vm.chooseGettingThere(GettingThere.Drive)
        runMainUntil { vm.main.value?.gettingThere == GettingThere.Drive }
        // For this FROM only: the default stays Walk.
        assertEquals(GettingThere.Walk.wire, storedSettings().gettingThere)
        assertEquals(GettingThere.Drive.wire, storedSettings().terminals.getValue(from).gettingThere)
        assertTrue(storedSettings().gettingThereAsked)

        // A FROM reached the rider's own way shows Bus; Walk writes the mode and brings the estimate back.
        runBlocking {
            app.graph.current.settings
                .update { it.copy(terminals = it.terminals + (from to TerminalTime(typedMinutes = 12, ownTime = true))) }
        }
        runMainUntil { vm.main.value?.gettingThere == GettingThere.Other }
        vm.chooseGettingThere(GettingThere.Walk)
        runMainUntil { vm.main.value?.gettingThere == GettingThere.Walk }
        assertFalse(storedSettings().terminals.getValue(from).ownTime)
        assertEquals(GettingThere.Walk.wire, storedSettings().terminals.getValue(from).gettingThere)

        // Bus, then its `Time to {FROM}`: FROM's typed minutes, which the answer uses.
        vm.chooseGettingThere(GettingThere.Other)
        vm.typeTimeToFrom(20)
        runMainUntil { vm.main.value?.gettingThere == GettingThere.Other && vm.main.value?.fromMinutes == 20 }
        assertEquals(20, storedSettings().terminals.getValue(from).typedMinutes)
        assertEquals(
            20,
            vm.main.value
                ?.route
                ?.plan
                ?.accessMinutes,
            "the answer uses the typed time",
        )
    }

    @Test
    fun aRestoredBackupOnANewPhoneAsksAgain() {
        // Settings come back from a backup; the device file never does.
        val restored = AppSettings.fresh().copy(useLocation = true, seed = TripSeed("alameda-seaplane", "sf-ferry-building"))
        stored(
            runBlocking {
                java.io
                    .ByteArrayOutputStream()
                    .also { SettingsSerializer.writeTo(restored, it) }
                    .toString()
            },
        )
        val vm = viewModel()
        runMainUntil { vm.trips.setup.value == SetupUi.Ask }
        assertNull(vm.trips.memory.value.askedAt)
        assertTrue(
            vm.trips.memory.value.memory
                .isEmpty(),
        )
    }
}
