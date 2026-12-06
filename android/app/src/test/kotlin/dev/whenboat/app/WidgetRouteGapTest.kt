package dev.whenboat.app

import android.content.Context
import android.view.View
import android.widget.FrameLayout
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.WidgetUiState
import dev.whenboat.app.ui.widgetUiState
import dev.whenboat.app.widget.WidgetUpdater
import dev.whenboat.core.engine.ClockFormat
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/**
 * The medium widget's TO name sits right under its `TO` caption, as it did
 * before Woodstock. A launcher reapplies each update to the views it already
 * shows, so the small gap a route without captions gets (Woodstock's) has to
 * be taken off again, or WhenBoat's first-run `Set up your commute` would
 * leave TO about 8 dp low once a commute is set, until the launcher inflated
 * the widget afresh.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class WidgetRouteGapTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val gap = (8 * context.resources.displayMetrics.density).toInt()

    private fun state(settings: AppSettings) =
        widgetUiState(UiInputs(Demo.snapshot(), settings, emptyList(), Demo.now, "America/Los_Angeles", ClockFormat.H12))

    private fun render(state: WidgetUiState) = WidgetUpdater.render(context, state, R.layout.widget_medium)

    private fun View.toName(): View = findViewById(R.id.widget_to_name)

    @Test
    fun aCommuteSetUpAfterTheFirstRunMessageKeepsToUnderItsCaption() {
        val setUp = state(AppSettings())
        assertEquals("Set up your commute", setUp.headline)
        assertNull(setUp.fromLabel)
        val commute = state(Demo.settings)
        assertNotNull(commute.fromLabel)

        val fresh = render(commute).apply(context, FrameLayout(context))
        assertEquals(0, fresh.toName().paddingTop)

        // The same views, as a launcher keeps them: first the message, then the commute.
        val shown = render(setUp).apply(context, FrameLayout(context))
        render(commute).reapply(context, shown)
        assertEquals(View.VISIBLE, shown.findViewById<View>(R.id.widget_to_label).visibility)
        assertEquals(fresh.toName().paddingTop, shown.toName().paddingTop)
    }

    @Test
    fun aRouteWithoutCaptionsGetsTheGapAndLosesItWithCaptions() {
        val commute = state(Demo.settings)
        val uncaptioned = commute.copy(fromLabel = null)

        val shown = render(uncaptioned).apply(context, FrameLayout(context))
        assertEquals(View.GONE, shown.findViewById<View>(R.id.widget_to_label).visibility)
        assertEquals(gap, shown.toName().paddingTop)

        render(commute).reapply(context, shown)
        assertEquals(0, shown.toName().paddingTop)

        render(uncaptioned).reapply(context, shown)
        assertEquals(gap, shown.toName().paddingTop)
    }
}
