package dev.whenboat.app

import android.Manifest
import android.app.AlarmManager
import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.SyncOutcome
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.data.TimetableSource
import dev.whenboat.app.reminders.AndroidReminderPoster
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.reminders.Channels
import dev.whenboat.app.reminders.InMemoryReminderStore
import dev.whenboat.app.reminders.LiveStart
import dev.whenboat.app.reminders.LiveUpdate
import dev.whenboat.app.reminders.ReminderManager
import dev.whenboat.app.reminders.ReminderState
import dev.whenboat.app.settings.SettingsStore
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.TooFarFlag
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.parseInstant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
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
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * One countdown at a time (docs/domain/live-activity.md, "One countdown at a time"), with the app closed: the only
 * thing that brings the next alert's countdown is the alarm the last look set. `:core`'s live/holder.json pins whose
 * turn it is; this pins that the notification follows. A plain Application, as for every test that reads
 * posted notifications.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], application = Application::class)
class CountdownTurnsTest {
    @get:Rule val tmp = TemporaryFolder()

    private val app: Application = ApplicationProvider.getApplicationContext()
    private val nm = app.getSystemService(NotificationManager::class.java)
    private val am = app.getSystemService(AlarmManager::class.java)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    /** The 5:20: leave by 5:00, sounds at 4:55. */
    private val first = Demo.reminder

    /** The 7:00 PM: leave by 6:40, sounds at 6:35. Its own countdown could start at 3:40. */
    private val second = alert("T1900", departs = "19:00", sounds = "18:35")

    private var now = at("16:48")
    private val store = InMemoryReminderStore()
    private val profile by lazy {
        val clock =
            object : Clock() {
                override fun instant() = now

                override fun getZone() = ZoneOffset.UTC

                override fun withZone(zone: ZoneId) = this
            }
        Profile(
            kind = ProfileKind.Live,
            timetable = Saved(Demo.snapshot()),
            settings = SettingsStore.create(tmp.newFile().also { it.delete() }, scope),
            reminderStore = store,
            reminders = ReminderManager(store, FakeAlarmScheduler(), FakeGate(), RecordingPoster(), clock),
            clock = clock,
        )
    }

    private class Saved(
        value: TimetableSnapshot,
    ) : TimetableSource {
        override val snapshot: StateFlow<TimetableSnapshot> = MutableStateFlow(value)

        override suspend fun sync() = SyncOutcome.NotApplicable

        override suspend fun refreshRealtime() = false

        override fun realtimePollSeconds(): Long? = null

        override suspend fun clear() = Unit
    }

    @Before
    fun setUp() {
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        ShadowAlarmManager.setCanScheduleExactAlarms(true)
        nm.cancelAll()
    }

    @After
    fun tearDown() = scope.cancel()

    private fun at(time: String) = parseInstant("2026-12-07T$time:00-08:00")

    private fun alert(
        trip: String,
        departs: String,
        sounds: String,
    ) = first.copy(
        key = "sfbay|2026-12-07|$trip|sf-ferry-building",
        tripId = trip,
        sailingId = "sfbay:2026-12-07:$trip:sf-ferry-building:alameda-seaplane",
        scheduledDeparture = "2026-12-07T$departs:00-08:00",
        fireAt = at(sounds).toEpochMilli(),
        notificationId = trip.hashCode(),
    )

    private suspend fun set(vararg alerts: ArmedReminder) {
        store.update { ReminderState(reminders = alerts.toList()) }
        look()
    }

    private suspend fun look() = LiveUpdate.refresh(app, profile, ClockFormat.H12) { it }

    /** The countdown on the Lock Screen, by its title; null for none. Never two. */
    private fun countdown(): String? =
        nm.activeNotifications
            .filter { it.notification.channelId == Channels.COUNTDOWN }
            .also { assertTrue(it.size <= 1, "two countdowns") }
            .singleOrNull()
            ?.notification
            ?.extras
            ?.getString(Notification.EXTRA_TITLE)

    /** With the app closed: only the alarm the countdown set wakes it, up to [time]. */
    private suspend fun sleepUntil(time: String) {
        fun next() = shadowOf(am).scheduledAlarms.filter { it.triggerAtMs <= at(time).toEpochMilli() }.minByOrNull { it.triggerAtMs }
        var alarm = next()
        while (alarm != null) {
            now = Instant.ofEpochMilli(alarm.triggerAtMs)
            am.cancel(alarm.operation!!)
            look()
            alarm = next()
        }
        now = at(time)
    }

