package dev.whenboat.app

import android.Manifest
import android.app.Application
import android.os.Looper
import androidx.lifecycle.SavedStateHandle
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.reminders.ArmOutcome
import dev.whenboat.app.settings.AccessMode
import dev.whenboat.app.settings.WindowSettings
import dev.whenboat.app.ui.AppViewModel
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.widgetUiState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.parseInstant
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertTrue

/**
 * Driver defaults through the real graph (docs/domain/travel-time.md, "Driver
 * defaults"), over the debug demo with `Estimate from my location` OFF: the
 * app reads the terminal's line windows from its table whatever the switch
 * says (the footnote's note), so the main screen, the widget's inputs and the reminder sheet agree,
 * and an alert set from the sheet fires at the main screen's leave-by.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class DriverDefaultsAppTest {
    private val app: Application = ApplicationProvider.getApplicationContext()
    private val seaplane = "alameda-seaplane"
    private val sf = "sf-ferry-building"

    private fun runMainUntil(done: () -> Boolean) {
        val until = System.currentTimeMillis() + 10_000
        while (!done() && System.currentTimeMillis() < until) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        assertTrue(done(), "timed out")
    }

    /** The demo at Mon 6:25 AM, its morning a 4 min drive with 12 min parking apart; the location switch stays off. */
    private fun driving(): AppViewModel {
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        val g = app.graph
        val morning =
            WindowSettings(
                start = "06:30",
                end = "10:00",
                mode = AccessMode.Drive,
                minutes = 4,
                includesParkingAndWalk = false,
                parkingAndWalkMinutes = 12,
            )
        runBlocking {
            g.start()
            g.setDemo(DemoConfig(fixedNow = parseInstant("2026-12-07T06:25:00-08:00")))
            // The commute-era plan (kept beside the commute model).
            g.current.settings.update { s -> s.copy(tripModel = false, commutes = s.commutes.map { it.copy(morning = morning) }) }
        }
        val vm = AppViewModel(app, SavedStateHandle())
        runMainUntil {
            vm.main.value
                ?.footnote
                ?.contains("boarding line") == true
        }
        return vm
    }

    @Test
    fun theMainScreenTheWidgetAndTheSheetAgreeWithTheSwitchOff() {
        val vm = driving()
        val g = app.graph
        val main = vm.main.value!!
        assertEquals(false, vm.settings.value.estimateFromLocation)
        assertEquals("Leave here in 14 min", main.answer!!.text.headline)
        assertEquals("Leave home by 6:39 · 7:00 ferry", main.answer!!.text.detail)
        assertEquals(
            "Drive 4 min + 12 min parking + 5 min margin · boarding line may be long at this time · Demo timetable",
            main.footnote,
        )

        // The widget's inputs, as WidgetUpdater builds them.
        val p = g.current
        val driver = runBlocking { g.loadDriverDefaults(p) }
        val s = runBlocking { p.settingsNow() }
        val w =
            widgetUiState(
                UiInputs(
                    p.timetable.snapshot.value,
                    s,
                    emptyList(),
                    p.now().minusSeconds(300),
                    "America/Los_Angeles",
                    ClockFormat.H12,
                    driver = driver,
                ),
            )
        assertEquals("Leave 6:39", w.headline)

        // The sheet's travel stepper starts at the plan (4 + 12; the line adds nothing), no caption: an alert 5 minutes before 6:39.
        val sailing = main.answer!!.primary!!
        vm.sheets.open(seaplane, sf, sailing.sailing.serviceDate, sailing.sailingId)
        val sheet = vm.sheets.state.value!!
        assertEquals(16, sheet.accessMinutes)
        assertEquals(16, sheet.typedAccessMinutes)
        assertEquals(5, sheet.marginMinutes)
        assertTrue(sheet.caption.isEmpty())
        vm.sheets.arm()
        runMainUntil {
            vm.sheets.state.value
                ?.outcome != null
        }
        assertIs<ArmOutcome.Armed>(
            vm.sheets.state.value!!
                .outcome,
        )
        val armed =
            vm.reminders.value.armed
                .single()
        assertEquals(parseInstant("2026-12-07T06:34:00-08:00").toEpochMilli(), armed.fireAt)
        assertEquals(16, armed.accessMinutes)

        // Reopened: the armed minutes, and nothing added on top.
        vm.sheets.close()
        vm.sheets.open(seaplane, sf, sailing.sailing.serviceDate, sailing.sailingId)
        assertEquals(
            16,
            vm.sheets.state.value!!
                .accessMinutes,
        )
    }

    /** The evening boat from San Francisco: the sheet's default is the typed 15, as before. */
    @Test
    fun aSheetForABoatWithoutAnAllowanceIsTheTypedMinutes() {
        val vm = driving()
        vm.sheets.open(sf, seaplane, "2026-12-07", "sfbay:2026-12-07:T1720:$sf:$seaplane")
        assertEquals(
            15,
            vm.sheets.state.value!!
                .accessMinutes,
        )
    }

    /** A quiet alert is one alert's sound: the next sheet starts at the default in Settings again. */
    @Test
    fun anAlertsSoundIsNoNewDefault() {
        val vm = driving()
        vm.sheets.open(sf, seaplane, "2026-12-07", "sfbay:2026-12-07:T1720:$sf:$seaplane")
        vm.sheets.edit { it.copy(sound = ReminderSound.Quiet) }
        vm.sheets.arm()
        runMainUntil {
            vm.reminders.value.armed
                .isNotEmpty()
        }
        val armed =
            vm.reminders.value.armed
                .single()
        assertEquals(ReminderSound.Quiet, armed.sound)
        runMainUntil {
            vm.sheets.state.value
                ?.busy == false
        }
        val settings = app.graph.current.settings
        assertEquals(ReminderSound.Horn, runBlocking { settings.current() }.reminderSound)
    }
}
