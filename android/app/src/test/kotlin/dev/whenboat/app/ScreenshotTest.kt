package dev.whenboat.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import android.widget.FrameLayout
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.unit.Density
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.app.ui.widgetUiState
import dev.whenboat.app.widget.WidgetUpdater
import dev.whenboat.core.engine.ClockFormat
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

    @Test fun widgetMedium() = widget("widget_medium", R.layout.widget_medium, 320, 150)

    @Test fun widgetSmall() = widget("widget_small", R.layout.widget_small, 160, 80)

    @Test fun widgetPickerPreview() = widget("widget_preview", R.layout.widget_preview, 320, 150)

    @Config(qualifiers = "+night")
    @Test
    fun widgetMediumDark() = widget("widget_medium_dark", R.layout.widget_medium, 320, 150)
}
