package dev.whenboat.app

import android.content.Context
import android.content.res.Configuration
import android.os.LocaleList
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.locale.AppLanguage
import dev.whenboat.app.locale.engineLanguage
import dev.whenboat.app.ui.ChromeWords
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.w3c.dom.Element
import java.io.File
import java.util.Locale
import javax.xml.parsers.DocumentBuilderFactory

/**
 * docs/localization.md on Android: every translated strings.xml has the
 * default's names and placeholders, `values-tl` and `values-fil` say the
 * same, the language helper follows the matching rule, Android resolves
 * each script and region to the right folder, and the English copy of the
 * models' words ([ChromeWords]) is the strings.xml one.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class LocalizationTest {
    private val app: Context = ApplicationProvider.getApplicationContext()

    // Unit tests run in app/.
    private val res = listOf(File("src/main/res"), File("src/woodstock/res"))
    private val translated = listOf("values-es", "values-b+zh+Hant", "values-zh", "values-tl", "values-fil", "values-vi")

    /** name → placeholders per entry (`string:x`, `plurals:x`, `array:x:7`), translatable ones only. */
    private fun entries(file: File): Map<String, Set<String>> {
        val doc = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(file)
        val out = linkedMapOf<String, Set<String>>()
        val nodes = doc.documentElement.childNodes
        val elements = (0 until nodes.length).mapNotNull { nodes.item(it) as? Element }
        for (e in elements.filter { it.getAttribute("translatable") != "false" }) {
            val name = e.getAttribute("name")
            when (e.tagName) {
                "string" -> {
                    out["string:$name"] = placeholders(e.textContent)
                }

                "plurals" -> {
                    val items = e.getElementsByTagName("item")
                    // Languages have different quantities; every one carries the same placeholders.
                    out["plurals:$name"] = (0 until items.length).map { placeholders(items.item(it).textContent) }.toSet().single()
                }

                "string-array" -> {
                    out["array:$name:${e.getElementsByTagName("item").length}"] = emptySet()
                }
            }
        }
        return out
    }

    private fun placeholders(text: String): Set<String> = Regex("""%(\d+)\$[-0-9]*([sd])""").findAll(text).map { it.value }.toSet()

    @Test fun everyTranslationHasTheDefaultsNamesAndPlaceholders() {
        res.forEach { dir ->
            val base = entries(dir.resolve("values/strings.xml"))
            translated.forEach { folder ->
                val file = dir.resolve("$folder/strings.xml")
                assertTrue("$file is missing", file.isFile)
                val other = entries(file)
                assertEquals("$file: names", base.keys, other.keys)
                base.forEach { (name, args) -> assertEquals("$file: $name", args, other[name]) }
            }
        }
    }

    @Test fun tagalogAndFilipinoAreTheSame() {
        res.forEach { dir ->
            assertEquals(dir.resolve("values-tl/strings.xml").readText(), dir.resolve("values-fil/strings.xml").readText())
        }
    }

    @Test fun localesConfigListsEveryLanguageOfThePicker() {
        val text = File("src/main/res/xml/locales_config.xml").readText()
        val listed = Regex("""android:name="([^"]+)"""").findAll(text).map { it.groupValues[1] }.toList()
        assertEquals(AppLanguage.entries.mapNotNull { it.tag }, listed)
    }

    @Test fun matchingFollowsTheDocsRule() {
        val cases =
            mapOf(
                "en-US" to "en",
                "en-GB" to "en",
                "es" to "es",
                "es-MX" to "es",
                "es-419" to "es",
                "zh-TW" to "zh-Hant",
                "zh-HK" to "zh-Hant",
                "zh-MO" to "zh-Hant",
                "zh-Hant" to "zh-Hant",
                "zh-Hant-US" to "zh-Hant",
                "zh-CN" to "zh-Hans",
                "zh-SG" to "zh-Hans",
                "zh" to "zh-Hans",
                "zh-Hans-HK" to "zh-Hans",
                "fil" to "tl",
                "fil-PH" to "tl",
                "tl" to "tl",
                "vi-VN" to "vi",
                "fr-FR" to "en",
                "ja" to "en",
            )
        cases.forEach { (tag, id) -> assertEquals(tag, id, engineLanguage(tag)) }
    }

    @Test fun theFirstSupportedPreferredLanguageWins() {
        assertEquals("es", engineLanguage(listOf(Locale.forLanguageTag("fr-FR"), Locale.forLanguageTag("es-US"), Locale.US)))
        assertEquals("en", engineLanguage(listOf(Locale.forLanguageTag("de"), Locale.forLanguageTag("ja"))))
        assertEquals("en", engineLanguage(emptyList()))
    }

    @Test fun thePickerShowsEachLanguageInItsOwnName() {
        assertEquals(
            listOf(null, "English", "Español", "繁體中文", "简体中文", "Tagalog", "Tiếng Việt"),
            AppLanguage.entries.map { it.nativeName },
        )
        assertEquals(AppLanguage.TraditionalChinese, AppLanguage.ofTag("zh-TW"))
        assertEquals(AppLanguage.Tagalog, AppLanguage.ofTag("fil-PH"))
        assertEquals(AppLanguage.System, AppLanguage.ofTag(null))
        assertEquals(AppLanguage.System, AppLanguage.ofTag("fr"))
        assertEquals(AppLanguage.System, AppLanguage.ofTag("de-DE"))
        assertEquals(AppLanguage.English, AppLanguage.ofTag("en-GB"))
        assertEquals("en", engineLanguage("en-GB"))
    }

    private fun stringIn(
        tag: String,
        id: Int,
    ): String {
        val config = Configuration(app.resources.configuration).apply { setLocales(LocaleList.forLanguageTags(tag)) }
        return app.createConfigurationContext(config).getString(id)
    }

    @Test fun androidResolvesEachLanguageToItsFolder() {
        val settings =
            mapOf(
                "en-US" to "Settings",
                "es-MX" to "Ajustes",
                "zh-TW" to "設定",
                "zh-HK" to "設定",
                "zh-Hant" to "設定",
                "zh-CN" to "设置",
                "zh" to "设置",
                "zh-Hans" to "设置",
                "fil-PH" to "Mga Setting",
                "tl" to "Mga Setting",
                "vi-VN" to "Cài đặt",
                "fr-FR" to "Settings",
            )
        settings.forEach { (tag, word) -> assertEquals(tag, word, stringIn(tag, R.string.settings)) }
    }

    @Test fun theModelsEnglishWordsAreTheDefaultStrings() {
        val config = Configuration(app.resources.configuration).apply { setLocales(LocaleList.forLanguageTags("en-US")) }
        val english = ChromeWords.from(app.createConfigurationContext(config).resources)
        assertEquals(ChromeWords.English, english.copy(resources = null))
    }
}
