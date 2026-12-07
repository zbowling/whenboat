package dev.whenboat.app

import android.app.Application
import android.net.Uri
import android.os.Looper
import androidx.lifecycle.SavedStateHandle
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.SettingsSerializer
import dev.whenboat.app.settings.TripSeed
import dev.whenboat.app.ui.AppViewModel
import dev.whenboat.app.ui.DeepLink
import dev.whenboat.app.ui.PickReason
import dev.whenboat.app.ui.SetupUi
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

    private fun stored(text: String) {
        File(app.filesDir, "datastore").mkdirs()
        File(app.filesDir, "datastore/settings.json").writeText(text)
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

        vm.trips.pickTerminal("alameda-seaplane")
        runMainUntil {
            vm.trips.setup.value == SetupUi.None && vm.main.value
                ?.route
                ?.tripChoice != null
        }
        val main = assertNotNull(vm.main.value)
        assertEquals("alameda-seaplane", main.route?.from?.id)
        assertEquals("YOUR CHOICE", main.caption)
        // Remembered at once (an action), on this device, and the widget's decision follows it.
        val device = vm.trips.memory.value
        assertEquals(listOf("alameda-seaplane"), device.memory.map { it.from })
        assertTrue(device.memory.single().picked)
        assertNotNull(device.askedAt)
        runMainUntil {
            app.graph.live.trips.decision.value
                ?.timeline
                ?.isNotEmpty() == true
        }
        assertTrue(File(app.noBackupFilesDir, "trips.json").exists(), "the device file lives outside backups")
        assertFalse(File(app.filesDir, "datastore/trips.json").exists())

        // Forget my trips: the memory, the pick and the decision go; the terminal list is back, and setup isn't asked again.
        vm.trips.forget()
        runMainUntil {
            vm.trips.memory.value.memory
                .isEmpty() && vm.trips.setup.value == SetupUi.Pick(PickReason.Chosen)
        }
        assertNull(vm.trips.memory.value.pick)
        assertNull(app.graph.live.trips.decision.value)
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
        assertEquals(DeepLink.Board("sf-ferry-building", "alameda-seaplane", null, auto = true), DeepLink.parse(Uri.parse(widget)))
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
