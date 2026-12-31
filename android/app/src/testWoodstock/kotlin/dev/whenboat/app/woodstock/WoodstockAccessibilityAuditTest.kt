package dev.whenboat.app.woodstock

import android.content.Context
import android.widget.FrameLayout
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.AccessibilityAudit
import dev.whenboat.app.AccessibilityAudit.Finding
import dev.whenboat.app.AccessibilityAudit.Look
import dev.whenboat.app.HereDemo
import dev.whenboat.app.R
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.reminders.ArmOutcome
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.reminders.ChannelState
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.ui.LocationSection
import dev.whenboat.app.ui.LocationUi
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.ReminderSheetContent
import dev.whenboat.app.ui.SettingsActions
import dev.whenboat.app.ui.SheetState
import dev.whenboat.app.ui.SheetView
import dev.whenboat.app.ui.TimetableScreen
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.app.variant.variantStopLabel
import dev.whenboat.app.variant.variantTimetable
import dev.whenboat.app.widget.WidgetUpdater
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.ReminderRequest
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.planReminder
import org.junit.AfterClass
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import java.time.Instant

/**
 * The Android accessibility audit, Woodstock by WhenBoat: its main
 * screen (both directions, the switch, Monday's no service, leave now, no more
 * boats, an advisory, location on, the trip model's `Getting there` row),
 * timetable, settings, reminder sheet and widgets, in light and dark at
 * default and 200 % text, through the shared
 * [AccessibilityAudit]. Known failures: `src/testWoodstock/a11y/woodstock.txt`;
 * ids and fixes in docs/testing.md, "Accessibility audit (Android)". The
 * countdown is off for Woodstock (LiveFeatures.WOODSTOCK_COUNTDOWN), so it has
 * no notification here.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h1900dp-xxhdpi")
class WoodstockAccessibilityAuditTest {
    @get:Rule val compose = createComposeRule()

    /** The answer is one stop and never a live region; the track's words are never a stop. */
    private fun rules(
        screen: String,
        ui: WoodstockUiState,
    ): (Look) -> List<Finding> =
        { look ->
            val out = mutableListOf<Finding>()
            val nodes = AccessibilityAudit.depthFirst(compose.onRoot().fetchSemanticsNode())
            nodes
                .flatMap { n ->
                    n.config
                        .getOrNull(SemanticsProperties.Text)
                        .orEmpty()
                        .map { it.text }
                }.filter { "likely boarding" in it }
                .forEach { out += Finding(screen, look.name, "RULE Track words exposed", "\"$it\"", "a stop TalkBack reads") }
            val spoken = ui.main?.panelSpoken.orEmpty()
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
            }
            out
        }

    private fun main(
        screen: String,
        ui: WoodstockUiState,
    ) = baseline.check(
        screen,
        AccessibilityAudit.compose(compose, screen, extra = rules(screen, ui)) {
            WoodstockMainScreen(ui, syncing = false, reduceMotion = true, actions = MainActions())
        },
    )

    private fun at(
        now: Instant = ShuttleFixture.TUE,
        direction: ShuttleDirection = ShuttleDirection.TowardsOakland,
    ) = ShuttleFixture.ui(ShuttleFixture.inputs(now, ShuttleFixture.settings(direction)))

    /** Tue 5:04 PM, Towards Oakland: `Leave here in 12 min`, the direction switch. */
    @Test fun main() = main("main", at())

    @Test fun mainTowardsAlameda() = main("main-towards-alameda", at(direction = ShuttleDirection.TowardsAlameda))

    /** Monday: no boats today, no rows, no remind action. */
    @Test fun mainMonday() = main("main-monday", at(ShuttleFixture.MON))

    /** `Leave now`: the number's yellow in dark. */
    @Test fun mainLeaveNow() = main("main-leave-now", at(parseInstant("2026-12-08T17:15:30-08:00")))

    /** Late Tuesday: no more boats today. */
    @Test fun mainNoMoreBoats() = main("main-no-more-boats", at(parseInstant("2026-12-08T23:30:00-08:00")))

    @Test
    fun mainAdvisory() = main("main-advisory", ShuttleFixture.ui(ShuttleFixture.inputs(advisories = ShuttleFixture.advisories)))

    /** Location on, about 700 m from Alameda Landing. */
    @Test
    fun mainLocationOn() =
        main(
            "main-location-on",
            ShuttleFixture.ui(
                HereDemo.located(ShuttleFixture.inputs(settings = ShuttleFixture.settings().copy(estimateFromLocation = true))),
            ),
        )

    /**
     * The trip model with location in use, a walk from Alameda Landing: the
     * `Getting there` row under the dock route (docs/design/mode-picker.md),
     * Drive chosen, in every look.
     */
    @Test
    fun mainLocationOnRow() {
        val ui =
            ShuttleFixture.ui(
                ShuttleFixture.tripScene(
                    ShuttleFixture.aWalkAway,
                    AppSettings.fresh().copy(useLocation = true, gettingThere = "drive", gettingThereAsked = true),
                ),
            )
        check(ui.main?.gettingThere != null) { "the row is on screen" }
        main("main-location-on-row", ui)
    }

    @Config(qualifiers = "w393dp-h3000dp-xxhdpi")
    @Test
    fun timetable() =
        baseline.check(
            "timetable",
            AccessibilityAudit.compose(compose, "timetable") {
                val inputs = ShuttleFixture.inputs()
                val d = ShuttleDirection.TowardsOakland
                TimetableScreen(
                    variantTimetable(timetableUiState(inputs, d.from, d.to, null), d.from, d.to, inputs.snapshot),
                    onBack = {},
                    onRow = {},
                )
            },
        )

    @Config(qualifiers = "w393dp-h3000dp-xxhdpi")
    @Test
    fun settings() =
        baseline.check(
            "settings",
            AccessibilityAudit.compose(compose, "settings") {
                WoodstockSettingsScreen(
                    settings = ShuttleFixture.settings(),
                    snapshot = ShuttleFixture.withOperatorAttribution(),
                    now = ShuttleFixture.TUE,
                    clock = ClockFormat.H12,
                    demoOn = false,
                    syncing = false,
                    actions = SettingsActions({}, {}, {}, {}, {}, {}),
                )
            },
        )

    @Test
    fun settingsLocation() =
        baseline.check(
            "settings-location",
            AccessibilityAudit.compose(compose, "settings-location") {
                Column(Modifier.fillMaxSize().background(WB.colors.bg).padding(horizontal = Space.gutter)) {
                    LocationSection(
                        ShuttleFixture.settings().copy(estimateFromLocation = true),
                        LocationUi(LocationAccess.Precise),
                        {},
                        {},
                        {},
                        resumed = 0,
                        modeLabel = "Getting there",
                    )
                }
            },
        )

    /** The sheet for the 5:26 after its 5:16 horn alert was accepted: dock labels, the `ink` button. */
    @Suppress("LongMethod") // One scene: the board, the planned reminder and the sheet, as WoodstockScreenshotTest builds it.
    @Test
    fun reminderSheet() =
        baseline.check(
            "reminder-sheet",
            AccessibilityAudit.compose(compose, "reminder-sheet") {
                val snap = ShuttleFixture.snapshot()
                val board = snap.dayBoard(Docks.ALAMEDA, Docks.JACK_LONDON, "2026-12-08", ShuttleFixture.TUE)!!
                val sailing = board.sailings.first { it.scheduledDeparture == "2026-12-08T17:26:00-08:00" }
                val plan =
                    planReminder(board, ReminderRequest(sailing.id, Plan(8, 2), ReminderSound.Horn), ShuttleFixture.TUE, ClockFormat.H12)
                val reminder =
                    ArmedReminder(
                        key = "sfbay|2026-12-08|${sailing.tripId}|${Docks.ALAMEDA}",
                        region = "sfbay",
                        serviceDate = "2026-12-08",
                        tripId = sailing.tripId,
                        sailingId = sailing.id,
                        fromId = Docks.ALAMEDA,
                        toId = Docks.JACK_LONDON,
                        timeZone = ShuttleFixture.ZONE,
                        scheduledDeparture = sailing.scheduledDeparture,
                        fireAt = plan.fireAt!!.toEpochMilli(),
                        accessMinutes = 8,
                        marginMinutes = 2,
                        sound = ReminderSound.Horn,
                        exact = true,
                        title = plan.text.title!!,
                        body = plan.text.body!!,
                        createdAt = ShuttleFixture.TUE.toEpochMilli(),
                    )
                val st =
                    SheetState(
                        fromId = Docks.ALAMEDA,
                        toId = Docks.JACK_LONDON,
                        date = "2026-12-08",
                        sailingId = sailing.id,
                        accessMinutes = 8,
                        marginMinutes = 2,
                        mode = null,
                        sound = ReminderSound.Horn,
                        outcome =
                            ArmOutcome.Armed(
                                reminder,
                                plan.text.confirmation!!,
                                "5:16 PM",
                                exact = true,
                                channel = ChannelState.Enabled,
                            ),
                    )
                Box(Modifier.fillMaxSize().background(WB.colors.bg).padding(top = 24.dp)) {
                    ReminderSheetContent(
                        SheetView(
                            st,
                            board,
                            ShuttleFixture.TUE,
                            ClockFormat.H12,
                            reminder,
                            emptyList(),
                            fromLabel = variantStopLabel(board.from),
                            toLabel = variantStopLabel(board.to),
                        ),
                        {},
                        {},
                        {},
                        {},
                    )
                }
            },
        )

    private fun px(dp: Int) =
        (
            dp *
                ApplicationProvider
                    .getApplicationContext<Context>()
                    .resources.displayMetrics.density
        ).toInt()

    /** The widget is always the dark set; night mode is still a look, and so is 200 % text. Tuesday and Monday. */
    @Test
    fun widgets() {
        var result = AccessibilityAudit.Result(emptyList())
        for (look in AccessibilityAudit.looks) {
            RuntimeEnvironment.setQualifiers(if (look.dark) "+night" else "+notnight")
            RuntimeEnvironment.setFontScale(look.fontScale)
            for ((day, now) in listOf("tue" to ShuttleFixture.TUE, "mon" to ShuttleFixture.MON)) {
                val state = woodstockWidgetUiState(ShuttleFixture.inputs(now))
                for ((name, layout, size) in listOf(
                    Triple("small", R.layout.widget_small, 172 to 223),
                    Triple(
                        "medium",
                        R.layout.widget_medium,
                        360 to 223,
                    ),
                )) {
                    result +=
                        AccessibilityAudit.view("$name-$day", look.name, px(size.first), px(size.second)) { c ->
                            WidgetUpdater.render(c, state, layout).apply(c, FrameLayout(c))
                        }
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

    companion object {
        private val baseline = AccessibilityAudit.Baseline(File("src/testWoodstock/a11y/woodstock.txt"), "Woodstock")

        @JvmStatic
        @AfterClass
        fun close() = baseline.close(File("build/reports/a11y/woodstock.md"))
    }
}
