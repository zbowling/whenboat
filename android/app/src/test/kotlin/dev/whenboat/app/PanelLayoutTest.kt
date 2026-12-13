package dev.whenboat.app

import androidx.compose.ui.unit.dp
import dev.whenboat.app.ui.glance
import dev.whenboat.app.ui.twoColumns
import org.junit.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** The Horizon OS panel's size rules (docs/design/horizon-os.md, "Layout"); phones never change. */
class PanelLayoutTest {
    @Test
    fun twoColumnsOnlyInAWideHorizonOsPanel() {
        assertTrue(twoColumns(1024.dp, 640.dp, horizonOs = true))
        assertTrue(twoColumns(720.dp, 480.dp, horizonOs = true))
        assertFalse(twoColumns(719.dp, 640.dp, horizonOs = true))
        assertFalse(twoColumns(1024.dp, 479.dp, horizonOs = true))
        // A tablet or a phone on its side keeps one column.
        assertFalse(twoColumns(1280.dp, 800.dp, horizonOs = false))
    }

    @Test
    fun glanceOnlyInAShortHorizonOsPanel() {
        assertTrue(glance(359.dp, horizonOs = true))
        assertFalse(glance(360.dp, horizonOs = true))
        // A phone on its side (about 360dp tall) keeps the full screen.
        assertFalse(glance(320.dp, horizonOs = false))
    }
}
