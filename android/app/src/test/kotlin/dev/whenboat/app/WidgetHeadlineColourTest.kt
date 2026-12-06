package dev.whenboat.app

import android.content.Context
import android.content.res.Configuration
import android.widget.FrameLayout
import android.widget.TextView
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.widgetUiState
import dev.whenboat.app.widget.WidgetUpdater
import dev.whenboat.core.engine.ClockFormat
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull

/**
 * The widget's headline colour is set on every update (a launcher reapplies
 * updates to the views it shows, so Woodstock's yellow leave time can't stay
 * on a later headline). WhenBoat's is a colour resource the launcher resolves,
 * so its leave time still follows light and dark mode, as before.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class WidgetHeadlineColourTest {
    @Test
    fun theLeaveTimeFollowsLightAndDarkMode() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val state = widgetUiState(UiInputs(Demo.snapshot(), Demo.settings, emptyList(), Demo.now, "America/Los_Angeles", ClockFormat.H12))
        assertNotNull(state.leave)
        val night =
            context.createConfigurationContext(
                Configuration(context.resources.configuration).apply {
                    uiMode = Configuration.UI_MODE_NIGHT_YES or (uiMode and Configuration.UI_MODE_NIGHT_MASK.inv())
                },
            )
        for (layout in listOf(R.layout.widget_small, R.layout.widget_medium)) {
            val views = WidgetUpdater.render(context, state, layout)

            fun headline(c: Context) = views.apply(c, FrameLayout(c)).findViewById<TextView>(R.id.widget_big).currentTextColor
            assertEquals(context.getColor(R.color.ink), headline(context))
            assertEquals(night.getColor(R.color.ink), headline(night))
            assertNotEquals(headline(context), headline(night))
        }
    }
}
