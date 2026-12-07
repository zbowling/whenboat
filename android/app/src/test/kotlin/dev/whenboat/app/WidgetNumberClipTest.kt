package dev.whenboat.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.TextView
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.widget.WidgetUpdater
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * The widgets' big number is tracked tight (`letterSpacing="-0.035"`) in a
 * `wrap_content` TextView. By default a view draws nothing outside itself:
 * a parent clips each child to the child's bounds, and TextView clips its text
 * to its content box. Two platform behaviours decide whether the number's ink
 * stays inside that box:
 *
 * - Android 15 and later (API 35+, what Robolectric's native text runs) take
 *   the tracking off the two ends of a line, so the ink sits inside the
 *   measured width. [drawnAsThisPlatformLaysItOut] renders that for real.
 * - Android 10 to 14 (API 29–34: minSdk is 29) put half the tracking on each
 *   side of every glyph, the first and last included. With a negative value
 *   the line starts half a tracking step left of the view and its last glyph
 *   ends that much nearer the right edge, so a digit with almost no side
 *   bearing (the `4` of `4:05`) lost its edge. No API 29–34 runtime is
 *   available to these tests, so [asAndroid10To14LaysItOut] draws the same
 *   laid-out text moved by that half step each way, through the clip the
 *   view tree really has (TextView's content box widened by its shadow
 *   radius, and the bounds of every view whose parent clips its children, up
 *   to the widget's edge), and expects every pixel of it.
 *
 * As apple TrackedTextTests does for SwiftUI: cut to the frame and uncut must
 * be the same ink.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], qualifiers = "w411dp-h891dp-xxhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class WidgetNumberClipTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val margin = 24

    private val texts = (0..9).flatMap { d -> listOf("5:1$d", "$d:05", "1$d:45") } + listOf("17:20", "No boats today", "Leave now")

    private fun count(b: Bitmap): Int {
        val px = IntArray(b.width * b.height)
        b.getPixels(px, 0, b.width, 0, 0, b.width, b.height)
        return px.count { it ushr 24 != 0 }
    }

    /** The laid-out text alone, moved [dx] px, with room all round: every pixel of its ink. */
    private fun whole(
        tv: TextView,
        dx: Float = 0f,
    ): Int {
        val b = Bitmap.createBitmap(tv.width + 2 * margin, tv.height + 2 * margin, Bitmap.Config.ARGB_8888)
        Canvas(b).apply {
            translate(margin + tv.totalPaddingLeft + dx, (margin + tv.totalPaddingTop).toFloat())
            tv.paint.color = tv.currentTextColor
            tv.layout.draw(this)
        }
        return count(b)
    }

    /**
     * What the view tree lets through of the number's line, as x from and to
     * in the text view's own coordinates: TextView.onDraw's clip (the content
     * box, widened each side by the shadow radius), then, going up, each view
     * whose parent clips its children is cut to its own bounds, and the
     * widget's root to its own.
     */
    private fun visible(tv: TextView): Pair<Float, Float> {
        var from = tv.compoundPaddingLeft - tv.shadowRadius
        var to = tv.width - tv.compoundPaddingRight + tv.shadowRadius
        var child: View = tv
        var left = 0f // child's left edge, in the text view's coordinates
        while (true) {
            // The widget's root is cut to its own bounds by the launcher's host view.
            val root = child.id == R.id.widget_root
            if (root || (child.parent as ViewGroup).clipChildren) {
                from = max(from, left)
                to = min(to, left + child.width)
            }
            if (root) break
            left -= child.left
            child = child.parent as View
        }
        return from to to
    }

    /** The same text moved [dx] px, through the clip it has on a home screen ([visible]). */
    private fun cut(
        tv: TextView,
        dx: Float,
    ): Int {
        val (from, to) = visible(tv)
        val b = Bitmap.createBitmap(tv.width + 2 * margin, tv.height + 2 * margin, Bitmap.Config.ARGB_8888)
        Canvas(b).apply {
            translate(margin.toFloat(), margin.toFloat())
            clipRect(from, -margin.toFloat(), to, (tv.height + margin).toFloat())
            translate(tv.totalPaddingLeft + dx, tv.totalPaddingTop.toFloat())
            tv.paint.color = tv.currentTextColor
            tv.layout.draw(this)
        }
        return count(b)
    }

    private fun big(
        layout: Int,
        text: String,
        widthDp: Int,
        fontScale: Float,
    ): TextView {
        val config =
            android.content.res
                .Configuration(context.resources.configuration)
                .apply { this.fontScale = fontScale }
        val scaled = context.createConfigurationContext(config).apply { setTheme(R.style.Theme_WhenBoat) }
        val root = View.inflate(scaled, layout, FrameLayout(scaled)).let { (it as FrameLayout).getChildAt(0) }
        val tv = root.findViewById<TextView>(R.id.widget_big)
        tv.text = text
        val px = scaled.resources.displayMetrics.density
        root.measure(
            View.MeasureSpec.makeMeasureSpec((widthDp * px).toInt(), View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec((170 * px).toInt(), View.MeasureSpec.EXACTLY),
        )
        root.layout(0, 0, root.measuredWidth, root.measuredHeight)
        return tv
    }

    /** Every line is inside the view's content box, and no line is left out. */
    private fun fits(tv: TextView): Boolean {
        val l = tv.layout
        val room = tv.width - tv.compoundPaddingLeft - tv.compoundPaddingRight
        return l.lineCount <= tv.maxLines &&
            l.height <= tv.height &&
            (0 until l.lineCount).all { ceil(l.getLineWidth(it)) <= room }
    }

    private fun each(
        layout: Int,
        widthDp: Int,
        cutOff: (TextView, String) -> String?,
    ) {
        var checked = 0
        val lost =
            listOf(1f, 2f).flatMap { scale ->
                texts.mapNotNull { text ->
                    val tv = big(layout, text, widthDp, scale)
                    assertTrue(whole(tv) > 0, "\"$text\" drew nothing")
                    // Text too big for the widget at this font size is another matter (ScreenshotTest's `…Fits` cases).
                    if (!fits(tv)) return@mapNotNull null
                    checked++
                    cutOff(tv, text)?.let { "$it (font scale $scale, a ${tv.width} px view)" }
                }
            }
        assertTrue(checked > texts.size, "only $checked cases fit")
        assertEquals(emptyList(), lost)
    }

    /** What this platform (API 35+ text layout) really draws: the view's own drawing against the uncut text. */
    private fun drawnAsThisPlatformLaysItOut(
        layout: Int,
        widthDp: Int,
    ) = each(layout, widthDp) { tv, text ->
        val drawn = Bitmap.createBitmap(tv.width, tv.height, Bitmap.Config.ARGB_8888).also { tv.draw(Canvas(it)) }
        val lost = whole(tv) - count(drawn)
        if (lost == 0) null else "\"$text\" loses $lost px of ink"
    }

    /** Half the tracking at each end of the line, as API 29–34 place it. */
    private fun asAndroid10To14LaysItOut(
        layout: Int,
        widthDp: Int,
    ) = each(layout, widthDp) { tv, text ->
        assertTrue(tv.letterSpacing < 0, "the number is tracked tight")
        val half = ceil(abs(tv.letterSpacing) * tv.textSize / 2)
        val left = whole(tv, -half) - cut(tv, -half)
        val right = whole(tv, half) - cut(tv, half)
        if (left == 0 && right == 0) null else "\"$text\" loses $left px of ink at its left edge and $right px at its right"
    }

    /**
     * Third review 2026-12-06: the Android 10–14 fix leans on TextView widening
     * its clip by the shadow radius, which is raw pixels, not dp. The number
     * needs half a tracking step of it. The worst case is the picker preview,
     * whose 52sp follows the system font scale (up to 2.0) on the densest
     * bucket (640 dpi): 0.0175 × 52 × 2.0 × 4 = 7.3 px of the 8. The live
     * widgets set their size in code, capped at [WidgetUpdater.MAX_TEXT_SCALE].
     * A larger number, cap or tracking must fail here, not on a rider's Android
     * 12 home screen.
     */
    @Test
    fun theShadowRadiusCoversHalfATrackingStepAtTheLargestSizeAndDensity() {
        val worstFontScale = 2f
        val worstDensityDpi = 640
        // Font scale 1 here: Android 14+ scales large sp sizes by less than the font scale, while
        // Android 10 to 13 (the platforms this is for) scale them in full, so the worst case is
        // worked out from the layout's own size, not read from a scaled view.
        val config =
            android.content.res
                .Configuration(context.resources.configuration)
                .apply {
                    fontScale = 1f
                    densityDpi = worstDensityDpi
                }
        val dense = context.createConfigurationContext(config).apply { setTheme(R.style.Theme_WhenBoat) }
        val density = worstDensityDpi / 160f
        for (layout in listOf(R.layout.widget_small, R.layout.widget_medium, R.layout.widget_preview)) {
            val tv = View.inflate(dense, layout, FrameLayout(dense)).findViewById<TextView>(R.id.widget_big)
            val name = context.resources.getResourceEntryName(layout)
            assertTrue(tv.letterSpacing < 0, "$name: the number is tracked tight")
            assertEquals(WidgetUpdater.TIME_SP * density, tv.textSize, "$name: the layout's size is TIME_SP")
            // As the layout says it, at the largest system font (the picker preview is never resized in code).
            val asInflated = ceil(abs(tv.letterSpacing) * tv.textSize * worstFontScale / 2)
            assertTrue(tv.shadowRadius >= asInflated, "$name: shadowRadius ${tv.shadowRadius} px < half a tracking step $asInflated px")
            // As the provider sizes a live widget: TIME_SP dp times the capped font scale.
            val inCode = ceil(abs(tv.letterSpacing) * WidgetUpdater.TIME_SP * WidgetUpdater.MAX_TEXT_SCALE * density / 2)
            assertTrue(tv.shadowRadius >= inCode, "$name: shadowRadius ${tv.shadowRadius} px < $inCode px at the capped scale")
            // The shadow is only there to widen the clip: fully transparent, so it draws nothing, and
            // not the colour 0, which TextView takes to mean "no shadow" and then doesn't widen for.
            assertEquals(0, tv.shadowColor ushr 24, "$name: the shadow is transparent")
            assertTrue(tv.shadowColor != 0, "$name: a shadow colour of 0 is no shadow at all")
        }
    }

    @Test fun smallDrawsItsWholeNumber() = drawnAsThisPlatformLaysItOut(R.layout.widget_small, 170)

    @Test fun mediumDrawsItsWholeNumber() = drawnAsThisPlatformLaysItOut(R.layout.widget_medium, 330)

    @Test fun pickerPreviewDrawsItsWholeNumber() = drawnAsThisPlatformLaysItOut(R.layout.widget_preview, 170)

    @Test fun smallKeepsItsWholeNumberOnAndroid10To14() = asAndroid10To14LaysItOut(R.layout.widget_small, 170)

    @Test fun mediumKeepsItsWholeNumberOnAndroid10To14() = asAndroid10To14LaysItOut(R.layout.widget_medium, 330)

    @Test fun pickerPreviewKeepsItsWholeNumberOnAndroid10To14() = asAndroid10To14LaysItOut(R.layout.widget_preview, 170)
}
