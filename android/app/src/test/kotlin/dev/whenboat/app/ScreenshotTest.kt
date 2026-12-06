package dev.whenboat.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import android.widget.FrameLayout
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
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
import dev.whenboat.app.reminders.ArmOutcome
import dev.whenboat.app.reminders.ChannelState
import dev.whenboat.app.settings.AccessMode
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.ReminderSheetContent
import dev.whenboat.app.ui.SheetState
import dev.whenboat.app.ui.SheetView
import dev.whenboat.app.ui.TimetableScreen
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.app.ui.widgetUiState
import dev.whenboat.app.widget.WidgetUpdater
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ReminderSound
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * JVM screenshot tests (Robolectric native graphics + Roborazzi) at the fixed
 * fixture instant, Mon 2026-12-07 16:48 PT, on the synthetic demo timetable.
 * Goldens: app/src/test/screenshots. Record: ./gradlew :app:recordRoborazziDebug
 * Verify: ./gradlew :app:verifyRoborazziDebug
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class ScreenshotTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))

    private fun main(
        name: String,
        dark: Boolean = false,
        clock: ClockFormat = ClockFormat.H12,
        fontScale: Float = 1f,
        highContrast: Boolean = false,
    ) {
        val state =
            mainUiState(UiInputs(Demo.snapshot(), Demo.settings, listOf(Demo.reminder), Demo.now, "America/Los_Angeles", clock), null)
        compose.setContent {
            val d = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(d.density, fontScale)) {
                WhenBoatTheme(dark = dark, highContrast = highContrast) {
                    MainScreen(state, syncing = false, reduceMotion = true, actions = MainActions())
                }
            }
        }
        compose.onRoot().captureRoboImage("src/test/screenshots/$name.png", roborazziOptions = options)
    }

    @Test fun mainLight() = main("main_light")

    @Test fun mainDark() = main("main_dark", dark = true)

    @Test fun main24h() = main("main_24h", clock = ClockFormat.H24)

    @Test fun mainLargeFont() = main("main_font_200", fontScale = 2f)

    @Test fun mainHighContrast() = main("main_high_contrast", highContrast = true)

    @Test fun mainHighContrastDark() = main("main_high_contrast_dark", dark = true, highContrast = true)

    @Config(qualifiers = "w360dp-h740dp-xxhdpi")
    @Test
    fun mainNarrow() = main("main_narrow_360")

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
            TimetableScreen(timetableUiState(inputs(), "sf-ferry-building", "alameda-seaplane", null), onBack = {}, onRow = { _, _ -> })
        }

    @Test
    fun timetableDark() =
        screen("timetable_dark", dark = true) {
            TimetableScreen(timetableUiState(inputs(), "sf-ferry-building", "alameda-seaplane", null), onBack = {}, onRow = { _, _ -> })
        }

    /** The reminder sheet after the OS accepted the 5:00 PM horn alert for the 5:20. */
    private fun sheet(
        name: String,
        dark: Boolean,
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
            ReminderSheetContent(SheetView(st, board, Demo.now, ClockFormat.H12, Demo.reminder, emptyList()), {}, {}, {}, {})
        }
    }

    @Test fun reminderSheet() = sheet("reminder_sheet", dark = false)

    @Test fun reminderSheetDark() = sheet("reminder_sheet_dark", dark = true)

    private fun widget(
        name: String,
        layout: Int,
        widthDp: Int,
        heightDp: Int,
    ) {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val state = widgetUiState(UiInputs(Demo.snapshot(), Demo.settings, emptyList(), Demo.now, "America/Los_Angeles", ClockFormat.H12))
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
    }

    @Test fun widgetMedium() = widget("widget_medium", R.layout.widget_medium, 330, 170)

    @Test fun widgetSmall() = widget("widget_small", R.layout.widget_small, 170, 170)

    @Test fun widgetPickerPreview() = widget("widget_preview", R.layout.widget_preview, 330, 170)

    @Config(qualifiers = "+night")
    @Test
    fun widgetMediumDark() = widget("widget_medium_dark", R.layout.widget_medium, 330, 170)

    @Config(qualifiers = "+night")
    @Test
    fun widgetSmallDark() = widget("widget_small_dark", R.layout.widget_small, 170, 170)
}
