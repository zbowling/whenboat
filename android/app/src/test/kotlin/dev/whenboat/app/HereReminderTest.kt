package dev.whenboat.app

import android.Manifest
import android.app.Application
import android.net.Uri
import android.os.Looper
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.lifecycle.SavedStateHandle
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.data.DemoLocation
import dev.whenboat.app.settings.AccessMode
import dev.whenboat.app.trips.FromChoice
import dev.whenboat.app.ui.AppViewModel
import dev.whenboat.app.ui.ReminderSheetContent
import dev.whenboat.app.ui.SavedSheet
import dev.whenboat.app.ui.SavedUi
import dev.whenboat.app.ui.Screen
import dev.whenboat.app.ui.SheetState
import dev.whenboat.app.ui.SheetView
import dev.whenboat.app.ui.fixKey
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.parseInstant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The reminder sheet with location (docs/domain/travel-time.md, "The reminder
 * sheet" and "Typed-only surfaces"), over the debug demo: its timetable, its
 * synthetic travel table and its injected fix (never the OS). The default only
 * ever moves an alert earlier, says why, and is never what a saved sheet keeps;
 * the tile and `Remind me` open the first sailing catchable under it.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class HereReminderTest {
    @get:Rule val compose = createComposeRule()

    private val app: Application = ApplicationProvider.getApplicationContext()
    private val sf = "sf-ferry-building"
    private val seaplane = "alameda-seaplane"
    private val t1720 = "sfbay:2026-12-07:T1720:$sf:$seaplane"

    private fun runMainUntil(done: () -> Boolean) {
        val until = System.currentTimeMillis() + 10_000
        while (!done() && System.currentTimeMillis() < until) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        assertTrue(done(), "timed out")
    }

    /** The activity's saved state, as the view model writes it (what survives process death). */
    private val saved = SavedStateHandle()

    private fun savedUi(): SavedUi? = SavedUi.decode(saved.get<String>("ui"))

    /** The demo at [now] with the switch on, precise location granted, and one injected fix taken: a hold of 33 min. */
    private fun located(now: String): AppViewModel {
        shadowOf(app).grantPermissions(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION)
        val g = app.graph
        runBlocking {
            g.start()
            g.setDemo(DemoConfig(fixedNow = parseInstant(now)))
            // The commute-era location path (kept beside the commute model): TripAppTest covers the new one.
            g.current.settings.update { it.copy(tripModel = false, estimateFromLocation = true) }
        }
        val vm = AppViewModel(app, saved)
        runMainUntil { vm.main.value?.hereRoute != null }
        val p = g.current
        runBlocking {
            g.here.refreshAccess()
            g.here.locate(g.locationSource(p), g.travelTable(p), { vm.main.value?.hereRoute }, p::now)
        }
        runMainUntil {
            vm.main.value
                ?.here
                ?.held != null
        }
        return vm
    }

    /**
     * The commute model at [now], as a rider has it: walking from the Ferry
     * Building, 15 minutes of their own, location on, and one injected fix
     * taken 1.4 km away.
     */
    private fun locatedTrip(now: String): AppViewModel {
        shadowOf(app).grantPermissions(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION)
        val g = app.graph
        runBlocking {
            g.start()
            g.setDemo(DemoConfig(fixedNow = parseInstant(now)))
            g.current.settings.update { Demo.trip(sf, seaplane, 15).copy(useLocation = true) }
        }
        val vm = AppViewModel(app, saved)
        g.here.refreshAccess()
        val shown = g.scope.launch { vm.trips.onShow(g.current) }
        runMainUntil { shown.isCompleted && vm.trips.inputs.value.locationOn && vm.main.value?.hereRoute != null }
        vm.here.locateNow()
        runMainUntil {
            vm.main.value
                ?.route
                ?.plan
                ?.paced
                ?.fromBand == true
        }
        return vm
    }

    /** The demo with the switch on and the grant, the evening window by [mode]; nothing taken yet. */
    private fun visible(mode: AccessMode): Pair<AppViewModel, Job> {
        shadowOf(app).grantPermissions(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION)
        val g = app.graph
        runBlocking {
            g.start()
            g.setDemo(DemoConfig(fixedNow = parseInstant("2026-12-07T16:36:00-08:00")))
            g.current.settings.update { it.copy(tripModel = false) }
            g.current.settings.update { s ->
                s.copy(estimateFromLocation = true, commutes = s.commutes.map { it.copy(evening = it.evening.copy(mode = mode)) })
            }
        }
        val vm = AppViewModel(app, SavedStateHandle())
        runMainUntil {
            vm.main.value
                ?.hereRoute
                ?.mode
                ?.wire == mode.wire
        }
        // As MainActivity does while the screen is started.
        val job = CoroutineScope(Dispatchers.Main).launch { vm.here.whileVisible(g.current) }
        return vm to job
    }

    /** The screen becoming visible with no usable band takes one fix (the demo's injected one): the band and the hold. */
    @Test
    fun showingTheScreenTakesAFix() {
        val (vm, job) = visible(AccessMode.Walk)
        runMainUntil {
            vm.main.value
                ?.here
                ?.held != null
        }
        assertEquals(
            "Leave here by 4:42 · 5:20 ferry",
            vm.main.value!!
                .answer!!
                .text.detail,
        )
        job.cancel()
    }

    /** A bike window has no table: nothing is looked up for it (no fix is asked for at all), and the answer is typed. */
    @Test
    fun aModeWithoutATableTakesNoFix() {
        val (vm, job) = visible(AccessMode.Bike)
        val until = System.currentTimeMillis() + 1_500
        while (System.currentTimeMillis() < until) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        assertEquals(false, app.graph.here.state.value.attempting)
        assertEquals(null, app.graph.here.state.value.held)
        assertEquals(
            "Leave work by 5:00 · 5:20 ferry",
            vm.main.value!!
                .answer!!
                .text.detail,
        )
        job.cancel()
    }

    @Test
    fun theSheetStartsAtTheHoldAndSaysWhy() {
        val vm = located("2026-12-07T16:36:00-08:00")
        assertEquals(
            "Leave here by 4:42 · 5:20 ferry",
            vm.main.value!!
                .answer!!
                .text.detail,
        )
        vm.sheets.open(sf, seaplane, "2026-12-07", t1720)
        val st = assertNotNull(vm.sheets.state.value)
        assertEquals(33, st.accessMinutes)
        assertEquals(
            listOf("17–33 min walk from here", "© OpenStreetMap contributors", "Demo location", "Demo travel times"),
            st.caption.map { it.text },
        )
        assertEquals("https://www.openstreetmap.org/copyright", st.caption[1].url)
        // What the activity's saved state would keep: the typed default, never the location-set one.
        assertEquals(15, SavedSheet.of(st).accessMinutes)
        // Once the rider moves the stepper the minutes are theirs, and the caption goes.
        vm.sheets.edit { it.copy(accessMinutes = 30) }
        assertEquals(
            emptyList(),
            vm.sheets.state.value!!
                .caption,
        )
        assertEquals(30, SavedSheet.of(vm.sheets.state.value!!).accessMinutes)
    }

    /**
     * At 5:12 the 5:20's row says `can't walk there in time`. Its sheet keeps
     * that explanation, the engine's `Can't walk to the 5:20 PM ferry in
     * time` (travel-time.md, "Off and fallbacks", Reminders: "The sheet shows
     * the cannot line"), never `Time to leave now` for a boat the row just
     * said can't be reached.
     */
    @Test
    fun aRowYouCantWalkToInTimeSaysSoInItsSheet() {
        val vm = located("2026-12-07T17:12:00-08:00")
        assertEquals(
            "can't walk there in time",
            vm.main.value!!
                .rows
                .first { it.sailingId == t1720 }
                .leave,
        )
        vm.sheets.open(sf, seaplane, "2026-12-07", t1720)
        val st = assertNotNull(vm.sheets.state.value)
        val cannot = vm.sheets.cannotLine(st)
        val p = app.graph.current
        val board =
            assertNotNull(
                p.timetable.snapshot.value
                    .dayBoard(sf, seaplane, "2026-12-07", p.now()),
            )
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                ReminderSheetContent(SheetView(st, board, p.now(), ClockFormat.H12, null, emptyList(), cannotLine = cannot), {}, {}, {}, {})
            }
        }
        compose.onNodeWithText("Can't walk to the 5:20\u00A0PM ferry in time").assertExists()
        compose.onNodeWithText("Time to leave now").assertDoesNotExist()
    }

    /** The rider may know better (a taxi): their own minutes arm the 5:20, and the cannot line stays under the alert. */
    @Test
    fun theCannotLineStaysWhenTheRidersOwnMinutesArmIt() {
        val vm = located("2026-12-07T17:12:00-08:00")
        vm.sheets.open(sf, seaplane, "2026-12-07", t1720)
        vm.sheets.edit { it.copy(accessMinutes = 0, marginMinutes = 0) }
        val st = assertNotNull(vm.sheets.state.value)
        val cannot = vm.sheets.cannotLine(st)
        val p = app.graph.current
        val board =
            assertNotNull(
                p.timetable.snapshot.value
                    .dayBoard(sf, seaplane, "2026-12-07", p.now()),
            )
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                ReminderSheetContent(SheetView(st, board, p.now(), ClockFormat.H12, null, emptyList(), cannotLine = cannot), {}, {}, {}, {})
            }
        }
        compose.onNodeWithText("Set leave alert").assertExists()
        compose.onNodeWithText("Can't walk to the 5:20\u00A0PM ferry in time").assertExists()
        // Never saved: a restored sheet has no location state to say it from.
        assertTrue("walk to" !in SavedUi(listOf(Screen.Main), SavedSheet.of(st)).encode())
    }

    /**
     * The sheet's cannot line follows the live clock and fix, as the row does:
     * opened at 5:05 while the 5:20 is still catchable and left open past its
     * leave time, with a new fix at 5:12 it says the row's `can't walk there in
     * time`, never `Time to leave now`.
     */
    @Test
    fun theCannotLineFollowsTheClockWhileTheSheetIsOpen() {
        val vm = located("2026-12-07T17:05:00-08:00")
        assertTrue(
            vm.main.value!!
                .rows
                .first { it.sailingId == t1720 }
                .leave != "can't walk there in time",
        )
        vm.sheets.open(sf, seaplane, "2026-12-07", t1720)
        val g = app.graph
        runBlocking {
            g.setDemo(DemoConfig(fixedNow = parseInstant("2026-12-07T17:12:00-08:00")))
            g.current.settings.update { it.copy(tripModel = false) }
        }
        runMainUntil { vm.main.value?.hereRoute != null && g.current.now() == parseInstant("2026-12-07T17:12:00-08:00") }
        val p = g.current
        runBlocking { g.here.locate(g.locationSource(p), g.travelTable(p), { vm.main.value?.hereRoute }, p::now) }
        runMainUntil {
            vm.main.value
                ?.rows
                ?.firstOrNull { it.sailingId == t1720 }
                ?.leave == "can't walk there in time"
        }
        val st = assertNotNull(vm.sheets.state.value)
        val cannot = vm.sheets.cannotLine(st)
        val board =
            assertNotNull(
                p.timetable.snapshot.value
                    .dayBoard(sf, seaplane, "2026-12-07", p.now()),
            )
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                ReminderSheetContent(SheetView(st, board, p.now(), ClockFormat.H12, null, emptyList(), cannotLine = cannot), {}, {}, {}, {})
            }
        }
        compose.onNodeWithText("Can't walk to the 5:20\u00A0PM ferry in time").assertExists()
        compose.onNodeWithText("Time to leave now").assertDoesNotExist()
    }

    @Test
    fun anotherDaysBoatGetsTodaysDefault() {
        val vm = located("2026-12-07T16:36:00-08:00")
        vm.sheets.open(sf, seaplane, "2026-12-08", "sfbay:2026-12-08:T1720:$sf:$seaplane")
        val st = assertNotNull(vm.sheets.state.value)
        assertEquals(15, st.accessMinutes)
        assertEquals(emptyList(), st.caption)
    }

    /**
     * At 4:58 PM the usual time still makes the 5:20 (leave by 5:00); from here
     * its leave-by has passed, so the main screen answers with the 6:05 and
     * `Remind me` opens the sheet for that boat.
     */
    @Test
    fun remindMeOpensTheFirstSailingCatchableUnderTheSheetsDefault() {
        val vm = locatedTrip("2026-12-07T16:58:00-08:00")
        assertEquals(
            "Leave here by 5:27 · 6:05 ferry",
            vm.main.value!!
                .answer!!
                .text.detail,
        )
        val link = vm.handleLink(Uri.parse("whenboat://remind"))!!
        runMainUntil { link.isCompleted }
        val st = assertNotNull(vm.sheets.state.value)
        assertEquals("sfbay:2026-12-07:T1805:$sf:$seaplane", st.sailingId)
        assertEquals(33, st.accessMinutes)
        assertNotSaved(st)
    }

    /**
     * A sailing remindTarget chose is a location-derived choice: the sheet is
     * never written to the activity's saved state (process death closes it).
     */
    private fun assertNotSaved(st: SheetState) {
        assertTrue(st.chosenByLocation)
        assertNull(SavedSheet.kept(st))
        runMainUntil { savedUi() != null }
        shadowOf(Looper.getMainLooper()).idle()
        assertNull(savedUi()?.sheet)
        assertTrue("T1805" !in saved.get<String>("ui").orEmpty())
    }

    /** The tile names its own (typed) sailing; with a hold in memory the sheet opens for remindTarget's instead. */
    @Test
    fun theTileOpensRemindTargetWhileAHoldIsInMemory() {
        val vm = locatedTrip("2026-12-07T16:58:00-08:00")
        val link = vm.handleLink(Uri.parse("whenboat://remind?sailing=${Uri.encode(t1720)}"))!!
        runMainUntil { link.isCompleted }
        val st = assertNotNull(vm.sheets.state.value)
        assertEquals("sfbay:2026-12-07:T1805:$sf:$seaplane", st.sailingId)
        assertNotSaved(st)
    }

    /** With no start set, where the rider is says nothing about the trip: the sheet opens for the usual time's boat. */
    @Test
    fun aClearedStartOpensTheTypedSailing() {
        val vm = locatedTrip("2026-12-07T16:58:00-08:00")
        vm.ends.leave(FromChoice.None)
        runMainUntil { vm.main.value?.startsHere == false }
        val link = vm.handleLink(Uri.parse("whenboat://remind"))!!
        runMainUntil { link.isCompleted }
        val st = assertNotNull(vm.sheets.state.value)
        assertEquals(t1720, st.sailingId)
        assertEquals(false, st.chosenByLocation)
    }

    /** With the switch off nothing changes: the typed sailing and minutes, as before location. */
    @Test
    fun withTheSwitchOffTheTileIsTyped() {
        val vm = located("2026-12-07T16:48:00-08:00")
        vm.here.setLocation(false)
        runMainUntil { vm.main.value?.hereRoute == null }
        val link = vm.handleLink(Uri.parse("whenboat://remind?sailing=${Uri.encode(t1720)}"))!!
        runMainUntil { link.isCompleted }
        val st = assertNotNull(vm.sheets.state.value)
        assertEquals(t1720 to 15, st.sailingId to st.accessMinutes)
        assertEquals(emptyList(), st.caption)
        // The typed sheet is kept across process death, as before location.
        assertEquals(false, st.chosenByLocation)
        runMainUntil { savedUi()?.sheet != null }
        assertEquals(t1720, savedUi()?.sheet?.sailingId)
    }

    /** Debug demo: moving the injected fix while the screen is visible takes a fix there straight away, not at the next show. */
    @Test
    fun movingTheDemoFixWhileVisibleTakesANewFix() {
        val (vm, job) = visible(AccessMode.Walk)
        runMainUntil {
            vm.main.value
                ?.here
                ?.held
                ?.basisMinutes == 33
        }
        // Next to the Ferry Building: a short walk, within the rider's own 15 minutes.
        app.graph.setDemoLocation(DemoLocation(37_795_000, -122_395_000, 10.0))
        runMainUntil {
            vm.main.value
                ?.here
                ?.held
                ?.basisMinutes == 15
        }
        assertEquals(
            "Leave work by 5:00 · 5:20 ferry",
            vm.main.value!!
                .answer!!
                .text.detail,
        )
        job.cancel()
    }
}
