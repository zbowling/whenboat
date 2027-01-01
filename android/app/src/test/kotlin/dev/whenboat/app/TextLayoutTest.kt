package dev.whenboat.app

import dev.whenboat.app.ui.FootnoteLink
import dev.whenboat.app.ui.dotLines
import dev.whenboat.app.ui.footnoteText
import dev.whenboat.app.ui.glued
import org.junit.Test
import kotlin.test.assertEquals

/** How the footnotes and the panel's detail are laid out: the engine's words, with only spaces made no-break. */
class TextLayoutTest {
    private val nbsp = "\u00A0"
    private val wj = "\u2060"

    /**
     * Every line broken at its dots keeps a number with its unit too, as
     * `forWrapping` does: the footnotes, Woodstock's footer and the detail
     * never break `8` / `分鐘`. The zh footnote's own segments, as the engine
     * gives them; the words are unchanged.
     */
    @Test
    fun theFootnotesAndTheDetailKeepANumberWithItsUnit() {
        val zh = "到碼頭 8 分鐘 · 2 分鐘緩衝 · 示範時刻表"
        val laid = "到碼頭 8${nbsp}分${wj}鐘 · 2${nbsp}分${wj}鐘緩衝 · 示範時刻表"
        assertEquals(laid, footnoteText(zh, emptyList()).text)
        // Each part, then the line it is drawn on.
        val parts = zh.split(" · ").map(::glued)
        assertEquals(listOf("到碼頭 8${nbsp}分${wj}鐘", "2${nbsp}分${wj}鐘緩衝", "示範時刻表"), parts)
        assertEquals(
            "8${nbsp}minuto papunta sa terminal + 2${nbsp}minutong palugit · 1${nbsp}mi",
            footnoteText("8 minuto papunta sa terminal + 2 minutong palugit · 1 mi", emptyList()).text,
        )
        // A link keeps its words (`©` with the name), and the parts around it are kept whole.
        val link = FootnoteLink("© OpenStreetMap contributors", "Copyright OpenStreetMap contributors", "https://example.org")
        assertEquals(
            "15–20${nbsp}min walk · ©${nbsp}OpenStreetMap contributors",
            footnoteText("15–20 min walk · © OpenStreetMap contributors", listOf(link))
                .text,
        )
        // The panel's detail.
        assertEquals(listOf("交通 31${nbsp}分${wj}鐘", "5:20${nbsp}PM 的船"), "交通 31 分鐘 · 5:20 PM 的船".split(" · ").map(::glued))
        assertEquals("arrives${nbsp}6:53", glued("arrives 6:53"))
        for (s in listOf(zh, "Leave work by 5:00 · 20 min walk")) {
            assertEquals(s, footnoteText(s, emptyList()).text.replace(nbsp, " ").replace(wj, ""), "the words are the engine's")
        }
    }

    /** A break falls at a dot, which goes with it; each line takes as many parts as fit. */
    @Test
    fun aLongLineBreaksAtItsDot() {
        val detail = "Next: tomorrow 7:10 AM ferry · leave by 7:00 AM"

        fun lines(maxWidth: Int) = dotLines(detail.split(" · "), maxWidth) { it.length }
        assertEquals(listOf(detail), lines(detail.length))
        assertEquals(listOf("Next: tomorrow 7:10 AM ferry", "leave by 7:00 AM"), lines(detail.length - 1))
        assertEquals(listOf("a · b", "c"), dotLines(listOf("a", "b", "c"), 6) { it.length })
    }
}
