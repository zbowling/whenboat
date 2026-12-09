package dev.whenboat.app

import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.settings.AccessMode
import dev.whenboat.app.ui.Stepper
import dev.whenboat.app.ui.gettingThereWord
import dev.whenboat.app.ui.theme.WhenBoatTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import java.io.File

/**
 * Every minutes stepper (the reminder sheet's, Settings', the trip editor's,
 * parking) writes its value with the app language's own unit
 * (`minutes_short`), never a literal `min`: `15 分鐘`, `15 phút`. And the
 * reminder sheet's `Getting there (…)` names the way in the engine's word for
 * the language, never the settings' English wire value.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], qualifiers = "w393dp-h1200dp-xxhdpi")
class StepperUnitTest {
    @get:Rule val compose = createComposeRule()

    private fun show(value: Int) {
        compose.setContent { WhenBoatTheme(dark = false, highContrast = false) { Stepper("Boarding margin", value, {}) } }
    }

    @Test fun english() {
        show(15)
        compose.onNodeWithText("15 min").assertExists()
    }

    @Config(qualifiers = "b+zh+Hant-w393dp-h1200dp-xxhdpi")
    @Test
    fun traditionalChinese() {
        show(15)
        compose.onNodeWithText("15 分鐘").assertExists()
        compose.onNodeWithText("15 min").assertDoesNotExist()
    }

    @Config(qualifiers = "zh-w393dp-h1200dp-xxhdpi")
    @Test
    fun simplifiedChinese() {
        show(5)
        compose.onNodeWithText("5 分钟").assertExists()
    }

    @Config(qualifiers = "vi-w393dp-h1200dp-xxhdpi")
    @Test
    fun vietnamese() {
        show(20)
        compose.onNodeWithText("20 phút").assertExists()
    }

    /** No screen passes its own unit: the stepper takes none, and no source writes `"min"` for one. */
    @Test fun noScreenHardCodesTheUnit() {
        // Every flavor's sources (main, whenboat, woodstock), not the tests.
        val sources =
            File("src")
                .listFiles()
                .orEmpty()
                .filter { !it.name.startsWith("test") && !it.name.startsWith("androidTest") }
                .flatMap { File(it, "kotlin").walkTopDown().filter { f -> f.extension == "kt" }.toList() }
        assertFalse("no sources found", sources.isEmpty())
        for (f in sources) {
            assertFalse("$f passes a literal \"min\"", f.readText().contains("\"min\""))
        }
    }

    @Test fun theSheetNamesTheWayInTheLanguage() {
        assertEquals("walk", gettingThereWord(AccessMode.Walk, "en"))
        assertEquals("a pie", gettingThereWord(AccessMode.Walk, "es"))
        assertEquals("en bici", gettingThereWord(AccessMode.Bike, "es"))
        assertEquals("步行", gettingThereWord(AccessMode.Walk, "zh-Hant"))
        assertEquals("開車", gettingThereWord(AccessMode.Drive, "zh-Hant"))
        assertNull(gettingThereWord(AccessMode.Transit, "es"))
        assertNull(gettingThereWord(null, "es"))
    }
}
