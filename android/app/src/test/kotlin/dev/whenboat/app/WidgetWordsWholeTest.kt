package dev.whenboat.app

import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.widget.wordsWhole
import dev.whenboat.core.engine.glanceLeave
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.math.ceil
import kotlin.test.assertEquals

/**
 * The widget's headline of words wraps at its spaces, never inside a Chinese
 * word: zh-Hans on a 24-hour clock drew `09:35 出` / `发` on the small widget
 * (store screenshots, 2026-12-09). Laid out by the platform's own line
 * breaker (native graphics), at a width that fits `09:35 出` and not the whole.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class WidgetWordsWholeTest {
    private val paint = TextPaint().apply { textSize = 72f }

    private fun lines(
        text: String,
        width: Int,
    ): List<String> {
        val layout =
            StaticLayout.Builder
                .obtain(text, 0, text.length, paint, width)
                .setAlignment(Layout.Alignment.ALIGN_NORMAL)
                .build()
        return (0 until layout.lineCount).map { text.substring(layout.getLineStart(it), layout.getLineEnd(it)).trim() }
    }

    @Test
    fun aChineseWordStaysWholeWhenItsHeadlineWraps() {
        for (lang in listOf("zh-Hans", "zh-Hant")) {
            val headline = glanceLeave(lang, "09:35")
            val time = headline.substringBefore(' ')
            val word = headline.substringAfter(' ')
            val width = ceil(paint.measureText("$time ${word.first()}")).toInt() + 2
            // The case is real: the plain text breaks inside the word at this width.
            assertEquals(listOf("$time ${word.first()}", word.drop(1)), lines(headline, width), "$lang: plain")
            val whole = headline.wordsWhole()
            assertEquals(listOf(time, word), lines(whole, width).map { it.replace("⁠", "") }, "$lang: words whole")
            assertEquals(headline, whole.replace("⁠", ""), "$lang: the engine's words, unchanged")
        }
    }

    @Test
    fun aSentenceWithNoSpaceIsLeftAsItIs() {
        assertEquals("今天没有更多渡轮", "今天没有更多渡轮".wordsWhole())
        assertEquals("Leave 9:35", "Leave 9:35".wordsWhole())
    }
}
