package dev.whenboat.app

import android.content.Context
import android.content.res.Configuration
import android.os.LocaleList
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.locale.AppLanguage
import dev.whenboat.app.locale.engineLanguage
import dev.whenboat.app.ui.ChromeWords
import dev.whenboat.app.ui.ReminderDelivery
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.spokenReminder
import dev.whenboat.app.ui.spokenRoute
import dev.whenboat.app.ui.tileUiState
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.app.ui.widgetUiState
import dev.whenboat.app.ui.withTimeArticle
import dev.whenboat.core.engine.ClockFormat
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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

    /** Every `<string>` in [file]: name → (text, translatable). */
    private fun strings(file: File): Map<String, Pair<String, Boolean>> {
        val doc = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(file)
        val nodes = doc.documentElement.getElementsByTagName("string")
        return (0 until nodes.length).map { nodes.item(it) as Element }.associate {
            it.getAttribute("name") to (it.textContent to (it.getAttribute("translatable") != "false"))
        }
    }

    /**
     * The product name is never translated (root AGENTS.md: exactly
     * `WhenBoat` and `Woodstock by WhenBoat` in every language), never
     * `Woodstock por WhenBoat`. The strings that are the name are
     * untranslatable, so no language has its own copy of them, and no
     * translation names the product any other way.
     */
    @Test fun theProductNameIsNeverTranslated() {
        val names = setOf("app_name", "woodstock_by", "woodstock_full_name")
        val named = Regex("""Woodstock[^.。,，、:;!?]{0,12}WhenBoat""")
        res.forEach { dir ->
            val base = strings(dir.resolve("values/strings.xml"))
            names.filter { it in base }.forEach { assertEquals("$dir: $it is translatable", false, base.getValue(it).second) }
            translated.map { dir.resolve("$it/strings.xml") }.forEach { file ->
                val own = strings(file)
                assertEquals("$file has its own product name", emptySet<String>(), names.intersect(own.keys))
                own
                    .flatMap { (name, entry) -> named.findAll(entry.first).map { name to it.value }.toList() }
                    .forEach { (name, said) -> assertEquals("$file: $name", "Woodstock by WhenBoat", said) }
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

    /**
     * Spanish says `la 1:00` but `las 5:20` (`las 13:00`), so no translation
     * hard-codes the article before a time: it says `{time|art}`, and the
     * engine fills it from the time shown ([withTimeArticle]).
     */
    @Test fun aTimesArticleIsTheEnginesNeverHardCoded() {
        res.forEach { dir ->
            val text = dir.resolve("values-es/strings.xml").readText()
            val hardCoded = Regex("""\b(la|las) %\d+\${'$'}s""").findAll(text).map { it.value }.toList()
            assertEquals("$dir values-es: hard-coded articles", emptyList<String>(), hardCoded)
        }
        val config = Configuration(app.resources.configuration).apply { setLocales(LocaleList.forLanguageTags("es-MX")) }
        val es = app.createConfigurationContext(config).resources
        val words = ChromeWords.from(es)
        assertEquals("es", words.lang)
        assertEquals("recordatorio para la 1:00 p. m.", spokenReminder("1:00 p. m.", ReminderDelivery.OnTime, words))
        assertEquals("recordatorio hacia la 01:00", spokenReminder("01:00", ReminderDelivery.About, words))
        assertEquals(
            "recordatorio para las 13:00, pero el uso de batería está restringido",
            spokenReminder("13:00", ReminderDelivery.Restricted, words),
        )
        assertEquals("recordatorio para las 5:20 p. m.", spokenReminder("5:20 p. m.", ReminderDelivery.OnTime, words))

        fun shown(
            id: Int,
            time: String,
        ) = withTimeArticle("es", es.getString(id, time), time)
        assertEquals("Recordatorio para la 1:00 p. m.", shown(R.string.reminder_set_for, "1:00 p. m."))
        assertEquals("Recordatorio · hacia las 5:20 p. m.", shown(R.string.reminder_set_short_inexact, "5:20 p. m."))
        assertEquals("barco hacia la 1:20 a. m.", shown(R.string.trip_row_boat, "1:20 a. m."))
        assertEquals("tu elección a las 13:00", shown(R.string.trip_pick_at, "13:00"))
        assertTrue(shown(R.string.armed_but_silent, "1:00 p. m.").startsWith("Alerta programada para la 1:00 p. m., "))
        // English has no article: its words come back as they are.
        assertEquals("reminder set for 1:00 PM", spokenReminder("1:00 PM", ReminderDelivery.OnTime, ChromeWords.English))
        assertEquals("Reminder set for 1:00 PM", withTimeArticle("en", app.getString(R.string.reminder_set_for, "1:00 PM"), "1:00 PM"))
    }

    /** Chinese has its own comma and full stop, and what TalkBack hears is joined with them, never with English ones. */
    @Test fun heardListsAreJoinedWithTheLanguagesPunctuation() {
        val config = Configuration(app.resources.configuration).apply { setLocales(LocaleList.forLanguageTags("zh-Hant")) }
        val words = ChromeWords.from(app.createConfigurationContext(config).resources)
        val inputs =
            UiInputs(
                Demo.snapshot(),
                Demo.settings,
                listOf(Demo.reminder),
                Demo.now,
                "America/Los_Angeles",
                ClockFormat.H12,
                words = words,
                lang = "zh-Hant",
            )
        val main = mainUiState(inputs, null)
        assertEquals("下午5:20 的渡輪，下午5:00 前出發，下午5:45 抵達", main.rows.first().spokenDeparture)
        assertEquals("步行 15 分鐘，再加 5 分鐘緩衝。示範時刻表", main.footnoteSpoken)
        val row =
            timetableUiState(inputs, "sf-ferry-building", "alameda-seaplane", null).sections.flatMap { it.rows }.first {
                it.reminderAt !=
                    null
            }
        assertEquals("下午5:20 的渡輪，下午5:00 前出發，下午5:45 抵達，已設定下午5:00 的提醒", row.spoken)
        // Nothing heard keeps an English join.
        val route = spokenRoute(main.caption, main.fromName, main.toName, null, words)
        for (heard in listOf(route, widgetUiState(inputs).spoken, tileUiState(inputs).description, row.spoken)) {
            assertFalse(heard, Regex(", |\\. ").containsMatchIn(heard))
            assertTrue(heard, Regex("[，。]").containsMatchIn(heard))
        }
    }

    @Test fun theModelsEnglishWordsAreTheDefaultStrings() {
        val config = Configuration(app.resources.configuration).apply { setLocales(LocaleList.forLanguageTags("en-US")) }
        val english = ChromeWords.from(app.createConfigurationContext(config).resources)
        assertEquals(ChromeWords.English, english.copy(resources = null))
    }
}
