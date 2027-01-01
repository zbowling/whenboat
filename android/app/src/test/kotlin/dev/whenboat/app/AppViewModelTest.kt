package dev.whenboat.app

import android.Manifest
import android.app.Application
import android.net.Uri
import android.os.Looper
import androidx.lifecycle.SavedStateHandle
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.data.LikelyBoat
import dev.whenboat.app.data.SavedParking
import dev.whenboat.app.data.StoreJson
import dev.whenboat.app.data.demoBusy
import dev.whenboat.app.reminders.LiveStart
import dev.whenboat.app.reminders.ReminderNotice
import dev.whenboat.app.ui.AppViewModel
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.DeepLink
import dev.whenboat.app.ui.RouteStop
import dev.whenboat.app.ui.Screen
import dev.whenboat.app.ui.TAB_LIVE
import dev.whenboat.app.ui.TAB_NEXT
import dev.whenboat.app.ui.TAB_SETTINGS
import dev.whenboat.app.ui.defaultPair
import dev.whenboat.core.engine.AgeAnswer
import dev.whenboat.core.engine.DateWindow
import dev.whenboat.core.engine.SharingChoice
import dev.whenboat.core.engine.addDays
import dev.whenboat.core.engine.parseInstant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.io.File
import java.io.IOException
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Proxy
import java.net.ProxySelector
import java.net.SocketAddress
import java.net.URI
import java.time.Instant
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import kotlin.concurrent.thread
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The screen's view model over the real graph and the bundled timetable (Robolectric). */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class AppViewModelTest {
    private val app: Application = ApplicationProvider.getApplicationContext()

    /** Runs the main thread until [done], as Android would between frames. */
    private fun runMainUntil(done: () -> Boolean) {
        val until = System.currentTimeMillis() + 10_000
        while (!done() && System.currentTimeMillis() < until) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        assertTrue(done(), "timed out")
    }

    private fun viewModel(): AppViewModel {
        runBlocking { app.graph.start() }
        return AppViewModel(app, SavedStateHandle())
    }

    /** No telemetry in v1: a route on screen records nothing and starts no route-count state. */
    @Test
    fun aRouteOnScreenCountsNothingInV1() {
        val vm = viewModel()
        runMainUntil { vm.main.value?.route != null }
        assertNull(app.graph.telemetry)
        assertFalse(File(app.filesDir, "datastore/telemetry.json").exists())
    }

    @Test
    fun aClockOrZoneChangeRecomputesTheVisibleScreen() {
        val vm = viewModel()
        runMainUntil { vm.main.value != null }
        val before = vm.clockTick.value
        // SystemEventsReceiver on TIME_SET / TIMEZONE_CHANGED.
        app.graph.onClockChanged()
        runMainUntil { vm.clockTick.value != before }
        assertNotEquals(before, vm.clockTick.value)
    }

    /** Live boats is on the main screen, so a shared boat's link clears what is over it. */
    @Test
    fun aSharedBoatsLinkShowsLiveBoats() {
        val vm = viewModel()
        val pair =
            app.graph.current.timetable.snapshot.value.terminals
                .first { it.destinations.isNotEmpty() }
        vm.nav.push(Screen.Timetable(pair.id, pair.destinations.first(), null))
        vm.showAdvisoryList(true)
        vm.showRoutePicker(RouteStop.To)
        val job = assertNotNull(vm.handleLink(Uri.parse("https://whenboat.app/boat/argo")))
        runMainUntil { job.isCompleted }
        assertEquals(listOf<Screen>(Screen.Main), vm.nav.stack.value)
        assertEquals(TAB_LIVE, vm.mainTab.value)
        assertEquals("argo", vm.soughtBoat.value?.slug)
        assertEquals("argo", vm.sharedLink.value?.boat)
        assertEquals(listOf<Any?>(false, null), listOf(vm.advisoryList.value, vm.routePicker.value))
        // What the link says stays until the rider leaves the tab.
        vm.selectTab(TAB_LIVE)
        assertEquals("argo", vm.sharedLink.value?.boat)
        vm.selectTab(TAB_NEXT)
        assertEquals(listOf<Any?>(null, null), listOf(vm.sharedLink.value, vm.soughtBoat.value))
    }

    /** The likely boats, the parking copy and the counts reach the full timetable as they do the main screen. */
    @Test
    fun theTimetableKnowsWhatTheMainScreenDoes() {
        File(app.filesDir, "datastore").mkdirs()
        File(app.filesDir, "datastore/parking.json").writeText(StoreJson.encodeToString(SavedParking.serializer(), savedLot))
        val vm = viewModel()
        val argo = LikelyBoat("2026-12-07", "T1720", "Argo")
        app.graph.boats.show(listOf(argo))
        runMainUntil {
            vm.rowFacts.value.run { parking?.doc != null && boats.isNotEmpty() }
        }
        val facts = vm.rowFacts.value.copy(busy = demoBusy(Demo.snapshot(), Demo.now))
        val inputs = TripDemo.inputs(Demo.now).with(facts)
        assertEquals(listOf(savedLot, facts.busy, listOf(argo)), listOf(inputs.parking, inputs.busy, inputs.boats.values.toList()))
    }

    @Test
    fun aBoardLinkForAPairTheTimetableDoesntServeChangesNothing() {
        val vm = viewModel()
        val snap = app.graph.current.timetable.snapshot.value
        val served = snap.terminals.first { it.destinations.isNotEmpty() }.let { BrowseRoute(it.id, it.destinations.first()) }
        val timetable = Screen.Timetable(served.from, served.to, null)
        vm.nav.push(timetable)
        val bogus: Job? = vm.handleLink(Uri.parse("whenboat://board?from=pier-41&to=${served.to}"))
        assertNotNull(bogus)
        runMainUntil { bogus.isCompleted }
        assertEquals(listOf(Screen.Main, timetable), vm.nav.stack.value, "the rider stays where they were")
        // A pair the timetable serves opens it on the main screen.
        val good = vm.handleLink(Uri.parse("whenboat://board?from=${served.from}&to=${served.to}"))!!
        runMainUntil { good.isCompleted }
        assertEquals(listOf<Screen>(Screen.Main), vm.nav.stack.value)
        runMainUntil {
            vm.main.value
                ?.route
                ?.from
                ?.id == served.from
        }
    }

    /** The alert's `On my way`: the answer with nothing over it, wherever the app was. */
    @Test
    fun onMyWayFromAnAlertOpensTheAnswer() {
        val vm = viewModel()
        val id = coverTheAnswer(vm)
        val parts = assertNotNull(DeepLink.sailingParts(id))
        vm.sheets.open(parts.from, parts.to, parts.date, id)
        runMainUntil { vm.sheets.state.value != null }
        vm.onMyWay(null, null)
        runMainUntil { vm.sheets.state.value == null }
        assertEquals(listOf<Screen>(Screen.Main), vm.nav.stack.value)
        assertAnswerUncovered(vm)
    }

    /** A route alert's tap: the way the rider already sees stays; another pair is shown in the way its next boat leaves. */
    @Test
    fun aRouteAlertOpensItsRouteEitherWay() {
        val vm = viewModel()
        val snap = app.graph.current.timetable.snapshot.value
        val served = snap.terminals.first { it.destinations.isNotEmpty() }.let { BrowseRoute(it.id, it.destinations.first()) }

        fun shown() =
            vm.main.value
                ?.route
                ?.let { BrowseRoute(it.from.id, it.to.id) }

        fun open(
            from: String,
            to: String,
        ) {
            val job = assertNotNull(vm.handleLink(Uri.parse(DeepLink.boardLink(from, to, eitherWay = true))))
            runMainUntil { job.isCompleted }
        }
        val direct = vm.handleLink(Uri.parse(DeepLink.boardLink(served.from, served.to)))!!
        runMainUntil { direct.isCompleted && shown() == served }
        vm.nav.push(Screen.Timetable(served.from, served.to, null))
        open(served.to, served.from)
        assertEquals(listOf<Screen>(Screen.Main), vm.nav.stack.value)
        assertEquals(served, shown())
        val other =
            snap.terminals
                .flatMap { t -> t.destinations.map { BrowseRoute(t.id, it) } }
                .firstOrNull { it != served && it != BrowseRoute(served.to, served.from) } ?: return
        val now = app.graph.current.now()

        fun next(way: BrowseRoute) =
            snap
                .board(way.from, way.to, DateWindow(addDays(snap.today(now), -1), 9), now)
                ?.sailings
                .orEmpty()
                .map { parseInstant(it.scheduledDeparture) }
                .filter { it > now }
                .minOrNull()
        val back = BrowseRoute(other.to, other.from)
        val expected = listOf(other, back).minByOrNull { next(it) ?: Instant.MAX }
        open(other.from, other.to)
        runMainUntil { shown().let { it == other || it == back } }
        if (next(other) != next(back)) assertEquals(expected, shown())
    }

    /** The app may have been open for minutes: the tapped notice's banner needs the newest list. */
    @Test
    fun aRouteAlertFetchesTheAdvisories() {
        withoutAService { asked ->
            val vm = viewModel()
            val pair = assertNotNull(defaultPair(app.graph.current.timetable.snapshot.value))
            // The screen asked a moment ago, before the notice.
            // Not `runBlocking`: the screen's own request may hold the list, and it needs this thread to finish.
            val first =
                app.graph.scope.launch {
                    app.graph.current.advisories
                        .refresh(force = true)
                }
            runMainUntil { first.isCompleted }
            asked.clear()
            assertNotNull(vm.handleLink(Uri.parse(DeepLink.boardLink(pair.from, pair.to, eitherWay = true))))
            runMainUntil { asked.any { it.endsWith("/alerts") } }
        }
    }

    /** Runs [test] with every request refused at once, and the paths it asked for. */
    private fun withoutAService(test: (asked: MutableList<String>) -> Unit) {
        val asked = CopyOnWriteArrayList<String>()
        val before = ProxySelector.getDefault()
        // A closed port refuses at once. The service's own address can hang until the timeout.
        val nowhere = Proxy(Proxy.Type.HTTP, InetSocketAddress(InetAddress.getLoopbackAddress(), 1))
        ProxySelector.setDefault(
            object : ProxySelector() {
                override fun select(uri: URI): List<Proxy> {
                    asked += uri.path
                    return listOf(nowhere)
                }

                override fun connectFailed(
                    uri: URI,
                    address: SocketAddress,
                    e: IOException,
                ) = Unit
            },
        )
        try {
            test(asked)
        } finally {
            ProxySelector.setDefault(before)
        }
    }

    /** The app on screen, of a rider who shares feature counts, before the store has answered about age. */
    private fun shownToASharer(): Job {
        runBlocking {
            app.graph.start()
            app.graph.live.settings
                .update { it.copy(sharing = SharingChoice(SharingChoice.Choice.Recommended, version = 1, offered = 1)) }
        }
        val vm = AppViewModel(app, SavedStateHandle())
        val visible = CoroutineScope(Dispatchers.Main).launch { vm.whileVisible() }
        runMainUntil {
            app.graph.live.timetable.failure.value != null
        }
        return visible
    }

    private fun answerAge(answer: AgeAnswer) {
        runBlocking { app.graph.age.ask { answer } }
        // Long enough for a count to be marked and sent, which is off the main thread.
        val until = System.currentTimeMillis() + 500
        while (System.currentTimeMillis() < until) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
    }

    /** The store's answer about age comes after the screen: the open counts then, once for the day and once for the month. */
    @Test
    fun anOpenCountsWhenTheStoreAnswers() =
        withoutAService { asked ->
            val visible = shownToASharer()
            assertEquals(0, asked.count { it == "/v1/sharing" }, "nothing before the answer")
            answerAge(AgeAnswer.Range(18, null))
            assertEquals(2, asked.count { it == "/v1/sharing" })
            visible.cancel()
        }

    @Test
    fun anOpenIsNotCountedOnceTheAppIsHidden() =
        withoutAService { asked ->
            shownToASharer().cancel()
            shadowOf(Looper.getMainLooper()).idle()
            answerAge(AgeAnswer.Range(18, null))
            assertEquals(0, asked.count { it == "/v1/sharing" }, "hidden before the answer")
        }

    @Test
    fun aTeensOpenIsNeverCounted() =
        withoutAService { asked ->
            val visible = shownToASharer()
            answerAge(AgeAnswer.Range(13, 17))
            assertEquals(0, asked.count { it == "/v1/sharing" })
            visible.cancel()
        }

    /** A tap that opens the app: the default pair stands in until the trip is read, and isn't the rider's route. */
    @Test
    fun aRouteAlertForTheDefaultPairOpensItInANewScreen() {
        fun trip(vm: AppViewModel) =
            vm.trips.choice.value
                ?.let { setOf(it.from, it.to) }
        val before = viewModel()
        val snap = app.graph.current.timetable.snapshot.value
        val alert = assertNotNull(defaultPair(snap))
        val alertEnds = setOf(alert.from, alert.to)
        val other =
            snap.terminals
                .flatMap { t -> t.destinations.map { BrowseRoute(t.id, it) } }
                .first { setOf(it.from, it.to) != alertEnds }
        before.setBrowse(other)
        val stored = app.graph.current.trips
        runMainUntil { trip(before) == setOf(other.from, other.to) && stored.decision.value != null }
        // No current decision either: with one, its trip stands in instead.
        runBlocking { stored.setDecision(null) }
        // The trip file is busy until the default pair is on screen, as when Android has just started the app.
        val held = CountDownLatch(1)
        val read = CountDownLatch(1)
        val reader =
            thread {
                runBlocking {
                    stored.update {
                        held.countDown()
                        read.await()
                        it
                    }
                }
            }
        held.await()
        val opened = AppViewModel(app, SavedStateHandle())
        val tap = assertNotNull(opened.handleLink(Uri.parse(DeepLink.boardLink(alert.from, alert.to, eitherWay = true))))
        runMainUntil {
            opened.main.value
                ?.route
                ?.let { setOf(it.from.id, it.to.id) } == alertEnds
        }
        shadowOf(Looper.getMainLooper()).idle()
        read.countDown()
        reader.join()
        runMainUntil { tap.isCompleted }
        runMainUntil { trip(opened) == alertEnds }
    }

    /** A plain tap on an alert: the timetable at the boat's row, over the answer. A sheet left open goes. */
    @Test
    fun anAlertsBoatOpensOverTheAnswer() {
        val vm = viewModel()
        val id = coverTheAnswer(vm)
        val parts = assertNotNull(DeepLink.sailingParts(id))
        vm.sheets.open(parts.from, parts.to, parts.date, id)
        val link = assertNotNull(vm.handleLink(Uri.parse("whenboat://sailing/${Uri.encode(id)}")))
        runMainUntil { link.isCompleted }
        assertEquals(listOf(Screen.Main, Screen.Timetable(parts.from, parts.to, parts.date, focus = id)), vm.nav.stack.value)
        assertNull(vm.sheets.state.value)
        assertAnswerUncovered(vm)
    }

    /** The panel left the alert's boat for the next one, or for one the rider picked: a tap on the alert brings it back. */
    @Test
    fun aTappedAlertsBoatIsBackInThePanel() {
        runBlocking {
            app.graph.setDemo(DemoConfig(fixedNow = parseInstant("2026-12-07T17:02:00-08:00")))
            app.graph.current.reminderStore
                .update { it.copy(reminders = listOf(Demo.reminder.copy(sounded = true))) }
        }
        val vm = viewModel()

        fun shows(boat: (String) -> Boolean) =
            runMainUntil {
                vm.main.value
                    ?.answer
                    ?.primary
                    ?.sailingId
                    ?.let(boat) == true
            }
        val alert = Demo.reminder.sailingId
        shows { it == alert }
        for (other in listOf(
            null,
            vm.main.value!!
                .rows
                .last { it.shows }
                .sailingId,
        )) {
            vm.showBoat(other)
            shows { it != alert }
            val link = assertNotNull(vm.handleLink(Uri.parse("whenboat://sailing/${Uri.encode(alert)}")))
            runMainUntil { link.isCompleted }
            shows { it == alert }
        }
    }

    /** The rider flipped to the way home, or picked a later boat. `On my way` on the alert shows the trip it starts. */
    @Test
    fun onMyWayFromAnAlertBringsItsBoatBack() {
        runBlocking {
            app.graph.setDemo(DemoConfig(fixedNow = parseInstant("2026-12-07T17:02:00-08:00")))
            app.graph.current.reminderStore
                .update { it.copy(reminders = listOf(Demo.reminder.copy(sounded = true))) }
        }
        val vm = viewModel()

        fun panel() = vm.main.value?.let { m -> Triple(m.route?.from?.id, m.route?.to?.id, m.answer?.primary?.sailingId) }
        val alerts = Triple<String?, String?, String?>(Demo.reminder.fromId, Demo.reminder.toId, Demo.reminder.sailingId)
        runMainUntil { panel() == alerts }
        val leaving =
            listOf<() -> Unit>(
                { vm.flipDirection() },
                { vm.showBoat(null) },
                {
                    vm.showBoat(
                        vm.main.value!!
                            .rows
                            .last { it.shows }
                            .sailingId,
                    )
                },
            )
        for (leave in leaving) {
            leave()
            runMainUntil { panel()?.third != null && panel()?.third != alerts.third }
            vm.onMyWay(app.graph.current.kind.key, Demo.reminder.key)
            runMainUntil { panel() == alerts }
        }
    }

    /** A notification for another trip's boat, while On my way runs: its timetable opens, and the answer stays on the trip. */
    @Test
    fun anotherTripsBoatLeavesARunningTripAlone() {
        runBlocking { app.graph.setDemo(DemoConfig(fixedNow = Demo.now)) }
        val vm = viewModel()

        fun route() =
            vm.main.value
                ?.route
                ?.let { BrowseRoute(it.from.id, it.to.id) }
        val trip = BrowseRoute(Demo.reminder.fromId, Demo.reminder.toId)
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        val start = LiveStart(trip.from, trip.to, Demo.reminder.sailingId, 15, 5)
        // In the graph's own scope: a store may be mid-write on this thread.
        val started = app.graph.scope.launch { assertTrue(app.graph.onTheWay.start(app.graph.current, start)) }
        runMainUntil { started.isCompleted }
        runMainUntil { route() == trip }
        val running = assertNotNull(app.graph.onTheWay.trip.value)

        val other =
            app.graph.current.timetable.snapshot.value
                .board(trip.to, trip.from, DateWindow("2026-12-07", 1), Demo.now)!!
                .sailings
                .last()
        val opened = assertNotNull(vm.handleLink(DeepLink.sailingLink(other.id)))
        runMainUntil { opened.isCompleted }
        assertEquals(
            Screen.Timetable(trip.to, trip.from, "2026-12-07", focus = other.id),
            vm.nav.stack.value
                .last(),
        )
        repeat(20) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        assertEquals(trip, route())
        assertEquals(running, app.graph.onTheWay.trip.value)
        // Kept as the pick, so it shows once the trip has ended.
        app.graph.scope.launch { app.graph.onTheWay.stop() }
        runMainUntil { route() == BrowseRoute(trip.to, trip.from) }
    }

    /** Opened from the tile on a day the timetable lacks: the sheet knows the boat from what its alert saved. */
    @Test
    fun aSheetStartsFromWhatItsAlertSaved() {
        val missing = "2027-01-20"
        val alert =
            Demo.reminder.copy(
                key = "sfbay|$missing|T0710|sf-ferry-building",
                serviceDate = missing,
                sailingId = "sfbay:$missing:T0710:sf-ferry-building:alameda-seaplane",
                scheduledDeparture = "${missing}T07:10:00-08:00",
                fireAt = parseInstant("${missing}T06:45:00-08:00").toEpochMilli(),
            )
        runBlocking {
            app.graph.setDemo(DemoConfig())
            app.graph.current.reminderStore
                .update { it.copy(reminders = listOf(alert)) }
        }
        val vm = viewModel()
        assertNotNull(vm.handleLink(Uri.parse("whenboat://remind?sailing=${Uri.encode(alert.sailingId)}")))
        runMainUntil { vm.sheets.state.value != null }
        assertEquals(
            alert.scheduledDeparture,
            vm.sheets.state.value
                ?.scheduledDeparture,
        )
    }

    /** Three days later the notice of Monday's cancelled 5:20 is gone, from the device too. */
    @Test
    fun aCancelledBoatsNoticeIsGoneDaysLater() {
        val monday =
            ReminderNotice(
                key = Demo.reminder.key,
                sailingId = Demo.reminder.sailingId,
                fromId = Demo.reminder.fromId,
                toId = Demo.reminder.toId,
                message = "The 5:20 PM ferry was cancelled, so its reminder was removed.",
                alternatives = listOf("sfbay:2026-12-07:T1805:sf-ferry-building:alameda-seaplane"),
                createdAt = parseInstant("2026-12-07T15:00:00-08:00").toEpochMilli(),
                departure = Demo.reminder.scheduledDeparture,
            )

        fun saved() =
            runBlocking {
                app.graph.current.reminderStore
                    .current()
                    .notices
            }

        fun openAt(now: String): AppViewModel {
            runBlocking {
                app.graph.setDemo(DemoConfig(fixedNow = parseInstant(now)))
                app.graph.current.reminderStore
                    .update { it.copy(notices = listOf(monday)) }
            }
            return viewModel()
        }
        val sameDay = openAt("2026-12-07T15:30:00-08:00")
        runMainUntil {
            sameDay.main.value
                ?.notices
                ?.singleOrNull()
                ?.message == monday.message
        }
        assertEquals(listOf(monday), saved())
        val thursday = openAt("2026-12-10T16:40:00-08:00")
        runMainUntil { saved().isEmpty() }
        runMainUntil { thursday.main.value?.answer != null }
        assertEquals(emptyList(), thursday.main.value?.notices)
    }

    /** A tap on the boat the panel already shows keeps it there: no pick, no reminder sheet, and the panel comes into view. */
    @Test
    fun aRowTapNeverOpensAReminder() {
        // 4:48 PM on a day the timetable covers, whatever the date of the run.
        runBlocking { app.graph.setDemo(DemoConfig()) }
        val vm = viewModel()
        runMainUntil {
            (
                vm.main.value
                    ?.rows
                    ?.size ?: 0
            ) > 1
        }
        val m = assertNotNull(vm.main.value)
        val route = assertNotNull(m.route)
        val shown = assertNotNull(m.answer?.primary).sailingId
        vm.onRow(route.from.id, route.to.id, shown)
        assertEquals(true, vm.panelAsked.value)
        assertEquals(null, vm.sheets.state.value)
        assertEquals(
            false,
            vm.main.value
                ?.answer
                ?.picked,
        )
        val later = m.rows.first { it.shows && it.sailingId != shown }.sailingId
        vm.onRow(route.from.id, route.to.id, later)
        runMainUntil {
            vm.main.value
                ?.answer
                ?.primary
                ?.sailingId == later
        }
        assertEquals(null, vm.sheets.state.value)
    }

    /** Settings, with a timetable, the route picker and the notices list open. Returns a boat of today. */
    private fun coverTheAnswer(vm: AppViewModel): String {
        val today =
            app.graph.live.timetable.snapshot.value
                .today(app.graph.live.now())
        vm.nav.push(Screen.Timetable("sf-ferry-building", "alameda-seaplane", null))
        vm.selectTab(TAB_SETTINGS)
        vm.showRoutePicker(RouteStop.To)
        vm.showAdvisoryList(true)
        return "sfbay:$today:T1:sf-ferry-building:alameda-seaplane"
    }

    private fun assertAnswerUncovered(vm: AppViewModel) {
        assertEquals(TAB_NEXT, vm.mainTab.value)
        assertEquals(null, vm.routePicker.value, "the route picker")
        assertFalse(vm.advisoryList.value, "the notices list")
    }

    /**
     * A boat offered in a notice can be tapped before the screen's settings
     * flow has emitted: the sheet's minutes still come from the stored time
     * (30 + 7 here), never the defaults (10 + 5).
     */
    @Test
    fun anOfferedBoatOnAColdStartFillsTheSheetFromTheStoredTime() {
        runBlocking {
            app.graph.start()
            app.graph.live.settings
                .update { Demo.trip("sf-ferry-building", "alameda-seaplane", 30).copy(bufferMinutes = 7) }
        }
        val vm = AppViewModel(app, SavedStateHandle())
        val today =
            app.graph.live.timetable.snapshot.value
                .today(app.graph.live.now())
        val id = "sfbay:$today:T1:sf-ferry-building:alameda-seaplane"
        vm.openSailing(id)
        runMainUntil { vm.sheets.state.value != null }
        val sheet = assertNotNull(vm.sheets.state.value)
        val shown =
            assertIs<Screen.Timetable>(
                vm.nav.stack.value
                    .last(),
            )
        assertEquals(id, shown.focus)
        assertEquals(30 to 7, sheet.accessMinutes to sheet.marginMinutes)
    }
}
