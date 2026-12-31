package dev.whenboat.app

import android.Manifest
import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.net.Uri
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.push.PushTopics
import dev.whenboat.app.push.RouteAlertMessage
import dev.whenboat.app.push.RouteAlertState
import dev.whenboat.app.push.RouteAlertStore
import dev.whenboat.app.push.RouteAlerts
import dev.whenboat.app.push.clearRouteAlerts
import dev.whenboat.app.push.postRouteAlert
import dev.whenboat.app.reminders.Channels
import dev.whenboat.app.ui.DeepLink
import dev.whenboat.core.engine.AgeGroup
import dev.whenboat.core.engine.RoutePair
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.engine.routeAlertRoutes
import dev.whenboat.core.model.RetiredTerminal
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.io.File
import java.io.IOException
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Route alerts on the phone (docs/domain/route-alerts.md): what reaches Google and when, and which pushes are shown. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class RouteAlertsTest {
    @get:Rule val folder = TemporaryFolder()

    private val context: Context = ApplicationProvider.getApplicationContext()

    private class FakeTopics(
        override val available: Boolean = true,
    ) : PushTopics {
        val calls = mutableListOf<String>()
        val held = mutableSetOf<String>()
        var failOn: String? = null

        private fun call(name: String) {
            calls += name
            if (failOn != null && name.startsWith(failOn!!)) throw IOException(name)
        }

        override fun start() {
            calls += "start"
        }

        override suspend fun subscribe(topic: String) {
            call("subscribe $topic")
            held += topic
        }

        override suspend fun unsubscribe(topic: String) {
            call("unsubscribe $topic")
            held -= topic
        }

        override suspend fun leave() {
            call("leave")
            held.clear()
        }
    }

    private class TestClock(
        var at: Instant,
    ) : Clock() {
        override fun instant() = at

        override fun getZone(): ZoneId = ZoneOffset.UTC

        override fun withZone(zone: ZoneId) = this
    }

    private var snapshot: TimetableSnapshot = Demo.snapshot()
    private val pair =
        snapshot.terminals.first { it.destinations.isNotEmpty() }.let { RoutePair.of(it.id, it.destinations.first()) }
    private val routes = routeAlertRoutes(snapshot.days.values, listOf(pair))
    private val clock = TestClock(Demo.now)
    private val topics = FakeTopics()
    private val shown = mutableListOf<Pair<RouteAlertMessage, RoutePair>>()
    private var allowed = true
    private var asked = 0
    private var cleared = 0

    private val file by lazy { File(folder.root, "no-backup/route-alerts.json") }

    private fun alerts(topics: PushTopics = this.topics) =
        RouteAlerts(
            RouteAlertStore(file),
            topics,
            "sfbay",
            production = false,
            clock = clock,
            timetable = { snapshot },
            syncSoon = { asked++ },
            post = { m, p -> allowed.also { if (it) shown += m to p } },
            clearShown = { cleared++ },
        )

    private fun remembered(p: RoutePair) = listOf(TripEntry("2026-12-04", null, p.a, p.b, 480, 480, null, true, false, null, false))

    private fun push(
        tag: String = "t1",
        header: String = "The 5:20 PM ferry is canceled",
        route: String = routes.first(),
        sound: String = "1",
        expiresAt: Instant = clock.at.plusSeconds(3600),
        region: String = "sfbay",
    ) = mapOf(
        "kind" to "routeAlert",
        "region" to region,
        "source" to "operator",
        "id" to "SB_1",
        "tag" to tag,
        "header" to header,
        "operator" to "San Francisco Bay Ferry",
        "routes" to route,
        "sound" to sound,
        "expiresAt" to expiresAt.toEpochMilli().toString(),
    )

    @Test
    fun untilTheRiderTurnsItOnGoogleIsNeverContacted() =
        runBlocking<Unit> {
            val a = alerts()
            a.start()
            a.timetableChanged()
            assertTrue(a.sync())
            assertFalse(a.received(push()))
            assertEquals(emptyList(), topics.calls)
            assertEquals(0, asked)
            assertFalse(file.exists(), "nothing is written either")
        }

    @Test
    fun turningItOnPicksTheRememberedRoutesAndSubscribesToThem() =
        runBlocking<Unit> {
            val a = alerts()
            a.turnOn(remembered(pair))
            assertEquals(1, asked, "the background sync is queued")
            assertEquals(listOf(pair), a.state.value.pairs)
            assertTrue(a.inUse())
            assertTrue(a.sync())
            assertEquals(routes.map { "staging-route-sfbay-$it" }.toSet(), topics.held)
            assertEquals("start", topics.calls.first())
            // Nothing changed: nothing more is sent.
            val before = topics.calls.size
            assertTrue(a.sync())
            assertEquals(before, topics.calls.size)
        }

    @Test
    fun aRenamedTerminalKeepsItsPick() =
        runBlocking<Unit> {
            val catalog = assertNotNull(snapshot.catalog)
            snapshot = snapshot.copy(catalog = catalog.copy(retired = listOf(RetiredTerminal("old-dock", pair.a))))
            val a = alerts()
            a.turnOn(emptyList())
            a.add(RoutePair.of("old-dock", pair.b))
            assertTrue(a.sync())
            assertEquals(routes.map { "staging-route-sfbay-$it" }.toSet(), topics.held)
            assertTrue(a.received(push()))
            assertEquals(pair, shown.single().second)
        }

    @Test
    fun aBellFollowsItsRouteAloneAndTheLastOneTurnsAlertsOff() =
        runBlocking<Unit> {
            val other =
                snapshot.terminals
                    .flatMap { t -> t.destinations.map { RoutePair.of(t.id, it) } }
                    .first { it != pair }
            val a = alerts()
            a.turnOn(remembered(other))
            a.turnOff()
            a.follow(emptyList())
            assertFalse(a.state.value.on, "no route turns nothing on")
            a.follow(listOf(pair))
            assertTrue(a.state.value.on)
            assertEquals(listOf(pair), a.state.value.pairs, "an old pick doesn't come back")
            assertTrue(a.sync())
            assertEquals(routes.map { "staging-route-sfbay-$it" }.toSet(), topics.held)
            cleared = 0
            coroutineScope {
                launch(Dispatchers.Default) { a.follow(listOf(other)) }
                launch(Dispatchers.Default) { a.unfollow(pair) }
            }
            assertEquals(listOf(other), a.state.value.pairs, "quick taps on two bells both count")
            assertEquals(0, cleared)
            a.unfollow(other)
            assertFalse(a.state.value.on)
            assertEquals(1, cleared, "the alerts showing go when the last route does")
            assertTrue(a.sync())
            assertEquals(emptySet(), topics.held)
        }

    @Test
    fun turningItOffUndoesEverythingGoogleHolds() =
        runBlocking<Unit> {
            val a = alerts()
            a.turnOn(remembered(pair))
            a.sync()
            topics.failOn = "leave"
            a.turnOff()
            // Pushes stop at once, whatever Google still holds.
            assertFalse(a.received(push()))
            assertFalse(a.sync(), "it runs again")
            topics.failOn = null
            assertTrue(a.sync())
            assertEquals(emptySet(), topics.held)
            assertEquals("leave", topics.calls.last())
            // The picks are kept for the next time, and nothing else.
            assertEquals(RouteAlertState(picked = a.state.value.picked), RouteAlertStore(file).load())
            assertEquals(listOf(pair), a.state.value.pairs)
        }

    @Test
    fun onlyAnAgeWithNoRouteAlertsTurnsThemOff() =
        runBlocking<Unit> {
            val a = alerts()
            a.ageKnown(AgeGroup.Child)
            assertFalse(file.exists(), "never on: nothing to undo")
            a.turnOn(remembered(pair))
            a.sync()
            a.ageKnown(AgeGroup.Teen)
            assertTrue(a.state.value.on)
            a.ageKnown(AgeGroup.Child)
            assertFalse(a.state.value.on)
            assertTrue(a.sync())
            assertEquals(emptySet(), topics.held)
        }

    @Test
    fun resetForgetsTheRoutesToo() =
        runBlocking<Unit> {
            val a = alerts()
            a.turnOn(remembered(pair))
            a.sync()
            a.reset()
            assertTrue(a.sync())
            assertEquals("leave", topics.calls.last())
            assertFalse(file.exists())
        }

    /** The switch, an age with no route alerts and Reset take down the ones showing. Another change to the picks doesn't. */
    @Test
    fun whatTurnsThemOffClearsTheOnesShowing() =
        runBlocking<Unit> {
            val a = alerts()
            a.turnOn(remembered(pair))
            assertTrue(a.received(push()))
            a.remove(pair)
            a.add(pair)
            a.ageKnown(AgeGroup.Teen)
            assertEquals(0, cleared)
            a.turnOff()
            assertEquals(1, cleared)
            a.turnOn(emptyList())
            assertEquals(1, cleared)
            a.ageKnown(AgeGroup.Child)
            assertEquals(2, cleared)
            a.turnOn(emptyList())
            a.reset()
            assertEquals(3, cleared)
        }

    @Test
    fun aFailedSubscriptionCarriesOnWhereItStopped() =
        runBlocking<Unit> {
            val a = alerts()
            a.turnOn(remembered(pair))
            topics.failOn = "subscribe"
            assertFalse(a.sync())
            assertNull(a.state.value.syncedAt)
            // Google was contacted, so turning it off now still undoes it.
            assertTrue(a.state.value.registered)
            topics.failOn = null
            assertTrue(a.sync())
            assertNotNull(a.state.value.syncedAt)
        }

    @Test
    fun aRenamedRouteMovesTheSubscription() =
        runBlocking<Unit> {
            val a = alerts()
            a.turnOn(remembered(pair))
            a.sync()
            asked = 0
            snapshot =
                snapshot.copy(
                    days =
                        snapshot.days.mapValues { (_, d) ->
                            d.copy(trips = d.trips.map { it.copy(routeId = "new-${it.routeId}") })
                        },
                )
            a.timetableChanged()
            assertEquals(1, asked)
            assertTrue(a.sync())
            assertEquals(routes.map { "staging-route-sfbay-new-$it" }.toSet(), topics.held)
        }

    @Test
    fun withNoTimetableTheSubscriptionsStay() =
        runBlocking<Unit> {
            val a = alerts()
            a.turnOn(remembered(pair))
            a.sync()
            val held = topics.held.toSet()
            snapshot = TimetableSnapshot()
            assertTrue(a.sync())
            assertEquals(held, topics.held)
        }

    @Test
    fun topicsAreConfirmedMonthlyAndForANewInstallation() =
        runBlocking<Unit> {
            val a = alerts()
            a.turnOn(remembered(pair))
            a.sync()
            a.installationChanged("one")
            asked = 0
            a.timetableChanged()
            assertEquals(0, asked)
            clock.at = clock.at.plus(Duration.ofDays(31))
            a.timetableChanged()
            assertEquals(1, asked)
            topics.calls.clear()
            a.sync()
            assertEquals(routes.size, topics.calls.count { it.startsWith("subscribe") })
            a.installationChanged("two")
            assertEquals(2, asked)
            topics.held.clear()
            assertTrue(a.sync())
            assertEquals(routes.size, topics.held.size)
        }

    @Test
    fun aPushIsShownOnceAndAnEditReplacesIt() =
        runBlocking<Unit> {
            val a = alerts()
            a.turnOn(remembered(pair))
            assertTrue(a.received(push()))
            assertFalse(a.received(push()), "the same alert from another route's topic")
            assertTrue(a.received(push(header = "The 5:20 PM ferry runs after all", sound = "0")))
            assertEquals(listOf("t1", "t1"), shown.map { it.first.tag })
            assertEquals(pair, shown.first().second)
            // Seen again after the process restarts.
            assertFalse(alerts().received(push(header = "The 5:20 PM ferry runs after all")))
        }

    @Test
    fun aPushThatIsNotTheRidersIsDropped() =
        runBlocking<Unit> {
            val a = alerts()
            a.turnOn(remembered(pair))
            assertFalse(a.received(push(route = "another-route")))
            assertFalse(a.received(push(region = "elsewhere")))
            assertFalse(a.received(push(expiresAt = clock.at)))
            assertFalse(a.received(push() - "header"))
            assertFalse(a.received(push() + ("kind" to "other")))
            assertEquals(emptyList(), shown)
            // Not shown because notifications are off: not remembered as shown.
            allowed = false
            assertFalse(a.received(push()))
            allowed = true
            assertTrue(a.received(push()))
        }

    @Test
    fun aBuildWithoutFirebaseHasNoRouteAlerts() =
        runBlocking<Unit> {
            val none = FakeTopics(available = false)
            val a = alerts(none)
            a.turnOn(remembered(pair))
            assertFalse(a.state.value.on)
            assertFalse(a.inUse())
            assertTrue(a.sync())
            assertEquals(emptyList(), none.calls)
            // The checked-in build has no Firebase settings.
            assertFalse(context.graph.routeAlerts.available)
        }

    @Test
    @Config(application = Application::class)
    fun theNotificationSaysWhoseAlertItIsAndOpensTheRoute() {
        shadowOf(context as Application).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        val nm = context.getSystemService(NotificationManager::class.java)
        val loud = assertNotNull(RouteAlertMessage.parse(push()))
        assertTrue(postRouteAlert(context, loud, pair))
        val first = nm.activeNotifications.single { it.tag == "t1" }.notification
        assertEquals("San Francisco Bay Ferry alert", first.extras.getString(Notification.EXTRA_TITLE))
        assertEquals("The 5:20 PM ferry is canceled", first.extras.getString(Notification.EXTRA_TEXT))
        assertEquals(Channels.ROUTE_ALERTS, first.channelId)
        val uri: Uri = assertNotNull(shadowOf(first.contentIntent).savedIntent.data)
        val link = assertIs<DeepLink.Board>(DeepLink.parse(uri))
        assertEquals(pair, RoutePair(link.from, link.to))
        assertTrue(link.eitherWay)
        // The edit takes its place, silently.
        assertTrue(postRouteAlert(context, loud.copy(header = "It runs", sound = false), pair))
        val second = nm.activeNotifications.single { it.tag == "t1" }.notification
        assertEquals("It runs", second.extras.getString(Notification.EXTRA_TEXT))
        assertEquals(NotificationManager.IMPORTANCE_LOW, nm.getNotificationChannel(second.channelId).importance)
        // Turned off: every route alert goes, and nothing else.
        assertTrue(postRouteAlert(context, loud.copy(tag = "t2"), pair))
        nm.notify("t1", 1, second)
        clearRouteAlerts(context)
        assertEquals(listOf("t1" to 1), nm.activeNotifications.map { it.tag to it.id })
        nm.cancelAll()
    }
}
