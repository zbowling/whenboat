package dev.whenboat.app

import android.app.Notification
import android.content.Context
import android.graphics.Color
import android.view.View
import android.widget.FrameLayout
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.unit.dp
import androidx.core.app.NotificationCompat
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.AccessibilityAudit.Finding
import dev.whenboat.app.AccessibilityAudit.Look
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.reminders.ArmOutcome
import dev.whenboat.app.reminders.ChannelState
import dev.whenboat.app.reminders.Channels
import dev.whenboat.app.reminders.LiveNotification
import dev.whenboat.app.reminders.LiveUpdate
import dev.whenboat.app.settings.AccessMode
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.TripSeed
import dev.whenboat.app.trips.TripEnds
import dev.whenboat.app.ui.AdvisoryActions
import dev.whenboat.app.ui.AdvisoryListContent
import dev.whenboat.app.ui.ArriveByContent
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.CommuteEditor
import dev.whenboat.app.ui.EndsSheetActions
import dev.whenboat.app.ui.ExampleAlert
import dev.whenboat.app.ui.FerriesUi
import dev.whenboat.app.ui.LeavingFromContent
import dev.whenboat.app.ui.LicensesDialog
import dev.whenboat.app.ui.LiveOffer
import dev.whenboat.app.ui.LocationSection
import dev.whenboat.app.ui.LocationUi
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.PickReason
import dev.whenboat.app.ui.ReminderDelivery
import dev.whenboat.app.ui.ReminderSheetContent
import dev.whenboat.app.ui.SettingsActions
import dev.whenboat.app.ui.SettingsScreen
import dev.whenboat.app.ui.SetupActions
import dev.whenboat.app.ui.SetupUi
import dev.whenboat.app.ui.SharingScreen
import dev.whenboat.app.ui.SheetState
import dev.whenboat.app.ui.SheetView
import dev.whenboat.app.ui.TerminalChoice
import dev.whenboat.app.ui.TimetableScreen
import dev.whenboat.app.ui.TimingSection
import dev.whenboat.app.ui.TripMemoryScreen
import dev.whenboat.app.ui.TripRowUi
import dev.whenboat.app.ui.TripSettingsUi
import dev.whenboat.app.ui.TripSetupScreen
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.WelcomeActions
import dev.whenboat.app.ui.WelcomeScreens
import dev.whenboat.app.ui.ferryRow
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.app.ui.widgetUiState
import dev.whenboat.app.widget.WidgetUpdater
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.LiveFollow
import dev.whenboat.core.engine.LiveMemory
import dev.whenboat.core.engine.LiveSettings
import dev.whenboat.core.engine.LiveStatus
import dev.whenboat.core.engine.LiveTrip
import dev.whenboat.core.engine.LiveVariant
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.RoutePair
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.WelcomeOffer
import dev.whenboat.core.engine.WelcomeStep
import dev.whenboat.core.engine.liveContent
import dev.whenboat.core.engine.parseInstant
import org.junit.AfterClass
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowSystem
import java.io.File
import java.time.Duration
import java.time.Instant
import kotlin.test.assertTrue