    /** The first alert sounds: the horn takes the countdown's place, and the reminder is kept as sounded. */
    private suspend fun horn() {
        AndroidReminderPoster(app).postLeave(first, first.title, first.body, now)
        store.update { st -> st.copy(reminders = st.reminders.map { if (it.key == first.key) it.copy(sounded = true) else it }) }
        look()
    }

    private val shown520 = "Leave by 5:00 · 5:20 ferry"
    private val shown700 = "Leave by 6:40 · 7:00 ferry"

    @Test
    fun theNextAlertsCountdownComesWhenTheFirstBoatHasLeft() =
        runBlocking {
            set(second, first)
            assertEquals(shown520, countdown())
            sleepUntil("16:55")
            horn()
            nm.cancel(first.notificationId)
            look()
            assertEquals(shown520, countdown(), "it sounded with its countdown up: the place is its own until 5:20")
            sleepUntil("17:19")
            assertTrue(countdown() != shown700, "the 5:20 hasn't left")
            sleepUntil("17:20")
            assertEquals(shown700, countdown())
        }

    /** The horn stays in the shade: no countdown is posted over it, and the next one still comes. */
    @Test
    fun aHornLeftInTheShadeDoesntHoldTheNextOneBack() =
        runBlocking {
            set(first, second)
            sleepUntil("16:55")
            horn()
            assertNull(countdown())
            sleepUntil("17:19")
            assertNull(countdown())
            sleepUntil("17:20")
            assertEquals(shown700, countdown())
            assertNotNull(nm.activeNotifications.firstOrNull { it.notification.channelId == Channels.LEAVE_HORN }, "the horn stays")
            Unit
        }

    @Test
    fun aReplacedCountdownComesBackAndASwipedOneDoesnt() =
        runBlocking {
            for (swiped in listOf(false, true)) {
                now = at("16:48")
                profile.live.set(null)
                set(second)
                assertEquals(shown700, countdown())
                if (swiped) {
                    LiveUpdate.end(app, profile, second.notificationId)
                    look()
                    assertNull(countdown())
                }
                // A sooner alert, set later.
                store.update { st -> st.copy(reminders = st.reminders + first) }
                look()
                assertEquals(shown520, countdown())
                // Removed: the place is free.
                store.update { st -> st.copy(reminders = st.reminders.filter { it.key != first.key }) }
                LiveUpdate.reminderRemoved(app, profile, first.key, first.sailingId)
                look()
                assertEquals(shown700.takeUnless { swiped }, countdown())
            }
            // Set again, it starts again.
            set(second)
            assertEquals(shown700, countdown())
        }

    /**
     * The rider stops the 6:05's countdown, and the one for the 5:20 later moves on to the 6:05: when its alert is
     * removed, the 6:05's own alert doesn't bring back what the rider stopped.
     */
    @Test
    fun aStoppedCountdownStaysGoneAfterAnotherMovedOnToItsBoat() =
        runBlocking {
            val later = alert("T1805", departs = "18:05", sounds = "17:40")
            val shown605 = "Leave by 5:45 · 6:05 ferry"
            for (stopped in listOf(true, false)) {
                now = at("16:48")
                profile.live.set(null)
                set(later)
                assertEquals(shown605, countdown())
                if (stopped) {
                    LiveUpdate.end(app, profile, later.notificationId)
                    look()
                    assertNull(countdown())
                }
                store.update { st -> st.copy(reminders = st.reminders + first) }
                look()
                assertEquals(shown520, countdown())
                sleepUntil("16:55")
                horn()
                nm.cancel(first.notificationId)
                look()
                sleepUntil("17:19")
                assertEquals(shown605, countdown(), "past its last call the 5:20's countdown is about the next boat")
                assertEquals(first.key, profile.live.current()?.reminderKey)
                store.update { st -> st.copy(reminders = st.reminders.filter { it.key != first.key }) }
                LiveUpdate.reminderRemoved(app, profile, first.key, first.sailingId)
                assertNull(countdown())
                look()
                assertEquals(shown605.takeUnless { stopped }, countdown())
            }
        }

