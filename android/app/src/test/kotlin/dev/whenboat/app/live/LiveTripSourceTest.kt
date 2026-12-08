package dev.whenboat.app.live

import org.junit.Test
import java.io.File
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Where a trip and its location can start (docs/domain/live-activity.md,
 * "Starting a trip", "Consequences"), as source checks: only a rider's tap in
 * the visible app (the reminder sheet, or a notification action through the
 * non-exported OnMyWay alias), never a link, a receiver, a worker, the tile,
 * a widget or a shortcut; the location service only from the trip controller,
 * and it never asks to be restarted.
 */
class LiveTripSourceTest {
    private val src = File(System.getProperty("user.dir"), "src")

    private fun kotlin(dir: String) = File(src, dir).walk().filter { it.extension == "kt" }.toList()

    private val all by lazy { kotlin("main/kotlin") + kotlin("debug/kotlin") + kotlin("whenboat/kotlin") + kotlin("woodstock/kotlin") }

    @Test
    fun onlyTheSheetAndTheAliasStartATrip() {
        val callers = all.filter { "onTheWay.start(" in it.readText() }.map { it.name }.sorted()
        assertEquals(listOf("AppViewModel.kt", "ReminderSheetController.kt"), callers)
        // The view model's caller is the alias's handler; MainActivity reaches it only for that component.
        val activity = File(src, "main/kotlin/dev/whenboat/app/MainActivity.kt").readText()
        val guard = activity.indexOf("intent.component?.className == LiveUpdate.ON_MY_WAY")
        val call = activity.indexOf("vm.onMyWay(")
        assertTrue(guard in 0 until call, "vm.onMyWay only behind the alias check")
        assertEquals(1, Regex("""vm\.onMyWay\(""").findAll(activity).count())
        // Links only ever navigate.
        listOf("main/kotlin/dev/whenboat/app/ui/Navigation.kt", "main/kotlin/dev/whenboat/app/shortcuts").forEach { path ->
            val f = File(src, path)
            (if (f.isDirectory) f.walk().filter { it.extension == "kt" }.toList() else listOf(f)).forEach {
                assertTrue("onMyWay" !in it.readText() && "onTheWay" !in it.readText(), it.name)
            }
        }
    }

    @Test
    fun noBackgroundEntryPointStartsATripOrLocation() {
        val background =
            kotlin("main/kotlin/dev/whenboat/app/reminders") +
                kotlin("main/kotlin/dev/whenboat/app/widget") +
                kotlin("main/kotlin/dev/whenboat/app/tile") +
                kotlin("main/kotlin/dev/whenboat/app/shortcuts") +
                listOf(
                    File(src, "main/kotlin/dev/whenboat/app/data/SyncWorker.kt"),
                    File(src, "main/kotlin/dev/whenboat/app/live/TripReceiver.kt"),
                )
        background.forEach { f ->
            val text = f.readText()
            listOf("onTheWay.start(", "TripService::class", "startForegroundService", "LocationUpdates").forEach { word ->
                assertTrue(word !in text, "${f.name} mentions $word")
            }
        }
        val starters = all.filter { "startForegroundService" in it.readText() }.map { it.name }
        assertEquals(listOf("LiveTrips.kt"), starters)
    }

    @Test
    fun theServiceIsNeverRestartedAndOnlyItStartsUpdates() {
        val service = File(src, "main/kotlin/dev/whenboat/app/live/TripService.kt").readText()
        assertTrue("START_STICKY" !in service.replace("START_NOT_STICKY", ""), "START_NOT_STICKY only")
        assertTrue("FOREGROUND_SERVICE_TYPE_LOCATION" in service)
        // Updates start once the service is in the foreground (foregroundStarted), from the controller only.
        val users = all.filter { "updates.start(" in it.readText() }.map { it.name }
        assertEquals(listOf("LiveTrips.kt"), users)
    }

    /**
     * A drive trip plans with the table's parking, as the main screen does
     * (parity review 2026-12-07): a migrated rider's stored browse-era
     * `parkingMinutes` (3 at a terminal whose table says 10) would make the
     * trip's band 7 min shorter than the main screen's, a rosier claim.
     */
    @Test
    fun aTripNeverReadsTheStoredLegacyParking() {
        val trips = File(src, "main/kotlin/dev/whenboat/app/live/LiveTrips.kt").readText()
        assertTrue("parkingMinutes" !in trips, "LiveTrips never reads the rider's stored parking")
        assertTrue("travelBand(table, terminal, mode, fix, now, null, previous)" in trips, "the table's parking for the band")
        assertTrue("paceBand(table, terminal, mode, fix, null, previous, b)" in trips, "and for its pace outputs")
        val main = File(src, "main/kotlin/dev/whenboat/app/ui/HereModel.kt").readText()
        assertTrue("parking = null," in main, "the main screen's trip route plans the same way")
    }
}
