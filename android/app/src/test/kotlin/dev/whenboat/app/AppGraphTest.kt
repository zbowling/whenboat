package dev.whenboat.app

import android.app.AlarmManager
import android.app.Application
import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.SyncOutcome
import dev.whenboat.app.reminders.AndroidAlarmScheduler
import dev.whenboat.app.reminders.INEXACT_WINDOW
import dev.whenboat.app.reminders.ScheduleResult
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.ClockPreference
import dev.whenboat.app.widget.WidgetUpdater
import dev.whenboat.core.engine.AgeAnswer
import dev.whenboat.core.engine.addDays
import dev.whenboat.core.engine.localDate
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
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The composition root end to end (Robolectric): reset, process start, and how alarms are handed to Android. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class AppGraphTest {
    @get:Rule val tmp = TemporaryFolder()

    private val app: Application = ApplicationProvider.getApplicationContext()
    private val am = app.getSystemService(AlarmManager::class.java)
    private val graphs = mutableListOf<AppGraph>()

    /** A graph as this build makes it ([telemetryAvailable] off in v1), or one with the opt-in route counter. */
    private fun open(
        root: File,
        api: FakeService,
        telemetryAvailable: Boolean = BuildConfig.TELEMETRY_AVAILABLE,
    ) = AppGraph(app, root, api, telemetryAvailable).also { graphs += it }

    /** A build with the route counter (opt-in). */
    private fun openWithRouteCounts(
        root: File,
        api: FakeService,
    ) = open(root, api, telemetryAvailable = true)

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
    private suspend fun viewARoute(
        g: AppGraph,
        age: AgeAnswer = AgeAnswer.Range(18, null),
    ): Boolean {
        g.ready()
        g.age.ask { age }
        check(g.live.timetable.snapshot.value.hasData) { "the bundled timetable is in place" }
        return g.recordRoute(g.live, "sf-ferry-building", "alameda-seaplane", TelemetrySource.Browse)
    }

    private fun writeStore(
        root: File,
        name: String,
        text: String,
    ) = File(root, "datastore/$name").apply {
        parentFile!!.mkdirs()
        writeText(text)
    }

    /** What an earlier build (settings v3, route counts on by default) left on the device after counting a route. */
    private fun anEarlierBuildCountedARoute(root: File) {
        writeStore(root, "settings.json", """{"schemaVersion":3,"telemetryEnabled":true,"clock":"h24"}""")
        writeStore(root, "telemetry.json", """{"sent":["2026-12-05|sfbay|sf-ferry-building|alameda-seaplane"]}""")
    }

    /** The main screen can ask before the saved timetable is read, when a notice would seem to offer no boat. */
    @Test
    fun aNoticeIsJudgedOnlyOnceTheTimetableIsRead() =
        runBlocking {
            val root = tmp.newFolder()
            close(open(root, FakeService()).also { it.start() })
            val g = open(root, FakeService())
            assertFalse(
                g.live.timetable.snapshot.value.hasData,
            )
            g.endNotices(g.live)
            assertTrue(
                g.live.timetable.snapshot.value.hasData,
            )
        }

    /** No telemetry in v1. */
    @Test
    fun v1HasNoRouteCounter() =
        runBlocking {
            assertFalse(BuildConfig.TELEMETRY_AVAILABLE, "v1 ships without the route counter")
            val g = open(tmp.newFolder(), FakeService())
            assertFalse(g.telemetryAvailable)
            assertNull(g.telemetry)
        }

    /**
     * An upgrade from a build that counted routes: its stored "on" sends
     * nothing (the setting is turned off by the v4 migration, and v1 never
     * reads it anyway) and its record of reported pairs is deleted at start.
     */
    @Test
    fun v1SendsNoRouteCountAfterAnUpgradeFromABuildThatSentThem() =
        runBlocking {
            val root = tmp.newFolder()
            anEarlierBuildCountedARoute(root)
            val api = FakeService()
            val g = open(root, api)
            g.start()
            assertFalse(File(root, "datastore/telemetry.json").exists(), "an earlier build's route-count state is gone")
            assertFalse(
                g.live.settings
                    .current()
                    .telemetryEnabled,
            )
            assertEquals(
                ClockPreference.H24,
                g.live.settings
                    .current()
                    .clock,
                "the rest of the settings came through",
            )
            assertFalse(viewARoute(g))
            assertTrue(api.telemetry.isEmpty(), "sent ${api.telemetry}")
            assertTrue(api.requests.none { "telemetry" in it }, "requests ${api.requests}")
        }

    /** Even a stored opt-in in the current schema (a later build's, after a downgrade or a restore) sends nothing in v1. */
    @Test
    fun v1IgnoresAStoredOptIn() =
        runBlocking {
            val root = tmp.newFolder()
            val api = FakeService()
            val g = open(root, api)
            g.start()
            g.live.settings.update { it.copy(telemetryEnabled = true) }
            assertFalse(viewARoute(g))
            assertTrue(api.telemetry.isEmpty(), "sent ${api.telemetry}")
            assertFalse(File(root, "datastore/telemetry.json").exists(), "nothing recorded")
        }

    /** Reset still clears everything (and writes no route-count state) in a build without the counter. */
    @Test
    fun v1ResetStillWorks() =
        runBlocking {
            val root = tmp.newFolder()
            anEarlierBuildCountedARoute(root)
            val api = FakeService(offline = true)
            val g = open(root, api)
            g.installBundledTimetable()
            g.resetAll()
            assertEquals(AppSettings.fresh(), g.live.settings.current())
            assertTrue(g.liveTimetable.snapshot.value.hasData, "the bundled timetable is back")
            assertFalse(File(root, "datastore/telemetry.json").exists())
            api.offline = false
            assertFalse(viewARoute(g))
            assertTrue(api.telemetry.isEmpty(), "sent ${api.telemetry}")
        }

    @Test
    fun nothingIsCountedAfterResetAndAReopen() =
        runBlocking {
            val root = tmp.newFolder()
            val api = FakeService(offline = true)
            val g = openWithRouteCounts(root, api)
            g.installBundledTimetable()
            g.live.settings.update { it.copy(telemetryEnabled = false, waveMotion = false) }
            g.resetAll()
            assertTrue(
                g.live.settings
                    .current()
                    .waveMotion,
            )
            close(g)
            val reopened = openWithRouteCounts(root, api)
            assertFalse(
                reopened.live.settings
                    .current()
                    .telemetryEnabled,
            )
            api.offline = false
            viewARoute(reopened)
            assertTrue(api.telemetry.isEmpty(), "sent ${api.telemetry}")
        }

    /** With nothing changed, DataStore skips the write, and the file it left already says off. */
    @Test
    fun aResetThatChangesNothingCountsNothingAfterAReopen() =
        runBlocking {
            val root = tmp.newFolder()
            val api = FakeService(offline = true)
            val g = openWithRouteCounts(root, api)
            g.installBundledTimetable()
            assertEquals(AppSettings.fresh(), g.live.settings.current(), "Reset will change nothing")
            g.resetAll()
            g.resetAll()
            close(g)
            val reopened = openWithRouteCounts(root, api)
            assertFalse(
                reopened.live.settings
                    .current()
                    .telemetryEnabled,
            )
            api.offline = false
            viewARoute(reopened)
            assertTrue(api.telemetry.isEmpty(), "sent ${api.telemetry}")
        }

    /** In a build with the counter: off until the rider opts in, and off again after Reset. */
    @Test
    fun anOptInSendsTheRouteCountUntilReset() =
        runBlocking {
            val root = tmp.newFolder()
            val api = FakeService()
            val g = openWithRouteCounts(root, api)
            g.installBundledTimetable()
            assertFalse(viewARoute(g), "opt-in: nothing before the rider turns it on")
            assertTrue(api.telemetry.isEmpty(), "sent ${api.telemetry}")
            g.live.settings.update { it.copy(telemetryEnabled = true) }
            assertTrue(viewARoute(g))
            assertEquals(1, api.telemetry.size)
            g.resetAll()
            close(g)
            val reopened = openWithRouteCounts(root, api)
            assertFalse(
                reopened.live.settings
                    .current()
                    .telemetryEnabled,
            )
            assertFalse(viewARoute(reopened), "the choice went with the rest")
            assertEquals(1, api.telemetry.size)
        }

    /** A teen's phone sends no route count, even with the switch on. */
    @Test
    fun aTeensOptInSendsNothing() =
        runBlocking {
            val api = FakeService()
            val g = openWithRouteCounts(tmp.newFolder(), api)
            g.installBundledTimetable()
            g.live.settings.update { it.copy(telemetryEnabled = true) }
            assertFalse(viewARoute(g, AgeAnswer.Range(16, 17)))
            assertTrue(api.telemetry.isEmpty(), "sent ${api.telemetry}")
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

    /** A service whose timetable has today's boats but no file for the day after tomorrow, and a reminder for a boat it hasn't got. */
    private suspend fun withADayMissing(test: suspend (g: AppGraph, sync: suspend () -> Unit) -> Unit) {
        val api = FakeService()
        val g = open(tmp.newFolder(), api)
        val now = g.systemClock.instant()
        val today = localDate(now, "America/Los_Angeles")
        val tomorrow = addDays(today, 1)
        api.coverageEnd = addDays(today, 30)
        api.missingDays = setOf(addDays(today, 2))
        val gone =
            Demo.reminder.copy(
                key = "sfbay|$tomorrow|GONE|sf-ferry-building",
                serviceDate = tomorrow,
                tripId = "GONE",
                sailingId = "sfbay:$tomorrow:GONE:sf-ferry-building:alameda-seaplane",
                fireAt = now.plus(Duration.ofHours(12)).toEpochMilli(),
                scheduledDeparture = now.plus(Duration.ofHours(13)).toString(),
            )
        test(g) {
            g.live.reminderStore.update { it.copy(reminders = listOf(gone)) }
            assertIs<SyncOutcome.Failed>(g.liveSync())
        }
    }

    private suspend fun AppGraph.armed() =
        live.reminderStore
            .current()
            .armed.size

    /** A sync can fail on a later day once a new timetable is in use: the reminders and widgets follow it all the same. */
    @Test
    fun aFailedSyncThatBroughtANewTimetableReconcilesTheReminders() =
        runBlocking {
            withADayMissing { g, sync ->
                sync()
                assertEquals(
                    "svc-1",
                    g.liveTimetable.snapshot.value.manifest
                        ?.schedule
                        ?.version,
                )
                assertEquals(0, g.armed())
            }
        }

    /** It is tried again and again while the app is open: with nothing new, nothing is reconciled or redrawn. */
    @Test
    fun aFailedSyncThatBroughtNothingChangesNothing() =
        runBlocking {
            withADayMissing { g, sync ->
                sync()
                sync()
                assertEquals(1, g.armed())
            }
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

    /**
     * The retired commute heads-up's alarm, exactly as builds with the switch
     * set it, for either profile: gone at the first start after the update.
     */
    @Test
    fun theFirstStartCancelsAnOldHeadsUp() =
        runBlocking {
            for (profile in listOf("live", "demo")) {
                val old =
                    Intent()
                        .setClassName(app, "dev.whenboat.app.reminders.ReminderReceiver")
                        .setAction("dev.whenboat.app.action.HEADS_UP")
                        .setData(Uri.parse("whenboat-headsup://$profile"))
                        .putExtra("profile", profile)
                am.setAndAllowWhileIdle(
                    AlarmManager.RTC_WAKEUP,
                    Long.MAX_VALUE / 2,
                    PendingIntent.getBroadcast(app, 1, old, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT),
                )
            }
            assertEquals(2, headsUps().size)
            open(tmp.newFolder("heads-up"), FakeService()).start()
            assertEquals(emptyList(), headsUps())
        }

    private fun headsUps() =
        shadowOf(am).scheduledAlarms.filter { a ->
            a.operation?.let { shadowOf(it).savedIntent.action } == "dev.whenboat.app.action.HEADS_UP"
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

    /**
     * Debug only, `whenboat.startNow`: the demo's clock starts at the instant and runs, so the open app waits
     * for the next change (a departure can be watched), while alarms, widgets and background work still treat
     * it as the demo's clock. `whenboat.fixedNow` stays pinned and waits for nothing.
     */
    @Test
    fun theDemoClockCanBeStartedAndLeftRunning() {
        val g = open(tmp.newFolder(), FakeService())
        val start =
            dev.whenboat.core.engine
                .parseInstant("2026-12-07T17:19:50-08:00")
        runBlocking {
            g.setDemo(
                dev.whenboat.app.data
                    .DemoConfig(fixedNow = start, running = true),
            )
        }
        val running = g.current
        assertEquals(ProfileKind.Demo, running.kind)
        assertTrue(running.clockFrozen && running.clockRunning && running.appWaits)
        val first = running.now()
        assertTrue(!first.isBefore(start) && Duration.between(start, first) < Duration.ofSeconds(30))
        Thread.sleep(20)
        assertTrue(running.now().isAfter(first), "time passes")
        runBlocking {
            g.setDemo(
                dev.whenboat.app.data
                    .DemoConfig(fixedNow = start),
            )
        }
        val pinned = g.current
        assertTrue(pinned.clockFrozen && !pinned.clockRunning && !pinned.appWaits)
        assertEquals(start, pinned.now())
        assertEquals(start, pinned.now())
    }
}
