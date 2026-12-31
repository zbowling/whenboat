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
 * be taken off again, or WhenBoat's first-run `Pick your terminal` would
 * leave TO about 8 dp low once a trip is picked, until the launcher inflated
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
    fun aTripPickedAfterTheFirstRunMessageKeepsToUnderItsCaption() {
        val none = state(AppSettings.fresh())
        assertEquals("Pick your terminal", none.headline)
        assertNull(none.fromLabel)
        val trip = state(Demo.settings)
        assertNotNull(trip.fromLabel)

        val fresh = render(trip).apply(context, FrameLayout(context))
        assertEquals(0, fresh.toName().paddingTop)

        // The same views, as a launcher keeps them: first the message, then the trip.
        val shown = render(none).apply(context, FrameLayout(context))
        render(trip).reapply(context, shown)
        assertEquals(View.VISIBLE, shown.findViewById<View>(R.id.widget_to_label).visibility)
        assertEquals(fresh.toName().paddingTop, shown.toName().paddingTop)
    }

    @Test
    fun aRouteWithoutCaptionsGetsTheGapAndLosesItWithCaptions() {
        val trip = state(Demo.settings)
        val uncaptioned = trip.copy(fromLabel = null)

        val shown = render(uncaptioned).apply(context, FrameLayout(context))
        assertEquals(View.GONE, shown.findViewById<View>(R.id.widget_to_label).visibility)
        assertEquals(gap, shown.toName().paddingTop)

        render(trip).reapply(context, shown)
        assertEquals(0, shown.toName().paddingTop)

        render(uncaptioned).reapply(context, shown)
        assertEquals(gap, shown.toName().paddingTop)
    }
}
