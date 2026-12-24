package dev.whenboat.app.live

import android.Manifest
import android.app.AlarmManager
import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import android.content.Intent
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.AppGraph
import dev.whenboat.app.Demo
import dev.whenboat.app.FakeService
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.here.LocationAccessCheck
import dev.whenboat.app.reminders.Channels
import dev.whenboat.app.reminders.LiveStart
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.TripCheck
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowAlarmManager
import java.time.Duration
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The notification after an On my way trip (docs/flows/trip-check.md): its alarm, what it shows and its two answers. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], application = Application::class)
class TripChecksTest {
    @get:Rule val tmp = TemporaryFolder()

    private val app: Application = ApplicationProvider.getApplicationContext()
    private val nm = app.getSystemService(NotificationManager::class.java)
    private val alarms = shadowOf(app.getSystemService(AlarmManager::class.java))
    private val checks = TripChecks(app) { ELAPSED }
    private val check =
        TripCheck(
            at = Demo.now + Duration.ofMinutes(37),
            title = "Did you make the 5:20 ferry?",
            body = "Remember to pay for parking",
            made = "Made it",
            missed = "Missed it",
        )
    private val start = LiveStart(Demo.reminder.fromId, Demo.reminder.toId, Demo.reminder.sailingId, 15, 5, TravelMode.Walk)
    private var graph: AppGraph? = null

    @Before
    fun setUp() {
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        ShadowAlarmManager.setCanScheduleExactAlarms(true)
        nm.cancelAll()
    }

    @After
    fun tearDown() {
        val g = graph ?: return
        runBlocking {
            g.onTheWay.clear()
            val job = g.scope.coroutineContext[Job]!!
            g.scope.cancel()
            job.join()
        }
    }

    private fun plan(c: TripCheck?) = checks.plan(c, Demo.now, Demo.reminder.fromId, Demo.reminder.toId)

    private fun pending() = alarms.scheduledAlarms.filter { shadowOf(it.operation).savedIntent.action == TripChecks.ACTION_SHOW }

    private fun Notification.text(key: String) = extras.getCharSequence(key)?.toString()

    @Test
    fun theNewestCheckReplacesThePendingOneAndNoneTakesItBack() {
        plan(check)
        plan(check.copy(at = check.at + Duration.ofMinutes(10)))
        assertEquals(ELAPSED + Duration.ofMinutes(47).toMillis(), pending().single().triggerAtMs)
        plan(null)
        assertTrue(pending().isEmpty())
    }

    @Test
    fun itAsksAndRemindsOnItsOwnChannel() {
        plan(check)
        checks.show(shadowOf(pending().single().operation).savedIntent)
        val n = nm.activeNotifications.single().notification
        assertEquals(Channels.AFTER_TRIP, n.channelId)
        assertEquals("Did you make the 5:20 ferry?", n.text(Notification.EXTRA_TITLE))
        assertEquals("Remember to pay for parking", n.text(Notification.EXTRA_TEXT))
        assertEquals(listOf("Made it", "Missed it"), n.actions.map { it.title.toString() })
        assertEquals(TripChecks.ACTION_MADE, shadowOf(n.actions[0].actionIntent).savedIntent.action)
        // An activity, never a broadcast that opens one (Android 12 blocks those).
        assertTrue(n.actions[1].actionIntent.isActivity)
        val open = shadowOf(n.actions[1].actionIntent).savedIntent
        assertEquals("whenboat://board?from=${Demo.reminder.fromId}&to=${Demo.reminder.toId}", open.dataString)
        assertTrue(open.getBooleanExtra(TripChecks.EXTRA_ANSWERS_CHECK, false))
        checks.dismiss()
        assertTrue(nm.activeNotifications.isEmpty())
    }

    @Test
    fun withoutParkingThereIsNoSecondLine() {
        plan(check.copy(body = null))
        checks.show(shadowOf(pending().single().operation).savedIntent)
        assertNull(
            nm.activeNotifications
                .single()
                .notification
                .text(Notification.EXTRA_TEXT),
        )
    }

    @Test
    fun anIntentWithoutItsWordsShowsNothing() {
        checks.show(Intent(TripChecks.ACTION_SHOW))
        assertTrue(nm.activeNotifications.isEmpty())
    }

    /** The demo on a running clock: On my way sets the check for five minutes after the 5:20, and Stop takes it back. */
    @Test
    fun aTripSetsItsCheckAndStopTakesItBack() =
        runBlocking {
            val g = AppGraph(app, tmp.newFolder(), FakeService(), locationAccess = LocationAccessCheck { LocationAccess.Precise })
            graph = g
            g.setDemo(DemoConfig(fixedNow = Demo.now, running = true))
            g.current.settings.update { it.copy(useLocation = false, estimateFromLocation = false, gettingThere = "walk") }
            assertTrue(g.onTheWay.start(g.current, start))
            val intent = shadowOf(pending().single().operation).savedIntent
            assertEquals("Did you make the 5:20 ferry?", intent.getStringExtra("title"))
            assertNull(intent.getStringExtra("body"), "the demo has no parking document")
            g.onTheWay.stop()
            assertTrue(pending().isEmpty())
        }

    /** A verified timetable drops the 5:20 before it leaves: the trip ends, and its question goes with it. */
    @Test
    fun aSailingGoneBeforeItLeavesTakesItsCheckBack() =
        runBlocking {
            val g = AppGraph(app, tmp.newFolder(), FakeService(), locationAccess = LocationAccessCheck { LocationAccess.Precise })
            graph = g
            g.setDemo(DemoConfig(fixedNow = Demo.now, running = true))
            g.current.settings.update { it.copy(useLocation = false, estimateFromLocation = false, gettingThere = "walk") }
            assertTrue(g.onTheWay.start(g.current, start))
            assertEquals(1, pending().size)
            val held = g.current.timetable.snapshot.value
            val without =
                held.copy(
                    days =
                        held.days.mapValues { (_, day) ->
                            day.copy(
                                trips =
                                    day.trips.filter {
                                        it.tripId !=
                                            Demo.reminder.tripId
                                    },
                            )
                        },
                )
            assertTrue(without != held)
            g.onTheWay.look(g.current, g.current.now(), without)
            assertTrue(pending().isEmpty())
        }

    /** Nothing is asked on the demo's pinned clock, whose boat never leaves. */
    @Test
    fun aPinnedClockSetsNone() =
        runBlocking {
            val g = AppGraph(app, tmp.newFolder(), FakeService(), locationAccess = LocationAccessCheck { LocationAccess.Precise })
            graph = g
            g.setDemo(DemoConfig(fixedNow = Demo.now))
            g.current.settings.update { it.copy(useLocation = false, estimateFromLocation = false, gettingThere = "walk") }
            assertTrue(g.onTheWay.start(g.current, start))
            assertTrue(pending().isEmpty())
        }

    private companion object {
        const val ELAPSED = 1_000_000L
    }
}
