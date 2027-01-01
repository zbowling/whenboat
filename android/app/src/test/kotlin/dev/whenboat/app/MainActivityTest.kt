package dev.whenboat.app

import android.Manifest
import android.app.Application
import android.content.Intent
import android.os.Looper
import android.provider.Settings
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityManager
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.lifecycle.ViewModelProvider
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.data.DemoLocation
import dev.whenboat.app.settings.CarryOver
import dev.whenboat.app.ui.AppViewModel
import dev.whenboat.app.ui.RouteStop
import dev.whenboat.app.ui.TAB_LIVE
import dev.whenboat.app.ui.TAB_NEXT
import dev.whenboat.app.ui.TAB_SETTINGS
import dev.whenboat.core.engine.TripSource
import kotlinx.coroutines.runBlocking
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/** What the activity itself opens over the answer: the reminder sheet, the terminal pickers and the note after a move from commutes. */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w411dp-h891dp-xhdpi")
class MainActivityTest {
    @get:Rule val compose = createEmptyComposeRule()
    private val app: Application = ApplicationProvider.getApplicationContext()

    /** Lets the app run until [done]. The track never rests, so the test moves its clock itself. */
    private fun runUntil(
        what: String,
        done: () -> Boolean,
    ) {
        val until = System.currentTimeMillis() + 20_000
        while (!done() && System.currentTimeMillis() < until) {
            compose.mainClock.advanceTimeBy(100)
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        assertTrue(done(), "timed out: $what")
    }

    private fun shown(m: SemanticsMatcher) = compose.onAllNodes(m).fetchSemanticsNodes().isNotEmpty()

    private fun waitFor(m: SemanticsMatcher) = runUntil(m.description) { shown(m) }

    private fun waitToGo(m: SemanticsMatcher) = runUntil("no ${m.description}") { !shown(m) }

    /** Taps a row of the picker's list once the sheet has risen and the row has scrolled into view. */
    private fun tapRow(m: SemanticsMatcher) {
        compose.mainClock.advanceTimeBy(1_000)
        compose.onNode(m).performScrollTo()
        compose.mainClock.advanceTimeBy(1_000)
        compose.onNode(m).performClick()
    }

    /** The demo rider's main screen at Mon 4:48 PM. */
    private fun atTheAnswer(test: (AppViewModel) -> Unit) {
        runBlocking { app.graph.start() }
        compose.mainClock.autoAdvance = false
        val intent =
            Intent(app, MainActivity::class.java)
                .putExtra(DemoConfig.EXTRA_DEMO, true)
                .putExtra(DemoConfig.EXTRA_FIXED_NOW, "2026-12-07T16:48:00-08:00")
        ActivityScenario.launch<MainActivity>(intent).use { scenario ->
            waitFor(answer)
            lateinit var vm: AppViewModel
            scenario.onActivity { vm = ViewModelProvider(it)[AppViewModel::class.java] }
            test(vm)
        }
    }

    private val answer = hasContentDescription("Leave here in 12 minutes", substring = true)

    @Test
    fun theAnswerOpensItsReminderSheet() =
        atTheAnswer { vm ->
            compose.onNode(answer).performClick()
            waitFor(hasText("Set leave alert"))
            assertEquals("T1720", assertNotNull(vm.sheets.state.value).sailingId.split(":")[2])
        }

    /** As after a restart whose timetable no longer has the sheet's boats. */
    @Test
    fun aSheetWhoseBoatsAreGoneCloses() =
        atTheAnswer { vm ->
            vm.sheets.open("nowhere", "elsewhere", "2026-12-07", "x:2026-12-07:T1:nowhere:elsewhere")
            assertNotNull(vm.sheets.state.value)
            runUntil("the sheet closes") { vm.sheets.state.value == null }
        }

    @Test
    fun aStopOpensItsPicker() =
        atTheAnswer { vm ->
            compose.onNode(hasContentDescription("To Alameda Seaplane Lagoon Ferry Terminal")).performClick()
            waitFor(hasText("Main Street Alameda Ferry Terminal"))
            tapRow(hasText("Main Street Alameda Ferry Terminal"))
            runUntil("the picked stop shows") {
                vm.main.value
                    ?.route
                    ?.to
                    ?.id == "main-street-alameda"
            }
            waitToGo(hasText("Cancel"))
        }

    /** `Closest to me` after Don't allow: the system's question while Android still shows it, else the app's page in Settings. */
    @Test
    fun closestToMeAsksWhileAndroidStillDoes() =
        atTheAnswer { vm ->
            runBlocking {
                app.graph.current.settings
                    .update { it.copy(useLocation = true) }
            }
            runUntil("the wish is on") { vm.settings.value.useLocation }
            for (asks in listOf(true, false)) {
                shadowOf(app.packageManager).setShouldShowRequestPermissionRationale(Manifest.permission.ACCESS_FINE_LOCATION, asks)
                vm.showRoutePicker(RouteStop.From)
                waitFor(hasText("Closest to me"))
                tapRow(hasText("Closest to me"))
                waitToGo(hasText("Cancel"))
                val opened = generateSequence { shadowOf(app).nextStartedActivity }.map { it.action }.toList()
                assertEquals(!asks, Settings.ACTION_APPLICATION_DETAILS_SETTINGS in opened, "$asks: $opened")
                assertEquals(asks, "android.content.pm.action.REQUEST_PERMISSIONS" in opened, "$asks: $opened")
            }
        }

    /** A fix that turns the trip while Live boats is up is said back on Next boat, where that trip shows, and only once. */
    @Test
    fun theNewTripWaitsForTheAnswersTab() {
        val spoken = shadowOf(app.getSystemService(AccessibilityManager::class.java)).apply { setEnabled(true) }

        fun said() =
            spoken.sentAccessibilityEvents
                .filter { it.eventType == AccessibilityEvent.TYPE_ANNOUNCEMENT }
                .map { it.text.joinToString("") }
        atTheAnswer { vm ->
            // Someone at San Francisco's dock, then at Alameda Seaplane's.
            shadowOf(app).grantPermissions(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION)
            runBlocking {
                app.graph.current.settings
                    .update { it.copy(useLocation = true) }
            }

            fun locatedAt(
                spot: DemoLocation,
                terminal: String,
            ) {
                app.graph.setDemoLocation(spot)
                vm.here.refreshAccess()
                vm.here.locateNow()
                runUntil("the trip from $terminal") {
                    vm.trips.choice.value
                        ?.run { source == TripSource.Near && from == terminal } == true
                }
            }
            locatedAt(TripDemo.atSf, TripDemo.SF)
            val seaplane = DemoLocation(37_776_400, -122_298_700, 10.0)
            for (
            (tab, spot, terminal) in
            listOf(Triple(TAB_LIVE, seaplane, TripDemo.SEAPLANE), Triple(TAB_SETTINGS, TripDemo.atSf, TripDemo.SF))
            ) {
                val before = said()
                vm.selectTab(tab)
                locatedAt(spot, terminal)
                compose.mainClock.advanceTimeBy(1_000)
                shadowOf(Looper.getMainLooper()).idle()
                assertEquals(before, said())
                val text = assertNotNull(vm.trips.announcement.value).text
                vm.selectTab(TAB_NEXT)
                runUntil("it is said") { said().size > before.size }
                compose.mainClock.advanceTimeBy(1_000)
                shadowOf(Looper.getMainLooper()).idle()
                assertEquals(before + text, said())
            }
        }
    }

    @Test
    fun theNoteAfterCommutesShowsOnce() =
        atTheAnswer {
            val settings = app.graph.current.settings
            runBlocking { settings.update { it.copy(carryOver = CarryOver(pending = false, notes = listOf("labels"))) } }
            waitFor(hasText("OK"))
            compose.onNode(hasText("commute windows", substring = true, ignoreCase = true)).assertIsDisplayed()
            compose.onNode(hasText("OK")).performClick()
            waitToGo(hasText("OK"))
        }
}
