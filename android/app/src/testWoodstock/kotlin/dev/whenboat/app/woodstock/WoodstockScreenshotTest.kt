package dev.whenboat.app.woodstock

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import android.widget.FrameLayout
import android.widget.TextView
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertHasNoClickAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.R
import dev.whenboat.app.data.AdvisoryState
import dev.whenboat.app.reminders.ArmOutcome
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.reminders.ChannelState
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.ReminderSheetContent
import dev.whenboat.app.ui.RouteBellUi
import dev.whenboat.app.ui.SettingsActions
import dev.whenboat.app.ui.SheetState
import dev.whenboat.app.ui.SheetView
import dev.whenboat.app.ui.TimetableScreen
import dev.whenboat.app.ui.WAVE_TAG
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.app.variant.variantStopLabel
import dev.whenboat.app.variant.variantTimetable
import dev.whenboat.app.widget.WidgetUpdater
import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.ReminderRequest
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.planReminder
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/**
 * Woodstock by WhenBoat's JVM screenshots (Robolectric native graphics +
 * Roborazzi), study D "Harbor night", on the demo's synthetic shuttle week
 * with 8 min to each dock + 2 min margin. Goldens: app/src/testWoodstock/screenshots.
 * Record: ./gradlew :app:recordRoborazziWoodstockDebug
 * Verify: ./gradlew :app:verifyRoborazziWoodstockDebug
 * Compare with docs/design/studies/woodstock/d-harbor-night-all.png.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class WoodstockScreenshotTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))

    private fun path(name: String) = "src/testWoodstock/screenshots/$name.png"

    private fun main(
        name: String,
        now: Instant = ShuttleFixture.TUE,
        direction: ShuttleDirection = ShuttleDirection.TowardsOakland,
        dark: Boolean = false,
        fontScale: Float = 1f,
        highContrast: Boolean = false,
        advisories: AdvisoryState = AdvisoryState(),
        bell: RouteBellUi? = null,
    ) {
        val ui = ShuttleFixture.ui(ShuttleFixture.inputs(now, ShuttleFixture.settings(direction), advisories = advisories))
        compose.setContent {
            val d = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(d.density, fontScale)) {
                WhenBoatTheme(dark = dark, highContrast = highContrast) {
                    WoodstockMainScreen(ui, syncing = false, reduceMotion = true, actions = MainActions(bell = bell))
                }
            }
        }
        compose.onRoot().captureRoboImage(path(name), roborazziOptions = options)
    }

    /** The study's light screen: Tue 5:04 PM, Towards Oakland, `Leave here in 12 min`. */
    @Test fun mainLight() = main("main_light")

    @Test fun routeBellOff() = main("route_bell_off", bell = RouteBellUi("Alerts for this route", false))

    @Test fun routeBellOnDark() = main("route_bell_on_dark", dark = true, bell = RouteBellUi("Alerts for this route", true))

    @Test fun mainDark() = main("main_dark", dark = true)

    /** Monday: `No boats today`, the next boat tomorrow, no rows; the route and footer stay. */
    @Test fun mainMondayNoService() = main("main_monday_no_service", now = ShuttleFixture.MON)

    @Test fun mainMondayNoServiceDark() = main("main_monday_no_service_dark", now = ShuttleFixture.MON, dark = true)

    private fun clickLabelled(label: String) =
        SemanticsMatcher("click label \"$label\"") { it.config.getOrNull(SemanticsActions.OnClick)?.label == label }

    private fun showMain(
        now: Instant,
        fontScale: Float = 1f,
    ): WoodstockUiState {
        val ui = ShuttleFixture.ui(ShuttleFixture.inputs(now))
        compose.setContent {
            val d = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(d.density, fontScale)) {
                WhenBoatTheme(dark = false) {
                    WoodstockMainScreen(ui, syncing = false, reduceMotion = true, actions = MainActions())
                }
            }
        }
        return ui
    }

    private fun top(description: String) =
        compose
            .onNodeWithContentDescription(description)
            .fetchSemanticsNode()
            .positionInRoot.y

    /**
     * From the bottom of the panel's words to the top of the wave's box, in
     * dp. Unclipped positions, so it holds when the panel runs past the
     * window.
     */
    private fun wordsToWave(spoken: String): Float {
        val words = compose.onNodeWithContentDescription(spoken).fetchSemanticsNode()
        val wave = compose.onNodeWithTag(WAVE_TAG).fetchSemanticsNode()
        val gap = wave.positionInRoot.y - (words.positionInRoot.y + words.size.height)
        return with(compose.density) { gap.toDp().value }
    }

    /**
     * Monday, as in the study (woodstock.md, States): `No boats today` and
     * tomorrow's boat in the panel, then `Full timetable`. No rows, and no
     * `Remind me to leave`: neither the action nor the panel's tap. 30 dp
     * from the words to the wave (the study's `.quiet .wave`). The shared
     * model still has tomorrow's rows and boat (WhenBoat shows both), so the
     * screen is what leaves them out.
     */
    private fun assertMondayIsQuiet(
        answerFirst: Boolean,
        fontScale: Float = 1f,
    ) {
        val ui = showMain(ShuttleFixture.MON, fontScale)
        val main = assertNotNull(ui.main)
        assertEquals(AnswerState.NoServiceToday, main.answer?.state)
        assertNotNull(main.answer?.primary, "tomorrow's boat")
        assertTrue(main.rows.isNotEmpty(), "tomorrow's rows")
        // Each layout has its own AnswerPanel call; this says which one is on screen.
        assertEquals(answerFirst, top(main.spoken) < top(ui.spokenRoute), "the answer before the route")
        val remind = ApplicationProvider.getApplicationContext<Context>().getString(R.string.action_remind)
        compose.onNodeWithContentDescription(main.spoken).assertHasNoClickAction()
        compose.onAllNodesWithText(remind).assertCountEquals(0)
        compose.onAllNodes(clickLabelled(remind)).assertCountEquals(0)
        main.rows.forEach { compose.onAllNodesWithContentDescription(it.spokenDeparture).assertCountEquals(0) }
        compose.onNodeWithText("Full timetable").assertHasClickAction()
        assertEquals(30f, wordsToWave(main.spoken), 0.25f, "words to the wave, dp")
    }

    @Test fun mondayShowsNoRowsAndNoRemindAction() = assertMondayIsQuiet(answerFirst = false)

    /** From 150 % text the answer comes before the route, through the other AnswerPanel call: just as quiet. */
    @Config(qualifiers = "w393dp-h1900dp-xxhdpi")
    @Test
    fun mondayIsQuietWhenLargeTextPutsTheAnswerFirst() = assertMondayIsQuiet(answerFirst = true, fontScale = 2f)

    /** A window under 480 dp tall (a phone in landscape) also puts the answer first. */
    @Config(qualifiers = "w852dp-h393dp-xxhdpi")
    @Test
    fun mondayIsQuietWhenAShortWindowPutsTheAnswerFirst() = assertMondayIsQuiet(answerFirst = true)

    /** The same checks find the rows and both ways to remind on a day with boats. */
    @Test
    fun tuesdayHasRowsAndTheRemindAction() {
        val main = assertNotNull(showMain(ShuttleFixture.TUE).main)
        val remind = ApplicationProvider.getApplicationContext<Context>().getString(R.string.action_remind)
        compose.onNodeWithContentDescription(main.spoken).assertHasClickAction()
        compose.onNodeWithText(remind).assertHasClickAction()
        // A shuttle's row shows it in the panel; only the panel offers the reminder.
        val show = ApplicationProvider.getApplicationContext<Context>().getString(R.string.action_show_ferry)
        assertEquals(1, compose.onAllNodes(clickLabelled(remind)).fetchSemanticsNodes().size)
        assertTrue(main.rows.any { it.shows })
        assertEquals(main.rows.count { it.shows }, compose.onAllNodes(clickLabelled(show)).fetchSemanticsNodes().size)
        main.rows.forEach { compose.onNodeWithContentDescription(it.spokenDeparture).assertExists() }
        compose.onNodeWithText("Full timetable").assertHasClickAction()
    }

    /** The other half of the switch: from Jack London Square. */
    @Test fun mainTowardsAlameda() = main("main_towards_alameda", direction = ShuttleDirection.TowardsAlameda)

    @Test fun mainTowardsAlamedaDark() = main("main_towards_alameda_dark", direction = ShuttleDirection.TowardsAlameda, dark = true)

    /** `Leave now` is the answer, so it takes the number's yellow in dark (never in light). */
    @Test fun mainLeaveNowDark() = main("main_leave_now_dark", now = parseInstant("2026-12-08T17:15:30-08:00"), dark = true)

    /** The largest text: the switch stacks, the answer comes before the route, nothing truncates. */
    @Config(qualifiers = "w393dp-h1900dp-xxhdpi")
    @Test
    fun mainLargeFont() = main("main_font_200", fontScale = 2f)

    /** The footer is laid out in lines by DotSeparatedText, but TalkBack (and tests) read one string: the engine's spoken form. */
    @Test
    fun theFooterReadsAsOneStringHoweverItBreaks() {
        val ui = ShuttleFixture.ui()
        compose.setContent {
            val d = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(d.density, 2f)) {
                WhenBoatTheme(dark = false) { WoodstockMainScreen(ui, syncing = false, reduceMotion = true, actions = MainActions()) }
            }
        }
        compose.onNodeWithText("8 minutes to the dock, plus 2 minutes early. Demo timetable").assertExists()
    }

    @Test fun mainHighContrast() = main("main_high_contrast", highContrast = true)

    @Test fun mainHighContrastDark() = main("main_high_contrast_dark", dark = true, highContrast = true)

    @Config(qualifiers = "w360dp-h740dp-xxhdpi")
    @Test
    fun mainNarrow() = main("main_narrow_360")

    /** An WhenBoat advisory on route 77075: the banner between the route and the panel; the answer is unchanged. */
    @Test fun mainAdvisory() = main("main_advisory", advisories = ShuttleFixture.advisories)

    @Test fun mainAdvisoryDark() = main("main_advisory_dark", dark = true, advisories = ShuttleFixture.advisories)

    private fun screen(
        name: String,
        dark: Boolean = false,
        content: @Composable () -> Unit,
    ) {
        compose.setContent { WhenBoatTheme(dark = dark, highContrast = false) { content() } }
        compose.onRoot().captureRoboImage(path(name), roborazziOptions = options)
    }

    private fun timetable(
        name: String,
        dark: Boolean,
    ) = screen(name, dark) {
        val inputs = ShuttleFixture.inputs()
        val d = ShuttleDirection.TowardsOakland
        TimetableScreen(
            variantTimetable(timetableUiState(inputs, d.from, d.to, null), d.from, d.to, inputs.snapshot),
            onBack = {},
            onRow = {},
        )
    }

    /** `Timetable`, `Alameda Landing → Jack London Square`, today's remaining boats. */
    @Test fun timetable() = timetable("timetable", dark = false)

    @Test fun timetableDark() = timetable("timetable_dark", dark = true)

    /** Settings, with About as it reads on the real timetable: the operator's attribution, then `Not affiliated with …`. */
    private fun settings(
        name: String,
        dark: Boolean,
    ) = screen(name, dark) {
        WoodstockSettingsScreen(
            settings = ShuttleFixture.settings(),
            snapshot = ShuttleFixture.withOperatorAttribution(),
            now = ShuttleFixture.TUE,
            clock = ClockFormat.H12,
            demoOn = false,
            syncing = false,
            actions = SettingsActions({}, {}, {}, {}),
        )
    }

    @Config(qualifiers = "w393dp-h2600dp-xxhdpi")
    @Test
    fun settings() = settings("settings", dark = false)

    @Config(qualifiers = "w393dp-h2600dp-xxhdpi")
    @Test
    fun settingsDark() = settings("settings_dark", dark = true)

    /** The reminder sheet for the 5:26 after the OS accepted its 5:16 horn alert: dock labels, a filled `ink` button. */
    private fun sheet(
        name: String,
        dark: Boolean,
    ) = screen(name, dark) {
        val snap = ShuttleFixture.snapshot()
        val board = snap.dayBoard(Docks.ALAMEDA, Docks.JACK_LONDON, "2026-12-08", ShuttleFixture.TUE)!!
        val sailing = board.sailings.first { it.scheduledDeparture == "2026-12-08T17:26:00-08:00" }
        val plan = planReminder(board, ReminderRequest(sailing.id, Plan(8, 2), ReminderSound.Horn), ShuttleFixture.TUE, ClockFormat.H12)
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
                sound = ReminderSound.Horn,
                outcome = ArmOutcome.Armed(reminder, plan.text.confirmation!!, "5:16 PM", exact = true, channel = ChannelState.Enabled),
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
    }

    @Test fun reminderSheet() = sheet("reminder_sheet", dark = false)

    @Test fun reminderSheetDark() = sheet("reminder_sheet_dark", dark = true)

    // ---- The widget: always the dark set -------------------------------------------

    private fun widget(
        name: String,
        layout: Int,
        widthDp: Int,
        heightDp: Int,
        now: Instant = ShuttleFixture.TUE,
        checkFits: Boolean = false,
    ) {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val state = woodstockWidgetUiState(ShuttleFixture.inputs(now))
        val parent = FrameLayout(context)
        val view =
            if (layout == R.layout.widget_preview) {
                View.inflate(context, layout, parent).let { parent.getChildAt(0) }
            } else {
                WidgetUpdater.render(context, state, layout).apply(context, parent)
            }
        val px = context.resources.displayMetrics.density
        view.measure(
            View.MeasureSpec.makeMeasureSpec((widthDp * px).toInt(), View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec((heightDp * px).toInt(), View.MeasureSpec.EXACTLY),
        )
        view.layout(0, 0, view.measuredWidth, view.measuredHeight)
        val bitmap = Bitmap.createBitmap(view.measuredWidth, view.measuredHeight, Bitmap.Config.ARGB_8888)
        view.draw(Canvas(bitmap))
        bitmap.captureRoboImage(path(name), roborazziOptions = options)
        if (checkFits) assertEveryLineFits(view)
    }

    /** Large text in a fixed box: every visible line whole, none ellipsized but the demo marker. */
    private fun assertEveryLineFits(root: View) {
        val texts = mutableListOf<TextView>()

        fun collect(v: View) {
            if (v.visibility != View.VISIBLE) return
            if (v is TextView && !v.text.isNullOrEmpty()) texts += v
            if (v is android.view.ViewGroup) for (i in 0 until v.childCount) collect(v.getChildAt(i))
        }
        collect(root)
        check(texts.isNotEmpty())
        for (tv in texts) {
            val layout = tv.layout!!
            val shown = minOf(layout.lineCount, tv.maxLines)
            val needed = layout.getLineBottom(shown - 1) + tv.compoundPaddingTop + tv.compoundPaddingBottom
            assertTrue(needed <= tv.height + 1, "\"${tv.text}\" is cut: needs $needed px, has ${tv.height}")
            if (tv.id != R.id.widget_demo) assertEquals(0, layout.getEllipsisCount(shown - 1), "\"${tv.text}\" is ellipsized")
        }
    }

    @Test fun widgetSmall() = widget("widget_small", R.layout.widget_small, 170, 170)

    @Test fun widgetMedium() = widget("widget_medium", R.layout.widget_medium, 360, 223)

    /** Night mode changes nothing: the widget is always the dark set. */
    @Config(qualifiers = "+night")
    @Test
    fun widgetSmallNight() = widget("widget_small_night", R.layout.widget_small, 170, 170)

    /** Monday: the engine's `No boats today` and its detail, no ferry line. */
    @Test fun widgetSmallMonday() = widget("widget_small_monday", R.layout.widget_small, 170, 170, now = ShuttleFixture.MON)

    @Test fun widgetPickerPreview() = widget("widget_preview", R.layout.widget_preview, 170, 170)

    /**
     * Yellow means one thing: the leave time (`5:16`, also in the last minute,
     * which glance text still gives as `Leave 5:16`) is num; every other
     * headline stays ink (woodstock.md, role table), in both layouts and in
     * night mode. A launcher reapplies each update to the views it already
     * shows, so the states are applied one after another onto the same view,
     * as on a device: a headline after a leave time must not keep its yellow.
     */
    @Test
    fun widgetHeadlineIsYellowOnlyForTheLeaveTime() = headlineColours()

    @Config(qualifiers = "+night")
    @Test
    fun widgetHeadlineIsYellowOnlyForTheLeaveTimeAtNight() = headlineColours()

    private fun headlineColours() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val num = 0xFFFFC93C.toInt()
        val ink = 0xFFF3EEE3.toInt()
        val states =
            listOf(
                ShuttleFixture.TUE to ("5:16" to num),
                ShuttleFixture.MON to ("No boats today" to ink),
                parseInstant("2026-12-08T17:15:30-08:00") to ("5:16" to num),
                parseInstant("2026-12-08T23:30:00-08:00") to ("No more boats today" to ink),
            )
        for (layout in listOf(R.layout.widget_small, R.layout.widget_medium)) {
            var shown: View? = null
            for ((now, expected) in states) {
                val views = WidgetUpdater.render(context, woodstockWidgetUiState(ShuttleFixture.inputs(now)), layout)
                val root = shown?.also { views.reapply(context, it) } ?: views.apply(context, FrameLayout(context))
                shown = root
                val big = root.findViewById<TextView>(R.id.widget_big)
                assertEquals(expected.first, big.text.toString(), "$now")
                assertEquals(Integer.toHexString(expected.second), Integer.toHexString(big.currentTextColor), "\"${big.text}\" at $now")
            }
        }
    }

    @Config(fontScale = 2f)
    @Test
    fun widgetMediumFont200() {
        val fontScale =
            ApplicationProvider
                .getApplicationContext<Context>()
                .resources.configuration.fontScale
        val layout = WidgetUpdater.layoutFor(360f, 223f, fontScale)
        assertEquals(R.layout.widget_medium, layout)
        widget("widget_medium_font200", layout, 360, 223, checkFits = true)
    }

    @Config(fontScale = 2f)
    @Test
    fun widgetSmallFont200() = widget("widget_small_font200", R.layout.widget_small, 172, 223, checkFits = true)
}
