package dev.whenboat.app

import android.app.AlarmManager
import android.app.Application
import android.app.PendingIntent
import android.content.Intent
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.reminders.AndroidAlarmScheduler
import dev.whenboat.app.reminders.INEXACT_WINDOW
import dev.whenboat.app.reminders.ScheduleResult
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.widget.WidgetUpdater
import dev.whenboat.core.model.TelemetrySource
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowAlarmManager
import java.io.File
import java.time.Duration
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** The composition root end to end (Robolectric): reset, process start, and how alarms are handed to Android. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class AppGraphTest {
    @get:Rule val tmp = TemporaryFolder()

    private val app: Application = ApplicationProvider.getApplicationContext()
    private val am = app.getSystemService(AlarmManager::class.java)
    private val graphs = mutableListOf<AppGraph>()

    private fun open(
        root: File,
        api: FakeService,
    ) = AppGraph(app, root, api).also { graphs += it }

    /** The app process ends: its stores let go of their files. */
    private fun close(g: AppGraph) =
        runBlocking {
            val job = g.scope.coroutineContext[Job]!!
            g.scope.cancel()
            job.join()
        }

    @After
    fun tearDown() = graphs.forEach { close(it) }

    /** What the main screen does when a live route is on screen (AppViewModel.recordRoute). */
    private suspend fun viewARoute(g: AppGraph) {
        g.ready()
        val p = g.live
        val snap = p.timetable.snapshot.value
        check(snap.hasData) { "the bundled timetable is in place" }
        g.telemetry.record(snap.region, "sf-ferry-building", "alameda-seaplane", TelemetrySource.Browse, snap.today(p.now()))
    }

    @Test
    fun resetKeepsTheTelemetryOptOutThroughAReopen() =
        runBlocking {
            val root = tmp.newFolder()
            val api = FakeService(offline = true)
            val g = open(root, api)
            g.installBundledTimetable()
            g.live.settings.update { it.copy(telemetryEnabled = false, headsUp = true) }
            g.resetAll()
            // Reset still resets everything else…
            assertFalse(
                g.live.settings
                    .current()
                    .headsUp,
            )
            close(g)
            // …reopen, view a route: no telemetry request.
            val reopened = open(root, api)
            assertFalse(
                reopened.live.settings
                    .current()
                    .telemetryEnabled,
            )
            api.offline = false
            viewARoute(reopened)
            assertTrue(api.telemetry.isEmpty(), "sent ${api.telemetry}")
        }

    /**
     * Apple's Reset once dropped an opt-out because the kept choice matched the
     * value it already held, so it was never written back after the clear.
     * Here Reset is one DataStore update that writes the kept choice together
     * with the defaults, and never deletes the file first. With the opt-out as
     * the only change the new settings equal the stored ones, DataStore skips
     * the write, and the file it left already says off.
     */
    @Test
    fun resetKeepsAnOptOutThatWasTheOnlyChangeThroughAReopen() =
        runBlocking {
            val root = tmp.newFolder()
            val api = FakeService(offline = true)
            val g = open(root, api)
            g.installBundledTimetable()
            g.live.settings.update { it.copy(telemetryEnabled = false) }
            assertEquals(AppSettings(telemetryEnabled = false), g.live.settings.current(), "Reset will change nothing")
            g.resetAll()
            g.resetAll()
            close(g)
            val reopened = open(root, api)
            assertFalse(
                reopened.live.settings
                    .current()
                    .telemetryEnabled,
            )
            api.offline = false
            viewARoute(reopened)
            assertTrue(api.telemetry.isEmpty(), "sent ${api.telemetry}")
        }

    @Test
    fun withoutAnOptOutTheSameStepsDoSendTheRouteCount() =
        runBlocking {
            val root = tmp.newFolder()
            val api = FakeService()
            val g = open(root, api)
            g.installBundledTimetable()
            g.resetAll()
            close(g)
            viewARoute(open(root, api))
            assertEquals(1, api.telemetry.size)
        }

    @Test
    fun resetPutsTheBundledTimetableBackWithoutANetwork() =
        runBlocking {
            val g = open(tmp.newFolder(), FakeService(offline = true))
            g.installBundledTimetable()
            assertTrue(g.liveTimetable.snapshot.value.hasData)
            g.resetAll()
            assertTrue(g.liveTimetable.snapshot.value.hasData, "no 'No timetable yet' after Reset")
            assertFalse(g.preparing.value)
        }

    @Test
    fun aColdStartReadsTheSavedTimetableOffTheThreadThatBuildsTheGraph() =
        runBlocking {
            val root = tmp.newFolder()
            open(root, FakeService(offline = true)).also { it.installBundledTimetable() }.let(::close)
            // A new process: what the activity and receivers touch on the main thread reads nothing from disk…
            val g = open(root, FakeService(offline = true))
            val p = g.profile.value
            assertFalse(p.timetable.snapshot.value.hasData)
            assertTrue(g.preparing.value, "the screen shows the masthead meanwhile")
            // …WhenBoatApplication's start() reads it on a background thread.
            g.start()
            assertTrue(g.current.timetable.snapshot.value.hasData)
            assertFalse(g.preparing.value)
        }

    @Test
    fun aDiskWorkManagerCantOpenNeverCrashesTheApp() {
        // WhenBoatApplication configures WorkManager itself; the startup initializer would ignore that configuration.
        val provider =
            app.packageManager.getProviderInfo(
                android.content.ComponentName(app, "androidx.startup.InitializationProvider"),
                android.content.pm.PackageManager.GET_META_DATA,
            )
        assertFalse(provider.metaData?.containsKey("androidx.work.WorkManagerInitializer") == true)
        val config = (app as androidx.work.Configuration.Provider).workManagerConfiguration
        // WorkManager starts on demand with that configuration.
        assertTrue(
            androidx.work.WorkManager
                .getInstance(app)
                .configuration.initializationExceptionHandler != null,
        )
        // What WorkManager's ForceStopRunnable hands over when it can't open its database (a full disk), instead of throwing.
        val fullDisk =
            IllegalStateException(
                "The file system on the device is in a bad state. WorkManager cannot access the app's internal data store.",
                android.database.sqlite.SQLiteFullException("database or disk is full"),
            )
        config.initializationExceptionHandler!!.accept(fullDisk)
        config.schedulingExceptionHandler!!.accept(fullDisk)
        // And the app still schedules (or skips) its background refresh without throwing.
        dev.whenboat.app.data.SyncWorker
            .schedulePeriodic(app)
    }

    @Test
    fun processStartReArmsStoredAlertsAndroidDropped() =
        runBlocking {
            val g = open(tmp.newFolder(), FakeService(offline = true))
            val fireAt = g.systemClock.instant().plus(Duration.ofHours(1))
            g.live.reminderStore.update {
                it.copy(
                    reminders =
                        listOf(
                            // A date the cache doesn't cover, so reconciling leaves it alone.
                            Demo.reminder.copy(
                                serviceDate = "2031-01-06",
                                sailingId = "sfbay:2031-01-06:T1720:sf-ferry-building:alameda-seaplane",
                                fireAt = fireAt.toEpochMilli(),
                                scheduledDeparture = fireAt.plus(Duration.ofMinutes(20)).toString(),
                            ),
                        ),
                )
            }
            // Revoking "Alarms & reminders" cancels the app's exact alarms without telling it.
            shadowOf(am).scheduledAlarms.toList().forEach { a -> a.operation?.let(am::cancel) }
            g.start()
            val leave = shadowOf(am).scheduledAlarms.filter { it.operation?.let(::isLeaveAlert) == true }
            assertTrue(leave.isNotEmpty(), "the stored alert is scheduled again")
            assertTrue(leave.all { it.triggerAtMs <= fireAt.toEpochMilli() })
        }

    private fun isLeaveAlert(pi: PendingIntent): Boolean =
        shadowOf(pi).savedIntent.action == dev.whenboat.app.reminders.ReminderReceiver.ACTION_LEAVE

    @Test
    fun anInexactAlertComesUpToTenMinutesEarlyNeverLate() {
        ShadowAlarmManager.setCanScheduleExactAlarms(false)
        val scheduler = AndroidAlarmScheduler(app, "live")
        val fireAt = java.time.Instant.parse("2027-01-04T17:00:00Z")
        assertEquals(ScheduleResult.Inexact, scheduler.schedule("k", fireAt))
        val alarms = shadowOf(am).scheduledAlarms
        // A window that ends at leave-by…
        val window = alarms.single { !it.isAllowWhileIdle }
        assertEquals(fireAt.minus(INEXACT_WINDOW).toEpochMilli(), window.triggerAtMs)
        assertEquals(INEXACT_WINDOW.toMillis(), window.windowLengthMs)
        // …and a Doze-proof backup at leave-by (the receiver drops it once the boat has left).
        assertEquals(fireAt.toEpochMilli(), alarms.single { it.isAllowWhileIdle }.triggerAtMs)
        scheduler.cancel("k")
        assertTrue(shadowOf(am).scheduledAlarms.isEmpty())
        ShadowAlarmManager.setCanScheduleExactAlarms(true)
        assertEquals(ScheduleResult.Exact, scheduler.schedule("k", fireAt))
        // Exact at leave-by, plus an inexact backup that never comes before it.
        val exact = shadowOf(am).scheduledAlarms
        assertEquals(listOf(fireAt.toEpochMilli(), fireAt.toEpochMilli()), exact.map { it.triggerAtMs })
        assertEquals(1, exact.count { it.windowLengthMs == 0L })
        scheduler.cancel("k")
        assertTrue(shadowOf(am).scheduledAlarms.isEmpty())
    }

    /** What Android does when the rider turns "Alarms & reminders" off: exact alarms go, with no broadcast. */
    private fun revokeExactAlarms() {
        ShadowAlarmManager.setCanScheduleExactAlarms(false)
        shadowOf(am).scheduledAlarms.filter { it.windowLengthMs == 0L }.forEach { a -> a.operation?.let(am::cancel) }
    }

    @Test
    fun revokingExactAlarmsLeavesTheLeaveAlertsBackupAtLeaveBy() {
        ShadowAlarmManager.setCanScheduleExactAlarms(true)
        val fireAt = java.time.Instant.parse("2027-01-04T17:00:00Z")
        assertEquals(ScheduleResult.Exact, AndroidAlarmScheduler(app, "live").schedule("k", fireAt))
        revokeExactAlarms()
        val left = shadowOf(am).scheduledAlarms.single()
        assertTrue(left.operation?.let(::isLeaveAlert) == true)
        assertEquals(fireAt.toEpochMilli(), left.triggerAtMs)
        assertTrue(left.isAllowWhileIdle)
    }

    @Test
    fun theWidgetRefreshIsExactOrAShortWindowNeverTheHourLongDefault() {
        val pi = PendingIntent.getBroadcast(app, 0, Intent("test.refresh"), PendingIntent.FLAG_IMMUTABLE)
        val backup = PendingIntent.getBroadcast(app, 1, Intent("test.refresh"), PendingIntent.FLAG_IMMUTABLE)
        val at = 1_800_000_000_000L
        ShadowAlarmManager.setCanScheduleExactAlarms(false)
        WidgetUpdater.scheduleRefresh(am, at, pi, backup)
        val windowed = shadowOf(am).scheduledAlarms.single()
        assertEquals(AlarmManager.RTC, windowed.type)
        assertEquals(at, windowed.triggerAtMs)
        assertTrue(windowed.windowLengthMs in 1..Duration.ofMinutes(10).toMillis())
        ShadowAlarmManager.setCanScheduleExactAlarms(true)
        WidgetUpdater.scheduleRefresh(am, at, pi, backup)
        val exact = shadowOf(am).scheduledAlarms.single { it.windowLengthMs == 0L }
        assertEquals(AlarmManager.RTC, exact.type)
        assertEquals(at, exact.triggerAtMs)
        assertTrue(shadowOf(am).scheduledAlarms.all { it.type == AlarmManager.RTC }, "never wakes the phone")
    }

    @Test
    fun revokingExactAlarmsLeavesTheWidgetRefresh() {
        val pi = PendingIntent.getBroadcast(app, 0, Intent("test.refresh"), PendingIntent.FLAG_IMMUTABLE)
        val backup = PendingIntent.getBroadcast(app, 1, Intent("test.refresh"), PendingIntent.FLAG_IMMUTABLE)
        val at = 1_800_000_000_000L
        ShadowAlarmManager.setCanScheduleExactAlarms(true)
        WidgetUpdater.scheduleRefresh(am, at, pi, backup)
        revokeExactAlarms()
        // Nothing reschedules until the app runs again, so the window must already be there.
        val left = shadowOf(am).scheduledAlarms.single()
        assertEquals(at, left.triggerAtMs)
        assertTrue(left.windowLengthMs in 1..Duration.ofMinutes(10).toMillis())
    }
}
