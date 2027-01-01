package dev.whenboat.app.live

import android.Manifest
import android.app.AlarmManager
import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.AppGraph
import dev.whenboat.app.Demo
import dev.whenboat.app.FakeService
import dev.whenboat.app.ProfileKind
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.here.LocationAccessCheck
import dev.whenboat.app.reminders.Channels
import dev.whenboat.app.reminders.LiveStart
import dev.whenboat.app.reminders.LiveUpdate
import dev.whenboat.app.settings.locationSwitchOn
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.parseInstant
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
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/**
 * On my way end to end on the debug demo (docs/domain/live-activity.md, layer
 * 2): the trip takes the countdown's place with its own notification, says
 * `You have`, carries `Stop`, hides its claim from a Lock Screen that hides
 * sensitive content, and with location (the demo's injected fix, never the
 * OS) shows the engine's claim. A plain Application, as for every test that
 * reads posted notifications.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], application = Application::class)
class LiveTripTest {
    @get:Rule val tmp = TemporaryFolder()

    private val app: Application = ApplicationProvider.getApplicationContext()
    private val nm = app.getSystemService(NotificationManager::class.java)
    private val graphs = mutableListOf<AppGraph>()
    private val start = LiveStart(Demo.reminder.fromId, Demo.reminder.toId, Demo.reminder.sailingId, 15, 5, TravelMode.Walk)

    @Before
    fun setUp() {
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        ShadowAlarmManager.setCanScheduleExactAlarms(true)
        nm.cancelAll()
    }

    @After
    fun tearDown() {
        runBlocking {
            graphs.forEach { g ->
                g.onTheWay.clear()
                val job = g.scope.coroutineContext[Job]!!
                g.scope.cancel()
                job.join()
            }
        }
    }

    private fun demo(locationOn: Boolean): AppGraph {
        val g = AppGraph(app, tmp.newFolder(), FakeService(), locationAccess = LocationAccessCheck { LocationAccess.Precise })
        graphs += g
        runBlocking {
            g.setDemo(DemoConfig(fixedNow = Demo.now))
            assertEquals(ProfileKind.Demo, g.current.kind)
            g.current.settings.update { it.copy(useLocation = locationOn, gettingThere = "walk") }
        }
        return g
    }

    private fun shown(): List<android.service.notification.StatusBarNotification> = nm.activeNotifications.toList()

    private fun Notification.title() = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()

    private fun Notification.sub() = extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString().orEmpty()

    @Test
    fun onMyWayTakesTheCountdownsPlaceAndStopEndsIt() =
        runBlocking {
            val g = demo(locationOn = false)
            g.showOnLockScreen(start)
            assertEquals(Channels.COUNTDOWN, shown().single().notification.channelId)

            // From the countdown's own action (no reminder): a trip without location (the switch is off).
            assertTrue(g.onTheWay.start(g.current))
            val trip = shown().single()
            assertEquals(LiveTrips.NOTIFICATION_ID, trip.id)
            assertEquals(Channels.ON_MY_WAY, trip.notification.channelId)
            assertEquals("Be there by 5:15 · 5:20 ferry", trip.notification.title())
            assertTrue(trip.notification.sub().endsWith("You have"), trip.notification.sub())
            assertEquals(
                "Stop",
                trip.notification.actions
                    .single()
                    .title
                    .toString(),
            )
            // A Lock Screen that hides sensitive content shows the fallback: no `You have`, no arrival, no claim.
            assertEquals(Notification.VISIBILITY_PRIVATE, trip.notification.visibility)
            val public = assertNotNull(trip.notification.publicVersion)
            assertTrue(public.sub().endsWith("Departs in"), public.sub())
            assertTrue(trip.notification.flags and Notification.FLAG_ONGOING_EVENT != 0)

            // A look keeps the trip (the countdown doesn't come back over it).
            g.refreshLiveUpdate()
            assertEquals(LiveTrips.NOTIFICATION_ID, shown().single().id)

            // Stop: it ends, and the countdown for that boat doesn't come back.
            g.onTheWay.stop()
            assertTrue(shown().isEmpty())
            g.refreshLiveUpdate()
            assertTrue(shown().isEmpty())
            assertTrue(!LiveUpdate.shows(g.current, Demo.reminder.sailingId))
        }

    /** While a trip runs no alert's countdown shows; when it ends, the next alert's comes by itself. */
    @Test
    fun anAlertsCountdownWaitsForTheTripToEnd() =
        runBlocking {
            val g = demo(locationOn = false)
            // Two alerts: one for the trip's own boat, and one for the 7:00.
            val later =
                Demo.reminder.copy(
                    key = "sfbay|2026-12-07|T1900|sf-ferry-building",
                    tripId = "T1900",
                    sailingId = "sfbay:2026-12-07:T1900:sf-ferry-building:alameda-seaplane",
                    scheduledDeparture = "2026-12-07T19:00:00-08:00",
                    fireAt = parseInstant("2026-12-07T18:35:00-08:00").toEpochMilli(),
                    notificationId = 1900,
                )
            g.current.reminderStore.update { it.copy(reminders = listOf(later)) }
            g.refreshLiveUpdate()
            assertEquals(1900, shown().single().id)
            assertTrue(g.onTheWay.start(g.current, start))
            assertEquals(LiveTrips.NOTIFICATION_ID, shown().single().id)
            g.refreshLiveUpdate()
            assertEquals(LiveTrips.NOTIFICATION_ID, shown().single().id)
            g.current.reminderStore.update { it.copy(reminders = listOf(Demo.reminder, later)) }
            g.onTheWay.stop()
            // The trip's own boat stays gone, though its alert is the soonest: it keeps its turn until it sounds.
            assertTrue(shown().isEmpty())
            g.current.reminderStore.update { it.copy(reminders = listOf(later)) }
            assertTrue(g.onTheWay.start(g.current, start))
            g.onTheWay.stop()
            assertEquals(1900, shown().single().id)
            assertEquals(Channels.COUNTDOWN, shown().single().notification.channelId)
        }

    /** A trip without location is noted (only when On my way was tapped), so a look after a process death still shows it. */
    @Test
    fun aTripWithoutLocationComesBackAfterTheProcessEnds() =
        runBlocking {
            val g = demo(locationOn = false)
            assertTrue(g.onTheWay.start(g.current, start))
            val noted = assertNotNull(g.current.live.current())
            assertTrue(noted.onTrip)
            assertEquals(Demo.now.toEpochMilli(), noted.tripStartedAt)
            // The process ends: memory goes; the notification and the session file stay.
            val root = tmp.newFolder()
            g.onTheWay.clear()
            val again = AppGraph(app, root, FakeService(), locationAccess = LocationAccessCheck { LocationAccess.Precise })
            graphs += again
            assertEquals(ProfileKind.Demo, again.current.kind)
            again.current.live.set(noted)
            assertTrue(again.onTheWay.refresh(again.current))
            val trip = shown().single()
            assertEquals(LiveTrips.NOTIFICATION_ID, trip.id)
            assertEquals("Be there by 5:15 · 5:20 ferry", trip.notification.title())
        }

    /** A trip restored after its boat has arrived ends at that look, so the next alert's countdown comes in the same one. */
    @Test
    fun aRestoredTripThatIsOverLeavesThePlaceToTheNextAlert() =
        runBlocking {
            val g = demo(locationOn = false)
            assertTrue(g.onTheWay.start(g.current, start))
            val noted = assertNotNull(g.current.live.current())
            g.onTheWay.clear()
            val again = AppGraph(app, tmp.newFolder(), FakeService())
            graphs += again
            again.setDemo(DemoConfig(fixedNow = parseInstant("2026-12-07T18:00:00-08:00")))
            val later =
                Demo.reminder.copy(
                    key = "sfbay|2026-12-07|T1900|sf-ferry-building",
                    tripId = "T1900",
                    sailingId = "sfbay:2026-12-07:T1900:sf-ferry-building:alameda-seaplane",
                    scheduledDeparture = "2026-12-07T19:00:00-08:00",
                    fireAt = parseInstant("2026-12-07T18:35:00-08:00").toEpochMilli(),
                    notificationId = 1900,
                )
            again.current.reminderStore.update { it.copy(reminders = listOf(later)) }
            again.current.live.set(noted)
            again.refreshLiveUpdate()
            assertEquals(1900, shown().single().id)
            assertEquals(Channels.COUNTDOWN, shown().single().notification.channelId)
            assertTrue(!again.onTheWay.active)
        }

    /** A trip with location is never restored: after its process ends, the countdown comes back. */
    @Test
    fun aTripWithLocationIsNeverRestored() =
        runBlocking {
            val g = demo(locationOn = true)
            assertTrue(g.onTheWay.start(g.current, start))
            val noted = assertNotNull(g.current.live.current())
            assertTrue(noted.onTrip)
            assertEquals(null, noted.tripStartedAt, "nothing of a trip with location is written down")
            g.onTheWay.clear()
            val again = AppGraph(app, tmp.newFolder(), FakeService())
            graphs += again
            again.current.live.set(noted)
            assertTrue(!again.onTheWay.refresh(again.current))
            assertTrue(
                !again.current.live
                    .current()!!
                    .onTrip,
            )
        }

    /** A drive rider's On my way from the countdown's action (no sheet) is a drive trip, as on iOS: never a walk. */
    @Test
    fun aTripFromANotificationTakesTheRidersWayOfGettingThere() =
        runBlocking {
            val g = demo(locationOn = false)
            g.current.settings.update { it.copy(gettingThere = "drive") }
            g.showOnLockScreen(start)
            assertTrue(g.onTheWay.start(g.current))
            assertEquals(
                TravelMode.Drive.wire,
                g.current.live
                    .current()!!
                    .mode,
            )
            g.onTheWay.stop()
            g.current.settings.update { it.copy(gettingThere = "other") }
            g.current.live.set(null)
            g.showOnLockScreen(start)
            assertTrue(g.onTheWay.start(g.current))
            assertEquals(
                TravelMode.Other.wire,
                g.current.live
                    .current()!!
                    .mode,
                "bus or another way: no location",
            )
        }

    /**
     * Notifications not allowed after the ask (as iOS without Live
     * Activities): On my way changes nothing (the countdown stays, no
     * invisible trip starts) and Show on Lock Screen shows nothing.
     */
    @Test
    fun withoutNotificationsNothingChanges() =
        runBlocking {
            val g = demo(locationOn = false)
            assertTrue(g.showOnLockScreen(start))
            val countdown = assertNotNull(g.current.live.current())
            shadowOf(app).denyPermissions(Manifest.permission.POST_NOTIFICATIONS)
            assertTrue(!g.onTheWay.start(g.current))
            assertTrue(!g.onTheWay.start(g.current, start))
            assertTrue(!g.onTheWay.active)
            assertEquals(countdown, g.current.live.current(), "the countdown's session is untouched")
            assertEquals(Channels.COUNTDOWN, shown().single().notification.channelId)
            g.current.live.set(null)
            assertTrue(!g.showOnLockScreen(start))
            assertEquals(null, g.current.live.current())
        }

    /**
     * A restore brings `useLocation` back without this device's file (no
     * `askedAt`): no location runs until the rider answers the setup ask, as
     * on iOS. The main screen's fixes read the same rule.
     */
    @Test
    fun noLocationBeforeThisDevicesSetupAskIsAnswered() =
        runBlocking {
            val g = demo(locationOn = true)
            g.current.trips.update { it.copy(askedAt = null) }
            val restored = g.current.settings.current()
            assertTrue(!restored.locationSwitchOn(null) && restored.locationSwitchOn(Demo.now))
            assertTrue(!restored.copy(useLocation = false).locationSwitchOn(Demo.now))
            assertTrue(g.onTheWay.start(g.current, start))
            assertNotNull(
                g.current.live
                    .current()
                    ?.tripStartedAt,
                "a trip without location (noted)",
            )
            g.onTheWay.stop()
            g.current.live.set(null)
            g.current.trips.update { it.copy(askedAt = Demo.now) }
            assertTrue(g.onTheWay.start(g.current, start))
            assertEquals(
                null,
                g.current.live
                    .current()
                    ?.tripStartedAt,
                "with location once the ask was answered",
            )
        }

    /**
     * By bike (travel-time.md "Bike"): the trip reads location for the ride, as walk and drive do, in the
     * same foreground service; the demo's injected fix is looked up in the demo table's bike layer.
     */
    @Test
    fun aBikeTripReadsLocationForTheRide() =
        runBlocking {
            val g = demo(locationOn = true)
            g.current.settings.update { it.copy(gettingThere = "bike") }
            assertTrue(g.onTheWay.start(g.current, start))
            assertEquals(
                TravelMode.Bike.wire,
                g.current.live
                    .current()!!
                    .mode,
            )
            val until = System.currentTimeMillis() + 10_000
            var title: String? = null
            while (System.currentTimeMillis() < until) {
                title = shown().singleOrNull()?.notification?.title()
                if (title != null && title.startsWith("On track for")) break
                Thread.sleep(50)
            }
            // About 1.4 km away with 32 minutes to go: a 13-minute ride is on track, where a 33-minute walk would not be.
            val n = shown().single().notification
            assertTrue(title!!.startsWith("On track for the 5:20 ferry"), title)
            assertTrue("Demo location" in n.sub() && "Demo travel times" in n.sub(), n.sub())
            g.onTheWay.stop()
            assertTrue(shown().isEmpty())
        }

    @Test
    fun theAnswerNeverStartsAReplacementAfterCancellation() =
        runBlocking {
            val g = demo(locationOn = false)
            g.setDemo(DemoConfig(fixedNow = Demo.now, cancelledTrips = setOf("T1720")))
            assertTrue(!g.onTheWay.start(g.current, start, fromAnswer = true))
            assertTrue(!g.onTheWay.active)
        }

    @Test
    fun theTripCanStillUndoALastCallSwitch() =
        runBlocking {
            val g = demo(locationOn = false)
            g.setDemo(DemoConfig(fixedNow = parseInstant("2026-12-07T17:05:00-08:00")))
            assertTrue(g.onTheWay.start(g.current, start, fromAnswer = true))
            assertEquals(start.sailingId, g.onTheWay.sailing.value)
        }

    /** On my way only when the engine offers it: never for a boat beyond the 90-minute horizon. */
    @Test
    fun onMyWayIsRefusedWhenTheEngineDoesntOfferIt() =
        runBlocking {
            val g = demo(locationOn = false)
            val snap = g.current.timetable.snapshot.value
            val board = assertNotNull(LiveUpdate.board(snap, start.fromId, start.toId, start.sailingId, Demo.now))
            val late = board.sailings.last { it.scheduledDeparture.startsWith("2026-12-07") }.id
            assertTrue(!g.onTheWay.start(g.current, start.copy(sailingId = late)))
            assertTrue(!g.onTheWay.active)
        }

    /** A countdown for a trip from a saved place offers no trip, and none starts from it, or from the app. */
    @Test
    fun fromASavedPlaceNoTripStarts() =
        runBlocking {
            val g = demo(locationOn = false)
            assertTrue(!g.onTheWay.start(g.current, start.copy(fromPlace = true)))
            g.showOnLockScreen(start.copy(fromPlace = true))
            assertTrue(
                shown()
                    .single()
                    .notification.actions
                    .orEmpty()
                    .none { it.title.toString() == "On my way" },
            )
            assertTrue(!g.onTheWay.start(g.current))
            assertTrue(!g.onTheWay.active)
            // One for a trip from where the rider is still can.
            g.showOnLockScreen(start)
            assertTrue(g.onTheWay.start(g.current))
        }

    /** The leave alert's action goes by where its own trip starts, not by what the screen says now. */
    @Test
    fun theLeaveAlertsActionGoesByItsOwnTrip() =
        runBlocking {
            val g = demo(locationOn = false)
            for (fromPlace in listOf(true, false)) {
                g.onTheWay.clear()
                val alert = Demo.reminder.copy(fromPlace = fromPlace)
                g.current.live.set(LiveUpdate.alertSession(alert))
                assertEquals(!fromPlace, g.onTheWay.start(g.current))
            }
        }

    @Test
    fun withLocationTheClaimShowsAndTheDemoIsMarked() =
        runBlocking {
            val g = demo(locationOn = true)
            assertTrue(g.onTheWay.start(g.current, start))
            // The demo's injected fix (never the OS) is looked up in the demo's travel table.
            val until = System.currentTimeMillis() + 10_000
            var title: String? = null
            val claims = listOf("On track for", "Might make", "Can't")
            while (System.currentTimeMillis() < until) {
                title = shown().singleOrNull()?.notification?.title()
                if (title != null && claims.any { title.startsWith(it) }) {
                    break
                }
                Thread.sleep(50)
            }
            val n = shown().single().notification
            assertTrue(title!!.startsWith("On track for the 5:20 ferry") || title.startsWith("Might make the 5:20 ferry"), title)
            assertTrue("Demo location" in n.sub() && "Demo travel times" in n.sub(), n.sub())
            // The claim never reaches the public version.
            val public = assertNotNull(n.publicVersion)
            assertTrue(public.title()!!.startsWith("Be there by"), public.title())
            // Its look is an exact, waking alarm on the monotonic clock... except on the demo's pinned clock, which has none.
            val am = shadowOf(app.getSystemService(AlarmManager::class.java))
            assertTrue(am.scheduledAlarms.none { it.type == AlarmManager.ELAPSED_REALTIME_WAKEUP })
            g.onTheWay.stop()
            assertTrue(shown().isEmpty())
        }
}
