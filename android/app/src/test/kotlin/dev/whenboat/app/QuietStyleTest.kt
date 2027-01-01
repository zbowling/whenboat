// The terminal picker's map colors (docs/flows/terminal-picker.md).
package dev.whenboat.app

import dev.whenboat.app.ui.quietStyle
import dev.whenboat.app.ui.waterColor
import org.junit.Test
import kotlin.test.assertContains
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull

class QuietStyleTest {
    private val style =
        """{"version":8,"sources":{"b":{"type":"vector"}},"layers":[
        {"id":"background","type":"background","paint":{"background-color":"#123456"}},
        {"id":"boundaries_country","type":"line"},
        {"id":"buildings","type":"fill"},
        {"id":"landuse_park","type":"fill","paint":{"fill-color":"#123456","fill-opacity":0.5}},
        {"id":"roads_labels","type":"symbol","minzoom":9}]}"""

    @Test
    fun landAndWaterInQuietColorsWithNoNamesFarOut() {
        val quiet = assertNotNull(quietStyle(style, dark = false))
        assertContains(quiet, "\"sources\":{\"b\"")
        assertFalse("boundaries" in quiet || "buildings" in quiet || "#123456" in quiet, quiet)
        assertContains(quiet, "\"fill-opacity\":0.5")
        assertContains(quiet, "\"minzoom\":13.0")
        assertContains(assertNotNull(quietStyle(style, dark = true)), waterColor(dark = true))
    }

    @Test
    fun whatIsNotAStyleIsNoMap() {
        assertNull(quietStyle("<html>", dark = false))
    }
}
