package dev.whenboat.app

import androidx.compose.ui.graphics.Color
import dev.whenboat.app.ui.FootnoteLink
import dev.whenboat.app.ui.detailWithDot
import dev.whenboat.app.ui.footnoteText
import dev.whenboat.app.ui.glued
import org.junit.Test
import kotlin.test.assertEquals

/** How the footnotes and the panel's detail are laid out: the engine's words, with only spaces made no-break. */
class TextLayoutTest {
    /**
     * The footnotes and the panel's detail keep a number with its unit too
     * (review of store-app-fixes, 2026-12-09: only `forWrapping` did, so
     * WhenBoat's footnote, Woodstock's footer and the detail line could still
     * break `8` / `分鐘`). The zh footnote's own segments, as the engine
     * gives them; the words are unchanged.
     */
    @Test
    fun theFootnotesAndTheDetailKeepANumberWithItsUnit() {
        val nbsp = "\u00A0"
        val wj = "\u2060"
        val zh = "到碼頭 8 分鐘 · 2 分鐘緩衝 · 示範時刻表"
        val laid = "到碼頭 8${nbsp}分${wj}鐘$nbsp· 2${nbsp}分${wj}鐘緩衝$nbsp· 示範時刻表"
        // WhenBoat's footnote and the reminder sheet's caption (`FootnoteText`).
        assertEquals(laid, footnoteText(zh, emptyList()).text)
        // Woodstock's footer (`DotSeparatedText`): each part, then the line it is drawn on.
        val parts = zh.split(" · ").map(::glued)
        assertEquals(listOf("到碼頭 8${nbsp}分${wj}鐘", "2${nbsp}分${wj}鐘緩衝", "示範時刻表"), parts)
        assertEquals(
            "8${nbsp}minuto papunta sa terminal + 2${nbsp}minutong palugit · 1${nbsp}mi",
            footnoteText("8 minuto papunta sa terminal + 2 minutong palugit · 1 mi", emptyList(), separator = " · ")
                .text,
        )
        // A link keeps its words (`©` with the name), and the parts around it are kept whole.
        val link = FootnoteLink("© OpenStreetMap contributors", "Copyright OpenStreetMap contributors", "https://example.org")
        assertEquals(
            "15–20${nbsp}min walk$nbsp· ©${nbsp}OpenStreetMap contributors",
            footnoteText("15–20 min walk · © OpenStreetMap contributors", listOf(link))
                .text,
        )
        // The panel's detail line (`detailWithDot`).
        assertEquals(
            "交通 31${nbsp}分${wj}鐘$nbsp· 5:20${nbsp}PM 的船",
            detailWithDot("交通 31 分鐘 · 5:20 PM 的船", Color.Blue)
                .text,
        )
        for (s in listOf(zh, "Leave work by 5:00 · 20 min walk")) {
            assertEquals(s, footnoteText(s, emptyList()).text.replace(nbsp, " ").replace(wj, ""), "the words are the engine's")
        }
    }
}
