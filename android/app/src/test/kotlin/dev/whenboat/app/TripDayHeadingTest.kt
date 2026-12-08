package dev.whenboat.app

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.locale.currentEngineLanguage
import dev.whenboat.app.ui.tripRows
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.TripEntry
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import java.time.LocalDate

/**
 * The remembered trips' day headings (docs/localization.md): a device in a
 * language the app doesn't support falls back to English and gets English
 * headings (`Monday, December 7`), never English words around another
 * locale's day names (`lundi, décembre 7`). Other languages use the engine
 * catalog's date, as the web board does.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class TripDayHeadingTest {
    private val app: Context = ApplicationProvider.getApplicationContext()
    private val today = LocalDate.of(2026, 12, 9)

    private fun headings(lang: String): List<String> {
        fun entry(date: String) = TripEntry(date, null, TripDemo.SF, TripDemo.SEAPLANE, 1005, 1005, 1040, false, false, null, false)
        return tripRows(
            listOf(entry("2026-12-09"), entry("2026-12-08"), entry("2026-12-07")),
            Demo.snapshot(),
            ClockFormat.H12,
            app.resources,
            today,
            lang,
        ).map { it.day }
    }

    private val english = listOf("Today", "Yesterday", "Monday, December 7")

    @Test
    @Config(qualifiers = "fr-rFR")
    fun aFrenchDeviceGetsEnglishHeadings() {
        assertEquals("en", currentEngineLanguage(app))
        assertEquals(english, headings(currentEngineLanguage(app)))
    }

    @Test
    @Config(qualifiers = "de-rDE")
    fun aGermanDeviceGetsEnglishHeadings() {
        assertEquals("en", currentEngineLanguage(app))
        assertEquals(english, headings(currentEngineLanguage(app)))
    }

    @Test
    @Config(qualifiers = "en-rUS")
    fun englishIsUnchanged() {
        assertEquals(english, headings("en"))
    }

    @Test
    @Config(qualifiers = "es-rUS")
    fun spanishUsesTheEngineCatalog() {
        assertEquals("es", currentEngineLanguage(app))
        assertEquals(listOf("Hoy", "Ayer", "lun 7 dic"), headings(currentEngineLanguage(app)))
    }
}