    /** The rider's own countdown is never replaced while the boat it was opened for is ahead; then an alert's turn comes. */
    @Test
    fun showOnLockScreenKeepsThePlaceUntilItsBoatLeaves() =
        runBlocking {
            set(first, second)
            val at1805 = "sfbay:2026-12-07:T1805:sf-ferry-building:alameda-seaplane"
            LiveUpdate.showOnLockScreen(app, profile, LiveStart(first.fromId, first.toId, at1805, 15, 5), ClockFormat.H12) { it }
            val own = "Leave by 5:45 · 6:05 ferry"
            assertEquals(own, countdown())
            look()
            assertEquals(own, countdown(), "the 5:20's alert is sooner, and waits")
            // Past its last call it has rolled on to the 7:00 by itself; it is still the rider's own countdown.
            sleepUntil("18:04")
            assertNull(profile.live.current()?.alertUp)
            sleepUntil("18:05")
            assertEquals(shown700, countdown())
            assertEquals(second.key, profile.live.current()?.alertUp)
        }

    /** The system takes a countdown down at its end and says so like a swipe: too late to end the one after it. */
    @Test
    fun aLateSwipeNeverEndsTheNextCountdown() =
        runBlocking {
            set(first, second)
            now = at("17:20")
            look()
            assertEquals(shown700, countdown())
            LiveUpdate.end(app, profile, first.notificationId)
            look()
            assertEquals(shown700, countdown())
            LiveUpdate.end(app, profile, second.notificationId)
            look()
            assertNull(countdown())
        }

    /** The rider sets the alert again with other minutes: its countdown is up already, and takes them at once. */
    @Test
    fun anAlertSetAgainWithOtherMinutesChangesItsCountdown() =
        runBlocking {
            set(first)
            assertEquals(shown520, countdown())
            for ((access, early, words) in listOf(
                Triple(25, 5, "Leave by 4:50 · 5:20 ferry"),
                Triple(15, 10, "Leave by 4:55 · 5:20 ferry"),
                Triple(10, 5, "Leave by 5:05 · 5:20 ferry"),
            )) {
                val leaveBy = at("17:20").minusSeconds((access + early) * 60L)
                set(first.copy(accessMinutes = access, marginMinutes = early, fireAt = leaveBy.minusSeconds(300).toEpochMilli()))
                assertEquals(words, countdown())
            }
            // The rider's own countdown for that boat has its own minutes, and a trip keeps its own.
            val own = LiveStart(first.fromId, first.toId, first.sailingId, 15, 5)
            LiveUpdate.showOnLockScreen(app, profile, own, ClockFormat.H12) { it }
            look()
            assertEquals(shown520, countdown())
            val trip = LiveUpdate.alertSession(first).copy(onTrip = true)
            profile.live.set(trip)
            look()
            assertEquals(trip, profile.live.current())
        }

    /** Too far for the alert that has sounded: its countdown ends, and in the same look the next alert has its turn. */
    @Test
    fun theNextAlertsCountdownComesWhenTheRiderIsTooFarForTheFirst() =
        runBlocking {
            val fromAlameda =
                alert("R1900", departs = "19:30", sounds = "19:05").copy(
                    fromId = first.toId,
                    toId = first.fromId,
                    sailingId = "sfbay:2026-12-07:R1900:alameda-seaplane:sf-ferry-building",
                )
            for ((next, words) in listOf(fromAlameda to "Leave by 7:10 · 7:30 ferry", second to null)) {
                now = at("16:48")
                profile.live.set(null)
                profile.trips.setTooFarFlag(null)
                set(first, next)
                sleepUntil("16:55")
                horn()
                nm.cancel(first.notificationId)
                look()
                assertEquals(shown520, countdown())
                profile.trips.setTooFarFlag(TooFarFlag(first.fromId, TravelMode.Walk, now))
                look()
                assertEquals(words, countdown())
                // The 7:00 leaves from the terminal that is too far, so its countdown ends in its turn.
                assertEquals(listOf(true, words == null), store.current().reminders.map { it.countdownEnded })
            }
        }

    @Test
    fun nothingWaitingACountdownRollsOnToTheNextBoat() =
        runBlocking {
            set(first)
            sleepUntil("16:55")
            horn()
            nm.cancel(first.notificationId)
            look()
            sleepUntil("17:25")
            assertEquals("Leave by 5:45 · 6:05 ferry", countdown())
        }
}