/**
 * The Android accessibility audit, WhenBoat: every screen the audit
 * covers, in light and dark at default and 200 % text, through
 * [AccessibilityAudit] (ATF + semantics + pixel contrast). The known failures
 * are the baseline in `src/test/a11y/whenboat.txt`; each has an id and a
 * suggested fix in docs/testing.md, "Accessibility audit (Android)". Woodstock's
 * screens: `WoodstockAccessibilityAuditTest`.
 *
 * The window is tall (1900 dp) so a screen at 200 % text is judged whole: ATF
 * and the pixels see only what is in the window.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h1900dp-xxhdpi")
class AccessibilityAuditTest {
    @get:Rule val compose = createComposeRule()

    private val tz = "America/Los_Angeles"
    private val sfToAlameda = BrowseRoute("sf-ferry-building", "alameda-seaplane")

    private fun at(t: String) = parseInstant("2026-12-07T$t-08:00")

    private fun inputs(
        now: Instant = Demo.now,
        settings: AppSettings = Demo.settings,
        config: DemoConfig = DemoConfig(),
        reminders: Boolean = false,
    ) = UiInputs(Demo.snapshot(config), settings, if (reminders) listOf(Demo.reminder) else emptyList(), now, tz, ClockFormat.H12)

    /**
     * The main screen's own rules (motion-accessibility.md, "Screen readers";
     * track-continuum.md §6): the rail speaks through its elements, so its
     * resting label and caption are never stops of their own; there is no
     * progress semantics, the answer is one stop that is never a live region,
     * and at 200 % text it comes before the route.
     */
    private fun mainRules(state: MainUiState): (Look) -> List<Finding> =
        { look ->
            val out = mutableListOf<Finding>()
            val screen = "rules"
            val nodes = AccessibilityAudit.depthFirst(compose.onRoot().fetchSemanticsNode())
            val texts =
                nodes.filter { SemanticsProperties.HideFromAccessibility !in it.config }.flatMap { n ->
                    n.config
                        .getOrNull(SemanticsProperties.Text)
                        .orEmpty()
                        .map { it.text }
                }
            texts.filter { "likely boarding" in it }.forEach {
                out +=
                    Finding(screen, look.name, "RULE Track words exposed", "\"$it\"", "a stop TalkBack reads")
            }
            val spoken = if (look.fontScale >= 2f) state.panelFirstSpoken else state.panelSpoken
            if (spoken.isNotEmpty()) {
                val panels =
                    nodes.filter { n ->
                        n.config
                            .getOrNull(SemanticsProperties.ContentDescription)
                            .orEmpty()
                            .any { it == spoken }
                    }
                if (panels.size !=
                    1
                ) {
                    out += Finding(screen, look.name, "RULE Answer is one stop", "\"${spoken.take(40)}\"", "${panels.size} nodes")
                }
                panels.filter { SemanticsProperties.LiveRegion in it.config }.forEach {
                    out += Finding(screen, look.name, "RULE Answer is a live region", "\"${spoken.take(40)}\"", "re-read every minute")
                }
                val route =
                    nodes.indexOfFirst {
                        it.config.getOrNull(SemanticsProperties.LiveRegion) == LiveRegionMode.Polite &&
                            "From " in
                            it.config
                                .getOrNull(SemanticsProperties.ContentDescription)
                                .orEmpty()
                                .joinToString()
                    }
                val panel = nodes.indexOfFirst { it in panels }
                if (look.fontScale >= 2f && route >= 0 && panel > route) {
                    out += Finding(screen, look.name, "RULE Answer first at large text", "\"${spoken.take(40)}\"", "after the route")
                }
            }
            out
        }

    private fun audit(
        screen: String,
        state: MainUiState,
    ) = baseline.check(
        screen,
        AccessibilityAudit.compose(compose, screen, extra = { l -> mainRules(state)(l).map { it.copy(screen = screen) } }) {
            MainScreen(state, syncing = false, reduceMotion = true, actions = MainActions())
        },
    )

    // ---- The harness itself: it must catch what it says it checks -------------------------------

    /** A grey caption on white and an action with no words: each is a finding, from ATF and from the audit's own checks. */
    @Test
    fun theAuditCatchesWhatItChecks() {
        val r =
            AccessibilityAudit.compose(compose, "self-test", looks = AccessibilityAudit.looks.take(1)) {
                Column(Modifier.fillMaxSize().background(androidx.compose.ui.graphics.Color.White).padding(24.dp)) {
                    Text(
                        "Faint words",
                        color =
                            androidx.compose.ui.graphics
                                .Color(0xFFBBBBBB),
                    )
                    Box(Modifier.size(24.dp).background(androidx.compose.ui.graphics.Color.Black).clickable(onClickLabel = "Tiny") {})
                    Box(
                        Modifier
                            .padding(top = 24.dp)
                            .size(56.dp)
                            .background(androidx.compose.ui.graphics.Color.Black)
                            .clickable {},
                    )
                }
            }
        val checks = r.findings.map { it.check }.toSet()
        assertTrue("PIX Text contrast" in checks, "$checks")
        assertTrue("ATF TextContrastCheck" in checks, "$checks")
        assertTrue("SEM Unlabelled action" in checks, "$checks")
        assertTrue("ATF SpeakableTextPresentCheck" in checks, "$checks")
        // The 24 dp box is not a finding: Compose widens a small pointer target to 48 dp when nothing overlaps it, and
        // TalkBack's bounds are that touch area (so ATF's TouchTargetSizeCheck passes, as it would on a device).
    }

    // ---- Main --------------------------------------------------------------------------------------

    /** Mon 4:48 PM, the evening commute, a reminder set for the 5:20: `Leave here in 12 min`. */
    @Test fun mainCommute() = audit("main-commute", mainUiState(inputs(reminders = true), null))

    /** 5:05 PM: the 5:20 is past its leave time (a plain row), the 6:05 is next. */
    @Test fun mainPastLeaveTime() = audit("main-past-leave", mainUiState(inputs(at("17:05:00")), null))

    /** 5:12 PM: the track's `5:20 likely boarding` (hidden; the panel says it). */
    @Test fun mainBoarding() = audit("main-boarding", mainUiState(inputs(at("17:12:00")), null))

    /** 5:30 PM, on the 5:20: `departed · arrives 5:45` above the rows. */
    @Test fun mainBoatYoureOn() = audit("main-boat-youre-on", mainUiState(inputs(at("17:30:00")), null))

    /** A cancelled 5:20: the word and the strike. */
    @Test fun mainCancelled() = audit("main-cancelled", mainUiState(inputs(config = DemoConfig(cancelledTrips = setOf("T1720"))), null))

    /** 8:30 PM: today's last boat, then tomorrow's with `tomorrow` under the time. */
    @Test fun mainLastBoat() = audit("main-last-boat", mainUiState(inputs(at("20:30:00")), sfToAlameda))

    /** 9:30 PM: no more boats today. */
    @Test fun mainNoMoreBoats() = audit("main-no-more-boats", mainUiState(inputs(at("21:30:00")), sfToAlameda))

    /** Saturday: no boats today, Monday's offered. */
    @Test fun mainNoBoatsToday() = audit("main-no-boats-today", mainUiState(inputs(parseInstant("2026-12-12T10:00:00-08:00")), null))

    /** An advisory banner over the answer. */
    @Test
    fun mainAdvisory() =
        audit(
            "main-advisory",
            mainUiState(
                UiInputs(Demo.snapshot(), Demo.settings, emptyList(), Demo.now, tz, ClockFormat.H12, advisories = Demo.advisories),
                null,
            ),
        )

    // Location on and off (the commute model, TripDemo).

    private val seeded = TripDemo.located.copy(seed = TripSeed(TripDemo.SEAPLANE, TripDemo.SF))

    /** Location on, at the Ferry Building's gate: the departure, not a leave time. */
    @Test fun mainAtTerminal() = audit("main-at-terminal", mainUiState(TripDemo.inputs(Demo.now, spot = TripDemo.atSf, hint = true), null))

    /** Location on, a walk away: the leave time from here, the band, the OSM attribution link. */
    @Test fun mainLocationOn() = audit("main-location-on", mainUiState(TripDemo.inputs(Demo.now, spot = TripDemo.downtown), null))

    /** Location refused: the usual trip, nothing about location. */
    @Test
    fun mainLocationOff() =
        audit(
            "main-location-off",
            mainUiState(TripDemo.inputs(at("07:00:00"), settings = seeded, spot = TripDemo.atSf, access = LocationAccess.Denied), null),
        )

    /** Location on, far from every terminal. */
    @Test
    fun mainFarAway() =
        audit("main-far-away", mainUiState(TripDemo.inputs(at("07:00:00"), settings = seeded, spot = TripDemo.farAway), null))

    /** 5:10 PM, 2.2 km away: `Can't walk to the 5:20 ferry in time`. */
    @Test
    fun mainCantMakeIt() {
        val on = Demo.settings.copy(estimateFromLocation = true)
        val located = HereDemo.located(UiInputs(Demo.snapshot(), on, emptyList(), at("17:10:00"), tz, ClockFormat.H12), HereDemo.far)
        audit("main-cant-make-it", mainUiState(located, null))
    }

    // Both ends of the trip (docs/design/arrive-by.md).

    /** Nothing set: the two blue lines. */
    @Test fun endsNothingSet() = audit("ends-nothing-set", EndsDemo.state(EndsDemo.inputs(TripEnds(), EndsDemo.untimed)))

    /** From a saved place, and a time that can be met. */
    @Test
    fun endsBothSet() =
        audit("ends-both-set", EndsDemo.state(EndsDemo.inputs(EndsDemo.by("19:00", EndsDemo.fromHome.copy(to = EndsDemo.toWork.to)))))

    /** A time no boat meets: the row says so with the soonest, over why on the panel. */
    @Test fun endsCannotBeMet() = audit("ends-cannot-be-met", EndsDemo.state(EndsDemo.inputs(EndsDemo.by("17:30"))))

    @Test
    fun leavingFromSheet() =
        baseline.check(
            "leaving-from",
            AccessibilityAudit.compose(compose, "leaving-from") {
                Column(Modifier.background(WB.colors.bg)) {
                    LeavingFromContent(EndsDemo.sheet(EndsDemo.inputs(EndsDemo.fromHome)), EndsSheetActions())
                }
            },
        )

    @Config(qualifiers = "w393dp-h2600dp-xxhdpi")
    @Test
    fun arriveBySheet() =
        baseline.check(
            "arrive-by",
            AccessibilityAudit.compose(compose, "arrive-by") {
                Column(Modifier.background(WB.colors.bg)) {
                    ArriveByContent(EndsDemo.sheet(EndsDemo.inputs(EndsDemo.by("17:30"))), EndsSheetActions())
                }
            },
        )

    // ---- Trip picker and setup ---------------------------------------------------------------------

    private val terminals =
        Demo.snapshot().let { snap -> snap.terminals.filter { it.destinations.isNotEmpty() }.map { TerminalChoice(it.id, it.name) } }

    private fun setup(
        screen: String,
        state: SetupUi,
    ) = baseline.check(screen, AccessibilityAudit.compose(compose, screen) { TripSetupScreen(state, terminals, SetupActions(), count = 4) })

    @Test fun setupAsk() = setup("setup-ask", SetupUi.Ask)

    private fun welcome(
        screen: String,
        step: WelcomeStep,
    ) {
        val (near, more) =
            listOf("alameda-seaplane", "oakland").map {
                listOf(Demo.snapshot().ferryRow(RoutePair.of("sf-ferry-building", it), ENGLISH))
            }
        val ferries = FerriesUi("Near you", near, more, alerts = true, ExampleAlert("Route alerts", "Example: cancelled."))
        baseline.check(
            screen,
            AccessibilityAudit.compose(compose, screen) {
                WelcomeScreens(step, WelcomeOffer(false, true, true, true).steps, ferries, WelcomeActions()) { top ->
                    SharingScreen({}, {}, top)
                }
            },
        )
    }

    @Test fun welcomeFerries() = welcome("welcome-ferries", WelcomeStep.Ferries)

    @Test fun welcomeClips() = welcome("welcome-clips", WelcomeStep.Clips)

    @Test fun setupFinding() = setup("setup-finding", SetupUi.Finding)

    @Test fun setupPick() = setup("setup-pick", SetupUi.Pick(PickReason.Refused))

    @Test fun setupPickApproximate() = setup("setup-pick-approximate", SetupUi.Pick(PickReason.Approximate))

    /** The route picker (a dialog): FROM, with `Closest to me` and location off. */
    @Test
    fun routePicker() =
        baseline.check(
            "route-picker",
            AccessibilityAudit.compose(compose, "route-picker", dialog = true) {
                RoutePicker(Demo.snapshot(), sfToAlameda, {}, {}, onClosest = {}, closestValue = "Location is off")
            },
        )

    // ---- Settings and its subpages -----------------------------------------------------------------

    // Tall enough for every section, Language included, down to About.
    @Config(qualifiers = "w393dp-h3600dp-xxhdpi")
    @Test
    fun settings() =
        baseline.check(
            "settings",
            AccessibilityAudit.compose(compose, "settings") {
                SettingsScreen(
                    Demo.settings,
                    Demo.snapshot(),
                    Demo.now,
                    ClockFormat.H12,
                    true,
                    false,
                    SettingsActions({}, {}, {}, {}, {}, {}),
                )
            },
        )

    /** A new install's Settings with location on (the trip model's rows). */
    @Config(qualifiers = "w393dp-h3200dp-xxhdpi")
    @Test
    fun settingsTrips() =
        baseline.check(
            "settings-trips",
            AccessibilityAudit.compose(compose, "settings-trips") {
                SettingsScreen(
                    TripDemo.located,
                    Demo.snapshot(),
                    Demo.now,
                    ClockFormat.H12,
                    false,
                    false,
                    SettingsActions({}, {}, {}, {}, {}, {}),
                    location = LocationUi(LocationAccess.Precise, trips = TripSettingsUi(terminals = ends)),
                )
            },
        )

    private val ends = listOf(TerminalChoice(TripDemo.SF, "San Francisco"), TerminalChoice(TripDemo.SEAPLANE, "Alameda Seaplane"))

    /** `Your timing`: pace, buffer and the per-terminal time, location on. */
    @Config(qualifiers = "w393dp-h2400dp-xxhdpi")
    @Test
    fun settingsTiming() =
        baseline.check(
            "settings-timing",
            AccessibilityAudit.compose(compose, "settings-timing") {
                Column(Modifier.fillMaxSize().background(WB.colors.bg).padding(horizontal = Space.gutter)) {
                    TimingSection(
                        TripDemo.located.copy(pace = "quick", bufferMinutes = 3),
                        LocationUi(LocationAccess.Precise, trips = TripSettingsUi(terminals = ends)),
                        {},
                        {},
                        {},
                        {},
                        resumed = 0,
                    )
                }
            },
        )

    /** `Trips WhenBoat remembers`: a trip under its day, and `Forget my trips`. */
    @Test
    fun rememberedTrips() =
        baseline.check(
            "remembered-trips",
            AccessibilityAudit.compose(compose, "remembered-trips") {
                val row = TripRowUi("Oakland → San Francisco", "around 6:45 AM · you picked this", "Today")
                TripMemoryScreen(listOf(row), onForget = {}, onBack = {})
            },
        )

    /** `From where you are`, location denied: the status row and its fix. */
    @Test
    fun settingsLocationDenied() =
        baseline.check(
            "settings-location-denied",
            AccessibilityAudit.compose(compose, "settings-location-denied") {
                Column(Modifier.fillMaxSize().background(WB.colors.bg).padding(horizontal = Space.gutter)) {
                    LocationSection(
                        Demo.settings.copy(estimateFromLocation = true),
                        LocationUi(LocationAccess.Denied),
                        {},
                        {},
                        {},
                        resumed = 0,
                        modeLabel = "Getting there when browsing",
                    )
                }
            },
        )

    /** The commute editor (still reachable for a rider with a commute). */
    @Config(qualifiers = "w393dp-h3600dp-xxhdpi")
    @Test
    fun commuteEditor() =
        baseline.check(
            "commute-editor",
            AccessibilityAudit.compose(compose, "commute-editor") {
                CommuteEditor(Demo.settings.commutes.single(), Demo.snapshot(), ClockFormat.H12, false, true, {}, {}, {}, {})
            },
        )

    /** Open-source licenses (a full-screen dialog over Settings). */
    @Test
    fun licenses() = baseline.check("licenses", AccessibilityAudit.compose(compose, "licenses", dialog = true) { LicensesDialog {} })

    /** `Notices for this route`: the advisory list. */
    @Test
    fun advisoryList() =
        baseline.check(
            "advisory-list",
            AccessibilityAudit.compose(compose, "advisory-list") {
                val ui =
                    mainUiState(
                        UiInputs(Demo.snapshot(), Demo.settings, emptyList(), Demo.now, tz, ClockFormat.H12, advisories = Demo.advisories),
                        null,
                    ).advisory!!
                Box(Modifier.fillMaxSize().background(WB.colors.bg).padding(top = 24.dp)) { AdvisoryListContent(ui, AdvisoryActions()) }
            },
        )

    // ---- Reminder sheet ----------------------------------------------------------------------------

    private fun sheet(
        screen: String,
        delivery: ReminderDelivery = ReminderDelivery.OnTime,
        live: LiveOffer? = null,
        armed: Boolean = true,
    ) = baseline.check(
        screen,
        AccessibilityAudit.compose(compose, screen) {
            val board = Demo.snapshot().dayBoard("sf-ferry-building", "alameda-seaplane", "2026-12-07", Demo.now)!!
            val st =
                SheetState(
                    "sf-ferry-building",
                    "alameda-seaplane",
                    "2026-12-07",
                    Demo.reminder.sailingId,
                    15,
                    5,
                    AccessMode.Walk,
                    ReminderSound.Horn,
                    outcome =
                        if (armed) {
                            ArmOutcome.Armed(
                                Demo.reminder,
                                "Boat horn set for 5:00 PM",
                                "5:00 PM",
                                exact = true,
                                channel = ChannelState.Enabled,
                            )
                        } else {
                            null
                        },
                )
            Box(Modifier.fillMaxSize().background(WB.colors.bg).padding(top = 24.dp)) {
                ReminderSheetContent(
                    SheetView(st, board, Demo.now, ClockFormat.H12, Demo.reminder.takeIf { armed }, emptyList(), delivery, live = live),
                    {},
                    {},
                    {},
                    {},
                )
            }
        },
    )

    @Test fun reminderSheet() = sheet("reminder-sheet")

    @Test fun reminderSheetNew() = sheet("reminder-sheet-new", armed = false)

    @Test fun reminderSheetNotificationsOff() = sheet("reminder-sheet-notifications-off", ReminderDelivery.NotificationsOff)

    /** `Show on Lock Screen` and `On my way` under the alert's controls. */
    @Test fun reminderSheetLive() = sheet("reminder-sheet-live", live = LiveOffer(showing = false, onMyWay = true))

    // ---- Full timetable ----------------------------------------------------------------------------

    @Config(qualifiers = "w393dp-h3000dp-xxhdpi")
    @Test
    fun timetable() =
        baseline.check(
            "timetable",
            AccessibilityAudit.compose(compose, "timetable") {
                TimetableScreen(
                    timetableUiState(
                        inputs(reminders = true),
                        "sf-ferry-building",
                        "alameda-seaplane",
                        null,
                    ),
                    onBack = {},
                    onRow = {},
                )
            },
        )

    // ---- Widgets (RemoteViews: ATF on the Views) ---------------------------------------------------

    private fun px(dp: Int) =
        (
            dp *
                ApplicationProvider
                    .getApplicationContext<Context>()
                    .resources.displayMetrics.density
        ).toInt()

    /** Each look of the widgets: night mode for dark, the system font scale for 200 %. */
    @Test
    fun widgets() {
        var result = AccessibilityAudit.Result(emptyList())
        for (look in AccessibilityAudit.looks) {
            RuntimeEnvironment.setQualifiers(if (look.dark) "+night" else "+notnight")
            RuntimeEnvironment.setFontScale(look.fontScale)
            val state = widgetUiState(inputs())
            for ((name, layout, size) in listOf(
                Triple("small", R.layout.widget_small, 172 to 223),
                Triple(
                    "medium",
                    R.layout.widget_medium,
                    360 to 223,
                ),
            )) {
                result +=
                    AccessibilityAudit.view(name, look.name, px(size.first), px(size.second)) { c ->
                        WidgetUpdater.render(c, state, layout).apply(c, FrameLayout(c))
                    }
            }
        }
        baseline.check(
            "widget",
            AccessibilityAudit.Result(
                result.findings.map {
                    it.copy(screen = "widget", node = "${it.screen}: ${it.node}")
                },
                result.notes,
            ),
        )
    }

    // ---- The countdown and On my way (the system's notification templates) --------------------------

    private fun notificationView(
        context: Context,
        n: Notification,
    ): View {
        val b = Notification.Builder.recoverBuilder(context, n)
        val views = b.createBigContentView() ?: b.createContentView()
        return views.apply(context, FrameLayout(context))
    }

    private fun live(
        now: Instant,
        trip: Boolean,
    ): Notification {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val settings = LiveSettings(15, 5, TravelMode.Walk, "usual", LiveVariant.WhenBoat, LiveUpdate.NOUN, tz, ClockFormat.H12)
        val follow =
            if (trip) {
                LiveFollow(
                    Demo.reminder.sailingId,
                    trip = LiveTrip(at("17:00:00"), false),
                )
            } else {
                LiveFollow(Demo.reminder.sailingId)
            }
        val board = LiveUpdate.board(Demo.snapshot(), Demo.reminder.fromId, Demo.reminder.toId, follow.sailingId, now)
        val content =
            liveContent(board, follow, now, settings, null, null, LiveMemory()).let { r ->
                checkNotNull(r.content).also {
                    check(r.status != LiveStatus.End)
                }
            }
        val parts = LiveNotification.parts(content.face, now, false)
        val open = LiveUpdate.openSailing(context, 1, content.face.sailingId)
        val actions =
            listOf(NotificationCompat.Action.Builder(R.drawable.ic_stat_whenboat, if (trip) "Stop" else "On my way", open).build())
        Channels.ensure(context)
        return LiveNotification.build(
            context,
            if (trip) Channels.ON_MY_WAY else Channels.COUNTDOWN,
            parts,
            now,
            { t -> Instant.ofEpochMilli(ShadowSystem.currentTimeMillis()).plus(Duration.between(now, t)) },
            open,
            null,
            actions,
        )
    }

    /** The live countdown and the On my way trip notification, as the system's templates draw them. */
    @Test
    fun liveNotifications() {
        var result = AccessibilityAudit.Result(emptyList())
        for (look in AccessibilityAudit.looks) {
            RuntimeEnvironment.setQualifiers(if (look.dark) "+night" else "+notnight")
            RuntimeEnvironment.setFontScale(look.fontScale)
            val bg = if (look.dark) Color.BLACK else Color.WHITE
            val countdown = live(Demo.now, trip = false)
            val trip = live(at("16:55:00"), trip = true)
            result += AccessibilityAudit.view("countdown", look.name, px(393), null, bg) { c -> notificationView(c, countdown) }
            result += AccessibilityAudit.view("on-my-way", look.name, px(393), null, bg) { c -> notificationView(c, trip) }
        }
        baseline.check(
            "live-notification",
            AccessibilityAudit.Result(
                result.findings.map { it.copy(screen = "live-notification", node = "${it.screen}: ${it.node}") },
                result.notes,
            ),
        )
    }

    companion object {
        private val baseline = AccessibilityAudit.Baseline(File("src/test/a11y/whenboat.txt"), "WhenBoat")

        @JvmStatic
        @AfterClass
        fun close() = baseline.close(File("build/reports/a11y/whenboat.md"))
    }
}
