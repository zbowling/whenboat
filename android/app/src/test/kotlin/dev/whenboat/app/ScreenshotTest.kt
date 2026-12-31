package dev.whenboat.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import android.widget.FrameLayout
import android.widget.TextView
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.data.AdvisoryState
import dev.whenboat.app.data.demoBoats
import dev.whenboat.app.data.likelyBoatKey
import dev.whenboat.app.reminders.ArmOutcome
import dev.whenboat.app.reminders.ChannelState
import dev.whenboat.app.reminders.NoticeKind
import dev.whenboat.app.reminders.ReminderNotice
import dev.whenboat.app.settings.AccessMode
import dev.whenboat.app.ui.AdvisoryActions
import dev.whenboat.app.ui.AdvisoryListContent
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.CommuteEditor
import dev.whenboat.app.ui.LiveOffer
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.MainTabBar
import dev.whenboat.app.ui.PickedBoat
import dev.whenboat.app.ui.ReminderSheetContent
import dev.whenboat.app.ui.RouteAlertRow
import dev.whenboat.app.ui.RouteAlertsSection
import dev.whenboat.app.ui.RouteAlertsUi
import dev.whenboat.app.ui.SettingsActions
import dev.whenboat.app.ui.SettingsScreen
import dev.whenboat.app.ui.SheetState
import dev.whenboat.app.ui.SheetView
import dev.whenboat.app.ui.TAB_SETTINGS
import dev.whenboat.app.ui.TimetableScreen
import dev.whenboat.app.ui.TripsInputs
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.WidgetUiState
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.app.ui.widgetUiState
import dev.whenboat.app.widget.WidgetUpdater
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.RoutePair
import dev.whenboat.core.engine.TooFarFlag
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.parseInstant
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * JVM screenshot tests (Robolectric native graphics + Roborazzi) at the fixed
 * fixture instant, Mon 2026-12-07 16:48 PT, on the synthetic demo timetable.
 * Goldens: app/src/test/screenshots. Record: ./gradlew :app:recordRoborazziWhenboatDebug
 * Verify: ./gradlew :app:verifyRoborazziWhenboatDebug
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class ScreenshotTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))

    /** A likely boat on each of today's sailings (docs/flows/likely-boat.md). */
    private val likely = demoBoats(Demo.snapshot(), Demo.now).associateBy { likelyBoatKey(it.serviceDate, it.tripId) }

    private fun main(
        name: String,
        dark: Boolean = false,
        clock: ClockFormat = ClockFormat.H12,
        fontScale: Float = 1f,
        highContrast: Boolean = false,
        advisories: AdvisoryState = AdvisoryState(),
        notices: List<ReminderNotice> = emptyList(),
        pickRow: Int? = null,
        boats: Boolean = false,
        onMyWay: Boolean = true,
    ) {
        val inputs =
            UiInputs(
                Demo.snapshot(),
                Demo.settings,
                listOf(Demo.reminder),
                Demo.now,
                "America/Los_Angeles",
                clock,
                notices = notices,
                advisories = advisories,
                boats = if (boats) likely else emptyMap(),
            )
        val next = mainUiState(inputs, null)
        // The rider tapped a later row: its boat is in the panel (leave-time.md "A picked sailing").
        val picked = pickRow?.let { PickedBoat(next.route!!.from.id, next.route!!.to.id, next.rows[it].sailingId) }
        val state = if (picked == null) next else mainUiState(inputs.copy(picked = picked), null)
        compose.setContent {
            val d = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(d.density, fontScale)) {
                WhenBoatTheme(dark = dark, highContrast = highContrast) {
                    MainScreen(state, syncing = false, reduceMotion = true, actions = MainActions(onMyWay = {}.takeIf { onMyWay }))
                }
            }
        }
        compose.onRoot().captureRoboImage("src/test/screenshots/$name.png", roborazziOptions = options)
    }

    @Test fun mainLight() = main("main_light")

    @Test fun mainDark() = main("main_dark", dark = true)

    @Test fun mainPickedBoat() = main("main_picked_boat", pickRow = 1)

    @Test fun mainPickedBoatDark() = main("main_picked_boat_dark", dark = true, pickRow = 1)

    /** `Remind me to leave` and `Show 5:20 ferry` on one line. */
    @Test fun mainPickedBoatLinks() = main("main_picked_boat_links", pickRow = 1, onMyWay = false)

    @Test fun mainBoats() = main("main_boats", boats = true)

    @Test fun mainBoatsDark() = main("main_boats_dark", dark = true, boats = true)

    /** A small phone, and larger text: the boat takes its own line under the times. */
    @Config(qualifiers = "w320dp-h740dp-xxhdpi")
    @Test
    fun mainBoatsNarrow() = main("main_boats_narrow_320", boats = true)

    @Config(qualifiers = "w393dp-h1000dp-xxhdpi")
    @Test
    fun mainBoatsLargerFont() = main("main_boats_font_130", boats = true, fontScale = 1.3f)

    @Config(qualifiers = "w393dp-h1800dp-xxhdpi")
    @Test
    fun mainBoatsLargeFont() = main("main_boats_font_200", boats = true, fontScale = 2f)

    @Test
    fun timetableBoats() =
        screen("timetable_boats") {
            val inputs =
                UiInputs(
                    Demo.snapshot(),
                    Demo.settings,
                    listOf(Demo.reminder),
                    Demo.now,
                    "America/Los_Angeles",
                    ClockFormat.H12,
                    boats = likely,
                )
            TimetableScreen(timetableUiState(inputs, "sf-ferry-building", "alameda-seaplane", null), onBack = {}, onRow = {})
        }

    @Test fun main24h() = main("main_24h", clock = ClockFormat.H24)

    @Test fun mainLargeFont() = main("main_font_200", fontScale = 2f)

    @Test fun mainHighContrast() = main("main_high_contrast", highContrast = true)

    @Test fun mainHighContrastDark() = main("main_high_contrast_dark", dark = true, highContrast = true)

    @Config(qualifiers = "w360dp-h740dp-xxhdpi")
    @Test
    fun mainNarrow() = main("main_narrow_360")

    /** An advisory banner directly above the answer panel: NO_SERVICE's slashed circle, `Details`, `1 other notice`, the attribution. */
    @Test fun mainAdvisory() = main("main_advisory", advisories = Demo.advisories)

    @Test fun mainAdvisoryDark() = main("main_advisory_dark", dark = true, advisories = Demo.advisories)

    /** The largest text: the banner moves above the answer with it, and nothing truncates. */
    @Config(qualifiers = "w393dp-h1600dp-xxhdpi")
    @Test
    fun mainAdvisoryLargeFont() = main("main_advisory_font_200", fontScale = 2f, advisories = Demo.advisories)

    /** A fresh earlier estimate moved the alert to 4:57: the engine's confirmation and summary under the panel. */
    @Config(qualifiers = "w393dp-h1000dp-xxhdpi")
    @Test
    fun mainMovedNotice() =
        main(
            "main_moved_notice",
            notices =
                listOf(
                    ReminderNotice(
                        key = Demo.reminder.key,
                        sailingId = Demo.reminder.sailingId,
                        fromId = Demo.reminder.fromId,
                        toId = Demo.reminder.toId,
                        message = "Boat horn set for 5:00 PM",
                        alternatives = emptyList(),
                        createdAt = Demo.now.toEpochMilli(),
                        kind = NoticeKind.Moved,
                        detail = "San Francisco → Alameda Seaplane · 5:20 PM ferry · 15 min travel + 5 min margin · alert at 5:00 PM",
                    ),
                ),
        )

    /** `Notices for this route`: every visible item, each with its description, `Details`, attribution and ✕. */
    @Test
    fun advisoryList() =
        screen("advisory_list") {
            val ui =
                mainUiState(
                    UiInputs(
                        Demo.snapshot(),
                        Demo.settings,
                        emptyList(),
                        Demo.now,
                        "America/Los_Angeles",
                        ClockFormat.H12,
                        advisories = Demo.advisories,
                    ),
                    null,
                ).advisory!!
            Box(Modifier.fillMaxSize().background(WB.colors.bg).padding(top = 24.dp)) { AdvisoryListContent(ui, AdvisoryActions()) }
        }

    @Test
    fun timetableAdvisory() =
        screen("timetable_advisory") {
            TimetableScreen(
                timetableUiState(inputs().copy(advisories = Demo.advisories), "sf-ferry-building", "alameda-seaplane", null),
                onBack = {},
                onRow = {},
            )
        }

    /** A phone on its side: the answer comes first, in a column no wider than 480, with the boat on its crest. */
    @Config(qualifiers = "w914dp-h411dp-xxhdpi")
    @Test
    fun mainLandscape() = main("main_landscape")

    /** 5:05 PM: the 5:20 is past its leave time but still in port, so its row stays (and the note has it). */
    @Test
    fun mainPastLeaveTime() {
        val state =
            mainUiState(
                UiInputs(
                    Demo.snapshot(),
                    Demo.settings,
                    emptyList(),
                    parseInstant("2026-12-07T17:05:00-08:00"),
                    "America/Los_Angeles",
                    ClockFormat.H12,
                ),
                null,
            )
        compose.setContent { WhenBoatTheme(dark = false, highContrast = false) { MainScreen(state, false, true, MainActions()) } }
        compose.onRoot().captureRoboImage("src/test/screenshots/main_past_leave_time.png", roborazziOptions = options)
    }

    /**
     * 5:30 PM, on the 5:20 (commute-model.md "The boat you're on"): one quiet
     * row above the upcoming ones, `5:20  departed · arrives 5:45`, until 5:45.
     */
    private fun boatYoureOn(
        name: String,
        dark: Boolean,
    ) {
        val state =
            mainUiState(
                UiInputs(
                    Demo.snapshot(),
                    Demo.settings,
                    emptyList(),
                    parseInstant("2026-12-07T17:30:00-08:00"),
                    "America/Los_Angeles",
                    ClockFormat.H12,
                ),
                null,
            )
        compose.setContent { WhenBoatTheme(dark = dark, highContrast = false) { MainScreen(state, false, true, MainActions()) } }
        compose.onRoot().captureRoboImage("src/test/screenshots/$name.png", roborazziOptions = options)
    }

    @Test fun mainBoatYoureOn() = boatYoureOn("main_boat_youre_on", dark = false)

    @Test fun mainBoatYoureOnDark() = boatYoureOn("main_boat_youre_on_dark", dark = true)

    /**
     * Mon 20:30 on San Francisco → Alameda Seaplane: today's last boat, then
     * tomorrow's two, each with `tomorrow` under its time.
     */
    private fun rowsOtherDays(
        name: String,
        fontScale: Float,
    ) {
        val state =
            mainUiState(
                UiInputs(
                    Demo.snapshot(),
                    Demo.settings,
                    emptyList(),
                    parseInstant("2026-12-07T20:30:00-08:00"),
                    "America/Los_Angeles",
                    ClockFormat.H12,
                ),
                BrowseRoute("sf-ferry-building", "alameda-seaplane"),
            )
        compose.setContent {
            val d = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(d.density, fontScale)) {
                WhenBoatTheme(dark = false, highContrast = false) { MainScreen(state, false, true, MainActions()) }
            }
        }
        compose.onRoot().captureRoboImage("src/test/screenshots/$name.png", roborazziOptions = options)
    }

    @Test fun mainRowsOtherDays() = rowsOtherDays("main_rows_other_days", 1f)

    @Config(qualifiers = "w393dp-h1600dp-xxhdpi")
    @Test
    fun mainRowsOtherDaysLargeFont() = rowsOtherDays("main_rows_other_days_font_200", 2f)

    /** A tall canvas so the timetable's first section shows whole. */
    private fun screen(
        name: String,
        dark: Boolean = false,
        content: @Composable () -> Unit,
    ) {
        compose.setContent { WhenBoatTheme(dark = dark, highContrast = false) { content() } }
        compose.onRoot().captureRoboImage("src/test/screenshots/$name.png", roborazziOptions = options)
    }

    private fun inputs() = UiInputs(Demo.snapshot(), Demo.settings, listOf(Demo.reminder), Demo.now, "America/Los_Angeles", ClockFormat.H12)

    @Test
    fun timetable() =
        screen("timetable") {
            TimetableScreen(timetableUiState(inputs(), "sf-ferry-building", "alameda-seaplane", null), onBack = {}, onRow = {})
        }

    @Test
    fun timetableDark() =
        screen("timetable_dark", dark = true) {
            TimetableScreen(timetableUiState(inputs(), "sf-ferry-building", "alameda-seaplane", null), onBack = {}, onRow = {})
        }

    /** Opened by an alert's tap: Thursday's 5:20 in the middle, highlighted. */
    @Test
    fun timetableAlert() =
        screen("timetable_alert") {
            TimetableScreen(
                timetableUiState(inputs(), "sf-ferry-building", "alameda-seaplane", "2026-12-10"),
                onBack = {},
                onRow = {},
                focus = "sfbay:2026-12-10:T1720:sf-ferry-building:alameda-seaplane",
            )
        }

    /** The reminder sheet after the OS accepted the 5:00 PM horn alert for the 5:20. */
    private fun sheet(
        name: String,
        dark: Boolean,
        live: LiveOffer? = null,
    ) = screen(name, dark) {
        val snap = Demo.snapshot()
        val board = snap.dayBoard("sf-ferry-building", "alameda-seaplane", "2026-12-07", Demo.now)!!
        val st =
            SheetState(
                fromId = "sf-ferry-building",
                toId = "alameda-seaplane",
                date = "2026-12-07",
                sailingId = Demo.reminder.sailingId,
                accessMinutes = 15,
                marginMinutes = 5,
                mode = AccessMode.Walk,
                sound = ReminderSound.Horn,
                outcome =
                    ArmOutcome.Armed(
                        Demo.reminder,
                        "Boat horn set for 5:00 PM",
                        "5:00 PM",
                        exact = true,
                        channel = ChannelState.Enabled,
                    ),
            )
        Box(Modifier.fillMaxSize().background(WB.colors.bg).padding(top = 24.dp)) {
            ReminderSheetContent(SheetView(st, board, Demo.now, ClockFormat.H12, Demo.reminder, emptyList(), live = live), {}, {}, {}, {})
        }
    }

    /**
     * Settings as Material 3 rows: ink titles, blue only as a tint. Tall enough for every section,
     * `From where you are` and `Language` included.
     */
    @Config(qualifiers = "w393dp-h2600dp-xxhdpi")
    @Test
    fun settings() =
        screen("settings") {
            SettingsScreen(
                settings = Demo.settings,
                snapshot = Demo.snapshot(),
                now = Demo.now,
                clock = ClockFormat.H12,
                demoOn = true,
                syncing = false,
                actions = SettingsActions({}, {}, {}, {}, {}, {}),
            )
        }

    /** Settings → Route alerts, turned on with two routes. */
    @Config(qualifiers = "w393dp-h560dp-xxhdpi")
    @Test
    fun routeAlerts() =
        screen("settings_route_alerts") {
            val rows =
                listOf(
                    RouteAlertRow(RoutePair("oakland", "sf-ferry-building"), "Oakland and San Francisco"),
                    RouteAlertRow(RoutePair("sf-ferry-building", "vallejo"), "San Francisco and Vallejo"),
                )
            Column(Modifier.fillMaxSize().background(WB.colors.bg).padding(horizontal = Space.gutter)) {
                RouteAlertsSection(RouteAlertsUi(on = true, picked = rows, choices = rows), resumed = 0)
            }
        }

    /** The three tabs, Settings chosen. */
    @Config(qualifiers = "w393dp-h120dp-xxhdpi")
    @Test
    fun tabBar() = screen("tab_bar") { MainTabBar(TAB_SETTINGS) {} }

    /** The commute editor: quiet day toggles, radio rows, times in the rider's clock format. */
    @Config(qualifiers = "w393dp-h2400dp-xxhdpi")
    @Test
    fun commuteEditor() =
        screen("commute_editor") {
            CommuteEditor(
                draft = Demo.settings.commutes.single(),
                snapshot = Demo.snapshot(),
                clock = ClockFormat.H12,
                isNew = false,
                isDefault = true,
                onChange = {},
                onSave = {},
                onDelete = {},
                onBack = {},
            )
        }

    @Test fun reminderSheet() = sheet("reminder_sheet", dark = false)

    @Test fun reminderSheetDark() = sheet("reminder_sheet_dark", dark = true)

    /** The countdown on its own (decision 16) and On my way, under the alert's controls (docs/domain/live-activity.md). */
    @Config(qualifiers = "w393dp-h1100dp-xxhdpi")
    @Test
    fun reminderSheetLive() = sheet("reminder_sheet_live", dark = false, live = LiveOffer(showing = false, onMyWay = true))

    private fun widget(
        name: String,
        layout: Int,
        widthDp: Int,
        heightDp: Int,
        checkFits: Boolean = false,
        tooFar: Boolean = false,
    ) {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val state = widgetState(tooFar)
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
        // RemoteViews are not attached to an Activity, so draw them into a bitmap.
        val bitmap = Bitmap.createBitmap(view.measuredWidth, view.measuredHeight, Bitmap.Config.ARGB_8888)
        view.draw(Canvas(bitmap))
        bitmap.captureRoboImage("src/test/screenshots/$name.png", roborazziOptions = options)
        if (checkFits) assertEveryLineFits(view)
    }

    /**
     * Large text in a fixed box: every visible line is whole (none cut by its
     * view or the widget's edge), nothing is ellipsized but the demo marker
     * (which says `Demo` at this size), and no text runs under the wave.
     */
    private fun assertEveryLineFits(root: View) {
        val waveTop = root.findViewById<View>(R.id.widget_wave).let { offsetIn(root, it).second }
        val texts = mutableListOf<TextView>()

        fun collect(v: View) {
            if (v.visibility != View.VISIBLE) return
            if (v is TextView && !v.text.isNullOrEmpty()) texts += v
            if (v is android.view.ViewGroup) (0 until v.childCount).forEach { collect(v.getChildAt(it)) }
        }
        collect(root)
        check(texts.isNotEmpty())
        for (tv in texts) {
            val what = "\"${tv.text}\""
            val layout = tv.layout!!
            val shown = minOf(layout.lineCount, tv.maxLines)
            val needed = layout.getLineBottom(shown - 1) + tv.compoundPaddingTop + tv.compoundPaddingBottom
            assertTrue(needed <= tv.height + 1, "$what is cut: needs $needed px, has ${tv.height}")
            assertTrue(layout.lineCount <= tv.maxLines, "$what has ${layout.lineCount} lines, shows ${tv.maxLines}")
            if (tv.id != R.id.widget_demo) {
                assertEquals(0, layout.getEllipsisCount(shown - 1), "$what is ellipsized")
            }
            val (left, top) = offsetIn(root, tv)
            assertEquals(tv.width to tv.height, visibleSize(root, tv), "$what is cut off by its container")
            assertTrue(left >= 0 && left + tv.width <= root.width, "$what runs past the widget's side")
            assertTrue(top >= 0 && top + tv.height <= waveTop, "$what runs under the wave ($top + ${tv.height} > $waveTop)")
        }
    }

    /** How much of [v] its ancestors leave visible (each clips to its bounds, or its padding when clipToPadding). */
    private fun visibleSize(
        root: View,
        v: View,
    ): Pair<Int, Int> {
        var rect = android.graphics.Rect(0, 0, v.width, v.height)
        var child: View = v
        var parent = v.parent as? android.view.ViewGroup
        while (parent != null) {
            rect.offset(child.left, child.top)
            val clip =
                if (parent.clipToPadding) {
                    android.graphics.Rect(
                        parent.paddingLeft,
                        parent.paddingTop,
                        parent.width - parent.paddingRight,
                        parent.height - parent.paddingBottom,
                    )
                } else {
                    android.graphics.Rect(0, 0, parent.width, parent.height)
                }
            if (!rect.intersect(clip)) return 0 to 0
            if (parent === root) break
            child = parent
            parent = parent.parent as? android.view.ViewGroup
        }
        return rect.width() to rect.height()
    }

    private fun offsetIn(
        root: View,
        v: View,
    ): Pair<Int, Int> {
        var x = 0
        var y = 0
        var cur: View? = v
        while (cur != null && cur !== root) {
            x += cur.left
            y += cur.top
            cur = cur.parent as? View
        }
        return x to y
    }

    @Test fun widgetMedium() = widget("widget_medium", R.layout.widget_medium, 330, 170)

    @Test fun widgetSmall() = widget("widget_small", R.layout.widget_small, 170, 170)

    /** The demo's widget; [tooFar]: with the app's too-far flag, a minute old for the trip's terminal (travel-time.md "The too-far flag"). */
    private fun widgetState(tooFar: Boolean): WidgetUiState {
        val usual = UiInputs(Demo.snapshot(), Demo.settings, emptyList(), Demo.now, "America/Los_Angeles", ClockFormat.H12)
        if (!tooFar) return widgetUiState(usual)
        val from = mainUiState(usual, null).route!!.from.id
        return widgetUiState(usual.copy(trips = TripsInputs(tooFarFlag = TooFarFlag(from, TravelMode.Walk, Demo.now.minusSeconds(60)))))
    }

    /** Too far to walk: when the boat departs over where it goes, and no leave time. */
    @Test fun widgetSmallTooFar() = widget("widget_small_too_far", R.layout.widget_small, 170, 170, checkFits = true, tooFar = true)

    @Test fun widgetMediumTooFar() = widget("widget_medium_too_far", R.layout.widget_medium, 330, 170, checkFits = true, tooFar = true)

    @Test fun widgetPickerPreview() = widget("widget_preview", R.layout.widget_preview, 170, 170)

    /** A real 4×2 cell on a Pixel is taller than the golden above: the content sits centred over the wave, no empty band. */
    @Test fun widgetMediumTall() = widget("widget_medium_tall", R.layout.widget_medium, 360, 230)

    /**
     * System font at 200 %, on a Pixel's real cells (2×2 ≈ 172 × 223 dp,
     * 4×2 ≈ 360 × 223 dp, measured on the emulator's launcher) and on a short
     * 4×2 (330 × 170) that only has room for the small stack: every line whole.
     */
    @Config(fontScale = 2f)
    @Test
    fun widgetMediumFont200() = widgetFor("widget_medium_font200", 360, 223, expect = R.layout.widget_medium)

    @Config(fontScale = 2f)
    @Test
    fun widgetShortWideFont200() = widgetFor("widget_short_wide_font200", 330, 170, expect = R.layout.widget_small)

    @Config(fontScale = 2f)
    @Test
    fun widgetSmallFont200() = widgetFor("widget_small_font200", 172, 223, expect = R.layout.widget_small)

    /** The fit check at the default font too, so it can't pass by checking nothing. */
    @Test fun widgetMediumFits() = widgetFor("widget_medium_pixel", 360, 223, expect = R.layout.widget_medium)

    /** The layout Android picks for the box (as the size map does on 12+), rendered and fit-checked. */
    private fun widgetFor(
        name: String,
        widthDp: Int,
        heightDp: Int,
        expect: Int,
    ) {
        val fontScale =
            ApplicationProvider
                .getApplicationContext<Context>()
                .resources.configuration.fontScale
        val layout = WidgetUpdater.layoutFor(widthDp.toFloat(), heightDp.toFloat(), fontScale)
        assertEquals(expect, layout)
        widget(name, layout, widthDp, heightDp, checkFits = true)
    }

    /** Wherever the medium layout is chosen, at every font scale, nothing in it is cut. */
    @Test
    fun theMediumLayoutIsOnlyChosenWhereItFits() {
        for (scale in listOf(1f, 1.15f, 1.3f, 2f)) {
            val min = WidgetUpdater.mediumMinSize(scale)
            for (extra in listOf(0, 40)) {
                fitsAt(scale, min.width.toInt() + extra, min.height.toInt())
                fitsAt(scale, min.width.toInt(), min.height.toInt() + extra)
            }
        }
    }

    /** With no leave time the destination stays at every font scale: it is all that is under the time. */
    @Test
    fun whereTheBoatGoesFitsAtEveryFontScale() {
        for (scale in listOf(1f, 1.15f, 1.3f, 2f)) {
            val min = WidgetUpdater.mediumMinSize(scale)
            fitsAt(scale, min.width.toInt(), min.height.toInt(), tooFar = true)
            fitsAt(scale, 172, 223, R.layout.widget_small, tooFar = true)
        }
    }

    private fun fitsAt(
        scale: Float,
        widthDp: Int,
        heightDp: Int,
        layout: Int = R.layout.widget_medium,
        tooFar: Boolean = false,
    ) {
        val base = ApplicationProvider.getApplicationContext<Context>()
        val context =
            base.createConfigurationContext(
                android.content.res
                    .Configuration(base.resources.configuration)
                    .apply { fontScale = scale },
            )
        val view = WidgetUpdater.render(context, widgetState(tooFar), layout).apply(context, FrameLayout(context))
        val px = context.resources.displayMetrics.density
        view.measure(
            View.MeasureSpec.makeMeasureSpec((widthDp * px).toInt(), View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec((heightDp * px).toInt(), View.MeasureSpec.EXACTLY),
        )
        view.layout(0, 0, view.measuredWidth, view.measuredHeight)
        assertEveryLineFits(view)
    }

    @Config(qualifiers = "+night")
    @Test
    fun widgetMediumDark() = widget("widget_medium_dark", R.layout.widget_medium, 330, 170)

    @Config(qualifiers = "+night")
    @Test
    fun widgetSmallDark() = widget("widget_small_dark", R.layout.widget_small, 170, 170)
}
