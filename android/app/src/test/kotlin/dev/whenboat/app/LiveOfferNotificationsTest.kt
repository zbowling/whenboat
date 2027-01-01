package dev.whenboat.app

import android.Manifest
import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Looper
import androidx.lifecycle.SavedStateHandle
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.reminders.Channels
import dev.whenboat.app.ui.AppViewModel
import dev.whenboat.app.ui.FromEnd
import dev.whenboat.app.ui.SheetState
import dev.whenboat.app.ui.liveCanPost
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.engine.parseInstant
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The reminder sheet's `Show on Lock Screen` and `On my way` without
 * notifications (docs/domain/live-activity.md "Built: one rule on both
 * platforms", "Notifications or Live Activities off"): offered before the ask,
 * so the tap still asks; once the ask was answered with Don't allow (or below
 * API 33, where there is no ask) neither is offered, as iOS offers On my way
 * only with Live Activities on. A tap never silently does nothing.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class LiveOfferNotificationsTest {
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

    /** The demo at 4:36 PM with the 5:20 ferry's sheet open: On my way is the engine's offer then. */
    private fun sheet(): Pair<AppViewModel, SheetState> {
        val g = app.graph
        runBlocking {
            g.start()
            g.setDemo(DemoConfig(fixedNow = parseInstant("2026-12-07T16:36:00-08:00")))
        }
        val vm = AppViewModel(app, SavedStateHandle())
        runMainUntil { vm.main.value != null }
        vm.sheets.open(sf, seaplane, "2026-12-07", t1720)
        return vm to assertNotNull(vm.sheets.state.value)
    }

    @Test
    fun theRule() {
        assertTrue(liveCanPost(allowed = true, canAsk = false, askDenied = true), "allowed: whatever the ask said")
        assertTrue(liveCanPost(allowed = false, canAsk = true, askDenied = false), "before the ask: the tap asks")
        assertFalse(liveCanPost(allowed = false, canAsk = true, askDenied = true), "after Don't allow")
        assertFalse(liveCanPost(allowed = false, canAsk = false, askDenied = false), "no ask can allow them")
    }

    @Test
    fun beforeTheAskBothAreOfferedAndAfterADenialNeither() {
        val (vm, st) = sheet()
        val before = assertNotNull(vm.sheets.liveOffer(st), "offered before the ask, so the tap asks")
        assertTrue(before.onMyWay)
        runMainUntil {
            vm.main.value
                ?.answer
                ?.primary
                ?.sailingId == t1720
        }
        assertNotNull(vm.sheets.answerStart(vm.main.value))
        vm.sheets.liveAskAnswered(granted = false)
        assertNull(vm.sheets.liveOffer(st), "Don't allow: neither Show on Lock Screen nor On my way")
        assertNull(vm.sheets.answerStart(vm.main.value))
        // Allowed later (in the system's settings): both come back.
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        assertEquals(true, vm.sheets.liveOffer(st)?.onMyWay)
    }

    /** On my way follows the rider from where they are: never offered or started for a trip from a saved place. */
    @Test
    fun fromASavedPlaceTheSheetHasNoOnMyWay() {
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        val (vm, st) = sheet()
        assertTrue(assertNotNull(vm.sheets.liveOffer(st)).onMyWay)
        runBlocking {
            app.graph.current.trips
                .update { it.copy(ends = EndsDemo.fromHome) }
        }
        runMainUntil {
            vm.main.value
                ?.ends
                ?.from is FromEnd.Place
        }
        assertEquals(false, vm.sheets.liveOffer(st)?.onMyWay)
        vm.sheets.onMyWay()
        shadowOf(Looper.getMainLooper()).idle()
        assertNotNull(vm.sheets.state.value, "the sheet stays as it was")
        assertFalse(app.graph.onTheWay.active)
    }

    @Test
    fun theAnswerUsesTheSheetsMinutesAndNeverStartsADifferentTrip() {
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        val (vm, _) = sheet()
        vm.sheets.close()
        val armed = Demo.reminder.copy(accessMinutes = 18, marginMinutes = 7)
        runBlocking {
            app.graph.current.reminderStore
                .update { it.copy(reminders = listOf(armed)) }
        }
        runMainUntil {
            vm.reminders.value.armed
                .contains(armed) && vm.main.value
                ?.answer
                ?.primary
                ?.sailingId == t1720
        }
        val main = assertNotNull(vm.main.value)
        val tapped = assertNotNull(vm.sheets.answerStart(main))
        assertEquals(18, tapped.accessMinutes)
        assertEquals(7, tapped.marginMinutes)
        assertNull(vm.sheets.state.value)
        val atGate = main.copy(answer = assertNotNull(main.answer).copy(atTerminal = true))
        assertNull(vm.sheets.answerStart(atGate))
        var refused = 0
        vm.sheets.startAnswerTrip(atGate, tapped) { refused++ }
        vm.sheets.startAnswerTrip(main, tapped.copy(sailingId = "other")) { refused++ }
        vm.sheets.startAnswerTrip(main, tapped.copy(accessMinutes = 1)) { refused++ }
        assertEquals(3, refused)
        assertFalse(app.graph.onTheWay.active)
        // A second tap, while the first one's trip starts or once it runs, is not a failure.
        vm.sheets.startAnswerTrip(main, tapped) { refused++ }
        vm.sheets.startAnswerTrip(main, tapped) { refused++ }
        runMainUntil { vm.sheets.onTrip.value == t1720 }
        vm.sheets.startAnswerTrip(main, tapped) { refused++ }
        assertEquals(3, refused)
        assertNull(vm.sheets.answerStart(main))
        // The trip finishes its disk write on the main dispatcher. Let it resume while reading the session.
        val read =
            app.graph.scope.async {
                app.graph.current.live
                    .current()
            }
        runMainUntil { read.isCompleted }
        val running = assertNotNull(runBlocking { read.await() })
        assertEquals(18, running.accessMinutes)
        assertEquals(7, running.marginMinutes)
        assertFalse(runBlocking { app.graph.onTheWay.start(app.graph.current, tapped, fromAnswer = true) })
        val trip = assertNotNull(vm.sheets.trip.value)
        vm.sheets.stopTrip(trip - 1)
        assertEquals(t1720, vm.sheets.onTrip.value)
        vm.sheets.stopTrip(trip)
        runMainUntil { vm.sheets.onTrip.value == null }
        assertNotNull(vm.sheets.answerStart(main))
    }

    /** On my way, from the panel or the sheet, is a look that counts as a pick, once the trip runs: in the memory only. */
    @Test
    fun aStartedTripIsRememberedAsATripTheRiderChose() {
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        val (vm, _) = sheet()
        runMainUntil {
            vm.main.value
                ?.answer
                ?.primary
                ?.sailingId == t1720
        }

        fun remembered(): TripEntry? =
            vm.trips.memory.value.memory
                .singleOrNull { it.picked && it.from == sf && it.to == seaplane }

        fun stop() {
            vm.sheets.stopTrip()
            runMainUntil { vm.sheets.onTrip.value == null }
            app.graph.scope.launch {
                app.graph.current.trips
                    .update { d -> d.copy(memory = d.memory.filterNot { it.picked }) }
            }
            runMainUntil { remembered() == null }
        }
        // The answer can be drawn before a trip is chosen, and only a chosen trip is remembered.
        runMainUntil { vm.trips.choice.value != null }
        assertNull(remembered())
        vm.sheets.onMyWay()
        runMainUntil { remembered() != null }
        assertEquals(t1720, vm.sheets.onTrip.value)
        assertNull(vm.trips.memory.value.pick)

        stop()
        vm.sheets.startAnswerTrip(vm.main.value, assertNotNull(vm.sheets.answerStart(vm.main.value))) { error("refused") }
        runMainUntil { remembered() != null }
    }

    @Test
    fun blockingTheTripChannelAloneKeepsTheCountdownAndPreventsAStart() {
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        val (vm, st) = sheet()
        runMainUntil {
            vm.main.value
                ?.answer
                ?.primary
                ?.sailingId == t1720
        }
        val start = assertNotNull(vm.sheets.answerStart(vm.main.value))
        val graph = app.graph
        runBlocking { assertTrue(graph.showOnLockScreen(start)) }
        val nm = app.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(Channels.ON_MY_WAY, "On my way", NotificationManager.IMPORTANCE_NONE))
        assertFalse(assertNotNull(vm.sheets.liveOffer(st)).onMyWay)
        assertNull(vm.sheets.answerStart(vm.main.value))
        runBlocking {
            assertFalse(graph.onTheWay.start(graph.current, start, fromAnswer = true))
            assertFalse(assertNotNull(graph.current.live.current()).onTrip)
        }
    }

    @Test
    fun aPickedFerryOwnsTheButtonUntilTheRiderGoesBack() {
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        val (vm, _) = sheet()
        vm.sheets.close()
        runMainUntil {
            vm.main.value
                ?.answer
                ?.primary
                ?.sailingId == t1720
        }
        val later = assertNotNull(vm.main.value).rows.first { it.shows && it.sailingId != t1720 }.sailingId
        vm.showBoat(later)
        runMainUntil {
            vm.main.value
                ?.answer
                ?.picked == true
        }
        val tapped = assertNotNull(vm.sheets.answerStart(vm.main.value))
        assertEquals(later, tapped.sailingId)
        vm.showBoat(null)
        runMainUntil {
            vm.main.value
                ?.answer
                ?.primary
                ?.sailingId == t1720
        }
        var refused = false
        vm.sheets.startAnswerTrip(vm.main.value, tapped) { refused = true }
        assertTrue(refused)
        assertFalse(app.graph.onTheWay.active)
    }

    @Test
    fun allowedNotificationsOfferBoth() {
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        val (vm, st) = sheet()
        assertEquals(true, vm.sheets.liveOffer(st)?.onMyWay)
    }

    @Test
    @Config(sdk = [30])
    fun belowApi33BlockedNotificationsOfferNeither() {
        val nm = app.getSystemService(NotificationManager::class.java)
        shadowOf(nm).setNotificationsEnabled(false)
        val (vm, st) = sheet()
        assertNull(vm.sheets.liveOffer(st), "no ask to make: nothing a tap could show")
        shadowOf(nm).setNotificationsEnabled(true)
        assertEquals(true, vm.sheets.liveOffer(st)?.onMyWay)
    }
}
