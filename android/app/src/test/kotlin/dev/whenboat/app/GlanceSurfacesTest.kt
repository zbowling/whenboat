package dev.whenboat.app

import android.Manifest
import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import android.net.Uri
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.SyncOutcome
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.data.TimetableSource
import dev.whenboat.app.data.WireJson
import dev.whenboat.app.reminders.AndroidReminderPoster
import dev.whenboat.app.reminders.Channels
import dev.whenboat.app.reminders.InMemoryReminderStore
import dev.whenboat.app.reminders.LiveUpdate
import dev.whenboat.app.reminders.ReminderManager
import dev.whenboat.app.reminders.ReminderState
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.SettingsStore
import dev.whenboat.app.shortcuts.Shortcuts
import dev.whenboat.app.ui.DeepLink
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.tileUiState
import dev.whenboat.app.ui.withDirection
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Direction
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.RealtimeDoc
import dev.whenboat.core.model.RealtimeStatus
import dev.whenboat.core.model.RealtimeStop
import dev.whenboat.core.model.RealtimeTrip
import dev.whenboat.core.model.RealtimeTripStatus
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.After
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.xmlpull.v1.XmlPullParser
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * App shortcuts, the Quick Settings tile and the live countdown (docs/design/surfaces.md, "Android extras").
 *
 * A plain [Application]: WhenBoatApplication starts the graph in the
 * background, and its startup ends in a countdown refresh for the live profile
 * (no reminders), which cancels whatever countdown a test has just posted.
 * Robolectric keeps posted notifications in one static map per sandbox, so a
 * startup left running by an *earlier* test class could do the same here
 * (Linux CI's NoSuchElementException); TestWhenBoatApplication ends each
 * test's startup before the next test begins.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], application = Application::class)
class GlanceSurfacesTest {
    @get:Rule val tmp = TemporaryFolder()

    private val app: Application = ApplicationProvider.getApplicationContext()
    private val snap = Demo.snapshot()
    private val tz = "America/Los_Angeles"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    @After
    fun tearDown() = scope.cancel()

    private fun at(iso: String) = parseInstant(iso)

    private fun inputs(
        reminders: List<dev.whenboat.app.reminders.ArmedReminder> = emptyList(),
        settings: AppSettings = Demo.settings,
        now: Instant = Demo.now,
        clock: ClockFormat = ClockFormat.H12,
    ) = UiInputs(snap, settings, reminders, now, tz, clock)

    // ---- Quick Settings tile ----

    @Test
    fun tileShowsTheGlanceTextSplitLikeTheDesign() {
        val t = tileUiState(inputs())
        assertEquals("Leave 5:00", t.label)
        assertEquals("5:20 ferry", t.subtitle)
        // Heard, each time has its day period (the visible text stays compact).
        assertEquals("Leave 5:00 PM. 5:20 PM ferry to Alameda Seaplane. Demo timetable", t.description)
        assertEquals(Demo.reminder.sailingId, t.sailingId)
        assertFalse(t.armed)
        assertNull(t.reminderAt)
        assertTrue(t.demo)
        assertEquals("Leave 17:00", tileUiState(inputs(clock = ClockFormat.H24)).label)
    }

    @Test
    fun tileIsActiveOnlyWhileAnAlertIsSetForItsSailing() {
        val armed = tileUiState(inputs(reminders = listOf(Demo.reminder)))
        assertTrue(armed.armed)
        assertEquals("5:00 PM", armed.reminderAt)
        // An alert for another sailing doesn't light the tile.
        val other = Demo.reminder.copy(sailingId = "sfbay:2026-12-07:T1805:sf-ferry-building:alameda-seaplane")
        assertFalse(tileUiState(inputs(reminders = listOf(other))).armed)
    }

    @Test
    fun tileWithoutACommuteOrABoatSaysSoAndOpensTheApp() {
        val none = tileUiState(inputs(settings = AppSettings()))
        assertEquals("Set up your commute", none.label)
        assertNull(none.sailingId)
        val late = tileUiState(inputs(now = at("2026-12-07T23:30:00-08:00")))
        assertNull(late.sailingId)
        assertFalse(late.armed)
    }

    // ---- App shortcuts ----

    @Test
    fun shortcutLinksParseOnlyOnTheInternalScheme() {
        assertEquals(DeepLink.Commute(Direction.Evening), DeepLink.parse(Uri.parse("whenboat://commute/evening")))
        assertEquals(DeepLink.Commute(Direction.Morning), DeepLink.parse(Uri.parse("whenboat://commute/morning")))
        assertEquals(DeepLink.Remind(null), DeepLink.parse(Uri.parse("whenboat://remind")))
        val id = Demo.reminder.sailingId
        assertEquals(DeepLink.Remind(id), DeepLink.parse(Uri.parse("whenboat://remind?sailing=${Uri.encode(id)}")))
        assertNull(DeepLink.parse(Uri.parse("whenboat://commute/noon")))
        assertNull(DeepLink.parse(Uri.parse("https://whenboat.com/commute/evening")))
        assertNull(DeepLink.parse(Uri.parse("https://whenboat.com/remind")))
    }

    @Test
    fun assistantFeatureNamesMapToTheShortcutLinks() {
        assertEquals(Uri.parse("whenboat://commute/evening"), Shortcuts.linkForFeature(app, "evening"))
        assertEquals(Uri.parse("whenboat://commute/evening"), Shortcuts.linkForFeature(app, "Evening commute"))
        assertEquals(Uri.parse("whenboat://commute/morning"), Shortcuts.linkForFeature(app, " morning COMMUTE "))
        assertEquals(Uri.parse("whenboat://remind"), Shortcuts.linkForFeature(app, "Remind me for the next boat"))
        assertEquals(Uri.parse("whenboat://remind"), Shortcuts.linkForFeature(app, "remind_next"))
        assertNull(Shortcuts.linkForFeature(app, "order a pizza"))
    }

    @Test
    fun commuteShortcutsFlipLikeTheButton() {
        // Monday 16:48: the evening window. "Evening commute" leaves it automatic.
        val evening = withDirection(Demo.settings, tz, Direction.Evening, Demo.now)
        assertEquals(emptyMap(), evening.overrides)
        assertEquals("EVENING · AUTOMATIC", mainUiState(inputs(settings = evening), null).caption)
        // "Morning commute" flips until the next window end, exactly like the flip button.
        val morning = withDirection(Demo.settings, tz, Direction.Morning, Demo.now)
        assertEquals("MORNING · UNTIL 7:30", mainUiState(inputs(settings = morning), null).caption)
        // Asking for the automatic direction again clears the flip.
        assertEquals(emptyMap(), withDirection(morning, tz, Direction.Evening, Demo.now).overrides)
        // No commute: nothing to change (the app opens the commute setup instead).
        assertEquals(AppSettings(), withDirection(AppSettings(), tz, Direction.Evening, Demo.now))
    }

    @Test
    fun staticShortcutsTargetThisAppAndCarryAssistantNames() {
        val ids = mutableListOf<String>()
        val packages = mutableSetOf<String>()
        val bindings = mutableMapOf<String, Int>()
        var current: String? = null
        val ns = "http://schemas.android.com/apk/res/android"
        val xml = app.resources.getXml(R.xml.shortcuts)
        while (xml.next() != XmlPullParser.END_DOCUMENT) {
            if (xml.eventType != XmlPullParser.START_TAG) continue
            when (xml.name) {
                "shortcut" -> current = xml.getAttributeValue(ns, "shortcutId").also { ids += it }
                "intent" -> packages += xml.getAttributeValue(ns, "targetPackage")
                "parameter-binding" -> bindings[current!!] = xml.getAttributeResourceValue(ns, "value", 0)
            }
        }
        assertEquals(listOf(Shortcuts.EVENING, Shortcuts.MORNING, Shortcuts.REMIND_NEXT), ids)
        // Resources can't use manifest placeholders: this catches an application id change.
        assertEquals(setOf(BuildConfig.APPLICATION_ID), packages)
        assertEquals(
            mapOf(
                Shortcuts.EVENING to R.array.shortcut_evening_names,
                Shortcuts.MORNING to R.array.shortcut_morning_names,
                Shortcuts.REMIND_NEXT to R.array.shortcut_remind_names,
            ),
            bindings,
        )
    }

    // ---- Live countdown ----

    @Test
    fun countdownStartsThreeHoursOutForTheSoonestAlertOnly() {
        val r520 = Demo.reminder // leave 17:00
        val r700 = Demo.reminder.copy(key = "k700", sailingId = "s700", fireAt = at("2026-12-07T18:40:00-08:00").toEpochMilli())
        assertEquals(LiveUpdate.Plan(r520, null), LiveUpdate.plan(listOf(r700, r520), Demo.now))
        // Morning alert set the evening before: nothing yet, look again at 03:50.
        val r710 = Demo.reminder.copy(key = "k710", fireAt = at("2026-12-08T06:50:00-08:00").toEpochMilli())
        assertEquals(LiveUpdate.Plan(null, at("2026-12-08T03:50:00-08:00")), LiveUpdate.plan(listOf(r710), Demo.now))
        // At leave-by the horn takes over; a later alert inside its window is next.
        assertEquals(LiveUpdate.Plan(r700, null), LiveUpdate.plan(listOf(r520, r700), at("2026-12-07T17:00:00-08:00")))
        assertEquals(LiveUpdate.Plan(null, null), LiveUpdate.plan(emptyList(), Demo.now))
    }

    @Test
    fun countdownIsOneOngoingNotificationThatTheHornReplaces() =
        runBlocking {
            shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
            val store = InMemoryReminderStore(ReminderState(reminders = listOf(Demo.reminder)))
            val profile = profile(store)
            // The demo clock is pinned at 16:48; the device clock reads 09:00 UTC on another day.
            val device = at("2026-12-05T09:00:00Z")
            val wall = { i: Instant -> device.plus(Duration.between(Demo.now, i)) }

            LiveUpdate.refresh(app, profile, ClockFormat.H12, wall)
            val nm = app.getSystemService(NotificationManager::class.java)
            val n = nm.activeNotifications.single().notification
            assertEquals(Channels.COUNTDOWN, n.channelId)
            assertEquals("Leave by 5:00 · 5:20 ferry", n.extras.getString(Notification.EXTRA_TITLE))
            assertEquals("San Francisco → Alameda Seaplane", n.extras.getCharSequence(Notification.EXTRA_TEXT).toString())
            assertEquals("Demo timetable", n.extras.getCharSequence(Notification.EXTRA_SUB_TEXT).toString())
            assertTrue(n.flags and Notification.FLAG_ONGOING_EVENT != 0)
            // A leave time isn't private: shown in full on a Lock Screen that hides sensitive content.
            assertEquals(Notification.VISIBILITY_PUBLIC, n.visibility)
            // A system chronometer counting down to leave-by: 12 minutes on the device clock.
            assertTrue(n.extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER))
            assertTrue(n.extras.getBoolean(Notification.EXTRA_CHRONOMETER_COUNT_DOWN))
            assertEquals(device.plus(Duration.ofMinutes(12)).toEpochMilli(), n.`when`)
            // Ends by itself at departure, 32 minutes after 16:48.
            assertEquals(Duration.ofMinutes(32).toMillis(), n.timeoutAfter)
            assertTrue(n.extras.getBoolean("android.requestPromotedOngoing"))
            assertEquals("android.app.Notification\$ProgressStyle", n.extras.getString(Notification.EXTRA_TEMPLATE))
            assertEquals(Demo.reminder.key.hashCode(), nm.activeNotifications.single().id)

            // Refreshing again updates in place: still one.
            LiveUpdate.refresh(app, profile, ClockFormat.H12, wall)
            assertEquals(1, nm.activeNotifications.size)

            // At leave-by the horn alert takes the countdown's place (same id, without the countdown's tag)...
            // Delivered late, at 17:12, it says 17:12: never the planned 17:00, which would pass for on time.
            val delivered = at("2026-12-07T17:12:00-08:00")
            AndroidReminderPoster(app).postLeave(Demo.reminder, Demo.reminder.title, Demo.reminder.body, delivered)
            store.update { ReminderState() }
            LiveUpdate.refresh(app, profile, ClockFormat.H12, wall)
            // ...and a refresh afterwards never removes the alert.
            val alert = nm.activeNotifications.single()
            assertEquals(Channels.LEAVE_HORN, alert.notification.channelId)
            assertEquals("Time to leave for the ferry", alert.notification.extras.getString(Notification.EXTRA_TITLE))
            assertEquals(delivered.toEpochMilli(), alert.notification.`when`)
        }

    /** The countdown says exactly what glance/cases.json `live` pins, for an alert armed on that sailing with its minutes. */
    @Test
    fun countdownTextIsTheLiveFixtureLine() {
        val cases = WireJson.parseToJsonElement(TestFixtures.text("glance/cases.json")).jsonObject["live"]!!.jsonArray
        assertTrue(cases.isNotEmpty())
        for (c in cases.map { it.jsonObject }) {
            val board = WireJson.decodeFromJsonElement(DepartureBoard.serializer(), c["board"]!!)
            val plan = c["plan"]!!.jsonObject
            val minutes = plan["accessMinutes"]!!.jsonPrimitive.int + plan["marginMinutes"]!!.jsonPrimitive.int
            val s = board.sailings.first { it.id == c["sailingId"]!!.jsonPrimitive.content }
            val departs = at(s.scheduledDeparture)
            val armed =
                Demo.reminder.copy(
                    key = "${board.region}|${s.serviceDate}|${s.tripId}|${board.from.id}",
                    serviceDate = s.serviceDate,
                    tripId = s.tripId,
                    sailingId = s.id,
                    scheduledDeparture = s.scheduledDeparture,
                    fireAt = departs.minus(Duration.ofMinutes(minutes.toLong())).toEpochMilli(),
                    accessMinutes = plan["accessMinutes"]!!.jsonPrimitive.int,
                    marginMinutes = plan["marginMinutes"]!!.jsonPrimitive.int,
                    timeZone = board.timeZone,
                )
            val expect = c["expect"]!!.jsonObject
            for ((clock, h) in listOf(ClockFormat.H12 to "h12", ClockFormat.H24 to "h24")) {
                val text = LiveUpdate.text(armed, board, at(c["now"]!!.jsonPrimitive.content), clock)
                val id = c["id"]!!.jsonPrimitive.content
                assertEquals(expect[h]!!.jsonObject["line"]!!.jsonPrimitive.content, text.title, "$id $h line")
                assertEquals(expect[h]!!.jsonObject["route"]!!.jsonPrimitive.content, text.route, "$id $h route")
                assertEquals(at(expect["leaveBy"]!!.jsonPrimitive.content), text.leaveBy, "$id $h leave-by")
            }
        }
    }

    @Test
    fun aCountdownCleanupWorkingFromAStaleListNeverRemovesTheLeaveAlert() =
        runBlocking {
            shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
            val store = InMemoryReminderStore(ReminderState(reminders = listOf(Demo.reminder)))
            val profile = profile(store)
            LiveUpdate.refresh(app, profile, ClockFormat.H12) { it }
            val nm = app.getSystemService(NotificationManager::class.java)
            // NotificationManager queues posts: just after the alert is posted, the list can still show the countdown.
            val stale = nm.activeNotifications.toList()
            assertEquals(Channels.COUNTDOWN, stale.single().notification.channelId)
            AndroidReminderPoster(app).postLeave(Demo.reminder, Demo.reminder.title, Demo.reminder.body, Demo.now)
            store.update { ReminderState() }
            LiveUpdate.removeCountdowns(nm, stale, keep = null)
            val alert = nm.activeNotifications.single()
            assertEquals(Channels.LEAVE_HORN, alert.notification.channelId)
            assertEquals(Demo.reminder.key.hashCode(), alert.id)
        }

    /**
     * A new timetable renamed the trip after its alert sounded (ReminderManager's re-key): the
     * alert still showing opens the renamed sailing, silently, and a later notice replaces it.
     */
    @Test
    fun aRenamedTripsAlertOpensTheRenamedSailingAndItsNoticeStillReplacesIt() {
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        val nm = app.getSystemService(NotificationManager::class.java)
        nm.cancelAll()
        val poster = AndroidReminderPoster(app)
        val delivered = at("2026-12-07T17:01:00-08:00")
        poster.postLeave(Demo.reminder, Demo.reminder.title, Demo.reminder.body, delivered)
        val renamedId = "sfbay:2026-12-07:T1720N:sf-ferry-building:alameda-seaplane"
        val renamed = Demo.reminder.copy(key = "sfbay|2026-12-07|T1720N|sf-ferry-building", tripId = "T1720N", sailingId = renamedId)
        // The re-key keeps the id the alert was posted under.
        assertEquals(Demo.reminder.key.hashCode(), renamed.notificationId)

        poster.retarget(renamed)
        val alert = nm.activeNotifications.single()
        assertEquals(Demo.reminder.key.hashCode(), alert.id)
        assertEquals("Time to leave for the ferry", alert.notification.extras.getString(Notification.EXTRA_TITLE))
        assertEquals(
            Demo.reminder.body,
            alert.notification.extras
                .getCharSequence(Notification.EXTRA_TEXT)
                .toString(),
        )
        assertEquals(Channels.LEAVE_HORN, alert.notification.channelId)
        // Still says when it arrived, and the update never sounds the horn again.
        assertEquals(delivered.toEpochMilli(), alert.notification.`when`)
        assertTrue(alert.notification.flags and Notification.FLAG_ONLY_ALERT_ONCE != 0)
        assertEquals(
            Uri.parse("whenboat://sailing/${Uri.encode(renamedId)}"),
            shadowOf(alert.notification.contentIntent).savedIntent.data,
        )

        // The renamed sailing is cancelled: its notice takes the alert's place, never beside it.
        poster.postNotice(renamed, "The 5:20 PM ferry was cancelled, so its reminder was removed.")
        val notice = nm.activeNotifications.single()
        assertEquals(Channels.LEAVE_QUIET, notice.notification.channelId)
        assertEquals(
            "The 5:20 PM ferry was cancelled, so its reminder was removed.",
            notice.notification.extras
                .getCharSequence(Notification.EXTRA_TEXT)
                .toString(),
        )

        // An alert the rider dismissed isn't brought back.
        nm.cancelAll()
        poster.retarget(renamed)
        assertTrue(nm.activeNotifications.isEmpty())
    }

    @Test
    fun theTilesStateSaysHowTheAlertWillArrive() {
        val armed = listOf(Demo.reminder)
        assertEquals("Reminder set for 5:00 PM", tileUiState(inputs(reminders = armed)).stateDescription)
        assertEquals(
            "Reminder set for about 5:00 PM",
            tileUiState(inputs(reminders = listOf(Demo.reminder.copy(exact = false)))).stateDescription,
        )
        assertEquals(
            "Reminder set for 5:00 PM, but notifications are off",
            tileUiState(
                inputs(reminders = armed).copy(
                    silencedSounds =
                        dev.whenboat.core.engine.ReminderSound.entries
                            .toSet(),
                ),
            ).stateDescription,
        )
        assertNull(tileUiState(inputs()).stateDescription)
    }

    @Test
    fun removingTheAlertEndsTheCountdown() =
        runBlocking {
            shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
            val store = InMemoryReminderStore(ReminderState(reminders = listOf(Demo.reminder)))
            val profile = profile(store)
            LiveUpdate.refresh(app, profile, ClockFormat.H24) { it }
            val nm = app.getSystemService(NotificationManager::class.java)
            assertEquals(
                "Leave by 17:00 · 17:20 ferry",
                nm.activeNotifications
                    .single()
                    .notification.extras
                    .getString(Notification.EXTRA_TITLE),
            )
            store.update { ReminderState() }
            LiveUpdate.refresh(app, profile, ClockFormat.H24) { it }
            assertEquals(0, nm.activeNotifications.size)
        }

    /**
     * The countdown is the per-sailing line the `live` fixtures pin, read from
     * the cached data: a fresh 5:17 estimate brings it to 4:57 even while the
     * stored alert still says 5:00 (reconcile hasn't moved it, or AlarmManager
     * refused). Once the alert has moved to 4:57 it never runs later than the
     * alert: the estimate clearing leaves 4:57, as the alert stays at 4:57.
     */
    @Test
    fun countdownFollowsTheCachedEstimateButNeverRunsLaterThanTheAlert() =
        runBlocking {
            shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
            val nm = app.getSystemService(NotificationManager::class.java)
            val observed = "2026-12-07T16:45:00-08:00"
            val early =
                snap.copy(
                    realtime =
                        RealtimeDoc(
                            1,
                            "sfbay",
                            RealtimeStatus.Fresh,
                            observed,
                            observed,
                            listOf(
                                RealtimeTrip(
                                    "2026-12-07",
                                    "T1720",
                                    RealtimeTripStatus.Scheduled,
                                    observed,
                                    listOf(RealtimeStop("sf-ferry-building", "2026-12-07T17:17:00-08:00", false)),
                                ),
                            ),
                            emptyList(),
                        ),
                )

            fun shown(): Notification = nm.activeNotifications.single().notification

            // 16:48, alert stored at 5:00, a fresh 5:17 estimate cached.
            LiveUpdate.refresh(
                app,
                profile(InMemoryReminderStore(ReminderState(reminders = listOf(Demo.reminder))), early),
                ClockFormat.H12,
            ) { it }
            assertEquals("Leave by 4:57 · 5:20 ferry", shown().extras.getString(Notification.EXTRA_TITLE))
            assertEquals(at("2026-12-07T16:57:00-08:00").toEpochMilli(), shown().`when`)

            // The alert moved to 4:57; then the estimate cleared: still 4:57, never back to 5:00.
            val moved = Demo.reminder.copy(fireAt = at("2026-12-07T16:57:00-08:00").toEpochMilli())
            LiveUpdate.refresh(app, profile(InMemoryReminderStore(ReminderState(reminders = listOf(moved))), snap), ClockFormat.H24) { it }
            assertEquals("Leave by 16:57 · 17:20 ferry", shown().extras.getString(Notification.EXTRA_TITLE))
            assertEquals("San Francisco → Alameda Seaplane", shown().extras.getCharSequence(Notification.EXTRA_TEXT).toString())
            assertEquals(at("2026-12-07T16:57:00-08:00").toEpochMilli(), shown().`when`)

            // Data that no longer lists the sailing (missing data, not a cancellation): the stored alert.
            val none = snap.copy(days = emptyMap())
            LiveUpdate.refresh(app, profile(InMemoryReminderStore(ReminderState(reminders = listOf(moved))), none), ClockFormat.H12) { it }
            assertEquals("Leave by 4:57 · 5:20 ferry", shown().extras.getString(Notification.EXTRA_TITLE))
        }

    @Test
    fun noCountdownWithoutNotificationPermission() =
        runBlocking {
            shadowOf(app).denyPermissions(Manifest.permission.POST_NOTIFICATIONS)
            val profile = profile(InMemoryReminderStore(ReminderState(reminders = listOf(Demo.reminder))))
            LiveUpdate.refresh(app, profile, ClockFormat.H12) { it }
            assertEquals(0, app.getSystemService(NotificationManager::class.java).activeNotifications.size)
        }

    private fun profile(
        store: InMemoryReminderStore,
        snapshot: TimetableSnapshot = snap,
    ): Profile {
        val clock = Clock.fixed(Demo.now, ZoneOffset.UTC)
        return Profile(
            kind = ProfileKind.Demo,
            timetable = StaticSource(snapshot),
            settings = SettingsStore.create(tmp.newFile("settings.json").also { it.delete() }, scope),
            reminderStore = store,
            reminders = ReminderManager(store, FakeAlarmScheduler(), FakeGate(), RecordingPoster(), clock),
            clock = clock,
        )
    }

    private class StaticSource(
        value: TimetableSnapshot,
    ) : TimetableSource {
        override val snapshot: StateFlow<TimetableSnapshot> = MutableStateFlow(value)

        override suspend fun sync() = SyncOutcome.NotApplicable

        override suspend fun refreshRealtime() = false

        override fun realtimePollSeconds(): Long? = null

        override suspend fun clear() = Unit
    }
}
