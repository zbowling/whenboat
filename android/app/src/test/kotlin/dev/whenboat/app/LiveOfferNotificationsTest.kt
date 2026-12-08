package dev.whenboat.app

import android.Manifest
import android.app.Application
import android.app.NotificationManager
import android.os.Looper
import androidx.lifecycle.SavedStateHandle
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.ui.AppViewModel
import dev.whenboat.app.ui.SheetState
import dev.whenboat.app.ui.liveCanPost
import dev.whenboat.core.engine.parseInstant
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
        vm.sheets.liveAskAnswered(granted = false)
        assertNull(vm.sheets.liveOffer(st), "Don't allow: neither Show on Lock Screen nor On my way")
        // Allowed later (in the system's settings): both come back.
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        assertEquals(true, vm.sheets.liveOffer(st)?.onMyWay)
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
