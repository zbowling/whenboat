package dev.whenboat.app

import android.content.Context
import android.view.View
import android.widget.FrameLayout
import android.widget.TextView
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.ui.FerryParts
import dev.whenboat.app.ui.LeaveParts
import dev.whenboat.app.ui.WidgetUiState
import dev.whenboat.app.widget.WidgetUpdater
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * The small widget's leave time is one line that must show whole: a
 * five-character time (`09:35` on a 24-hour clock, `10:10` on any) was wider
 * than a phone's 2×2 at 52 sp and lost its end (`09:3`, the vi store
 * screenshots, 2026-12-09). Laid out by the platform (native graphics) at the
 * widths a launcher gives the small stack.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], qualifiers = "w411dp-h891dp-xxhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class WidgetTimeFitTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()

    private fun state(time: String) =
        WidgetUiState(
            headline = "Leave $time",
            detail = null,
            leave = LeaveParts("Leave", time),
            ferry = FerryParts("10:10 ferry", "to San Francisco"),
            fromLabel = null,
            fromName = null,
            toName = null,
            next = null,
            demo = false,
            deepLink = "whenboat://board",
            nextUpdate = null,
        )

    /** The time's TextView laid out in a small widget [widthDp] wide. */
    private fun laidOut(
        time: String,
        widthDp: Float?,
        boxDp: Int,
    ): TextView {
        val view = WidgetUpdater.render(context, state(time), R.layout.widget_small, widthDp = widthDp).apply(context, FrameLayout(context))
        val px = context.resources.displayMetrics.density
        view.measure(
            View.MeasureSpec.makeMeasureSpec((boxDp * px).toInt(), View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec((150 * px).toInt(), View.MeasureSpec.EXACTLY),
        )
        view.layout(0, 0, view.measuredWidth, view.measuredHeight)
        return view.findViewById(R.id.widget_big)
    }

    @Test
    fun aFiveCharacterTimeShowsWholeInASmallWidget() {
        // The case is real: at 52 sp (no width known) `09:35` is wider than a 140 dp widget's line.
        val unfitted = laidOut("09:35", null, 140)
        assertTrue(unfitted.paint.measureText("09:35") > unfitted.width + 0.5f, "09:35 at 52 sp fits 140 dp: the case tests nothing")
        for (width in listOf(110, 120, 140, 160)) {
            for (time in listOf("09:35", "10:10", "17:15", "9:35", "12:00")) {
                val tv = laidOut(time, width.toFloat(), width)
                val line = tv.layout.getLineWidth(0)
                assertEquals(1, tv.layout.lineCount, "$time at $width dp: one line")
                assertTrue(
                    tv.paint.measureText(time) <= tv.width + 0.5f,
                    "$time at $width dp: ${tv.paint.measureText(time)} px in ${tv.width} px",
                )
                assertTrue(tv.layout.getEllipsisCount(0) == 0 && line <= tv.width + 0.5f, "$time at $width dp is cut")
            }
        }
    }

    @Test
    fun aTimeThatFitsKeepsItsSize() {
        val sp = WidgetUpdater.TIME_SP * context.resources.displayMetrics.density
        // A Pixel's 2x2 (about 140 dp): `9:35` fits at 52 sp, as it always did; with no width known, 52 sp too.
        assertEquals(sp, laidOut("9:35", 140f, 140).textSize, 0.01f)
        assertEquals(sp, laidOut("09:35", null, 170).textSize, 0.01f)
        assertTrue(laidOut("09:35", 140f, 140).textSize < sp, "09:35 at 140 dp isn't made smaller")
    }
}
