package dev.whenboat.core

import dev.whenboat.core.engine.AdvisoryLabels
import dev.whenboat.core.engine.CONNECTIONS_NOTE
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Direction
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.LayoutFigure
import dev.whenboat.core.engine.PaceEstimate
import dev.whenboat.core.engine.PaceSteps
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.ReminderRequest
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.ReminderText
import dev.whenboat.core.engine.Spoken
import dev.whenboat.core.engine.SpokenGlance
import dev.whenboat.core.engine.Voice
import dev.whenboat.core.engine.WAVE_MOTION_FOOTER
import dev.whenboat.core.engine.WAVE_MOTION_LABEL
import dev.whenboat.core.engine.absoluteDate
import dev.whenboat.core.engine.advisoryLabels
import dev.whenboat.core.engine.alternativeLabel
import dev.whenboat.core.engine.captionName
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.connectionsNote
import dev.whenboat.core.engine.countdownLayout
import dev.whenboat.core.engine.dateLine
import dev.whenboat.core.engine.dayLabel
import dev.whenboat.core.engine.engineLanguages
import dev.whenboat.core.engine.fill
import dev.whenboat.core.engine.firstSentence
import dev.whenboat.core.engine.formIndex
import dev.whenboat.core.engine.fullTime
import dev.whenboat.core.engine.glanceLeave
import dev.whenboat.core.engine.glanceLeaveLayout
import dev.whenboat.core.engine.glanceText
import dev.whenboat.core.engine.matchLanguage
import dev.whenboat.core.engine.paceEffect
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.planReminder
import dev.whenboat.core.engine.reminderLine
import dev.whenboat.core.engine.sentences
import dev.whenboat.core.engine.spokenGlance
import dev.whenboat.core.engine.tr
import dev.whenboat.core.engine.waveMotionWords
import dev.whenboat.core.model.DateStatus
import dev.whenboat.core.model.DepartureBoard
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull

/**
 * service/fixtures/l10n/cases.json: the engine's text in each language, run
 * on the English cases' own inputs with `lang` (docs/localization.md), plus
 * the catalog's own rules. web/test/l10n.test.ts runs the same cases.
 */
class L10nFixtureTest {
    private val doc = Fixtures.load("l10n/cases.json")
    private val pt = "America/Los_Angeles"

    private fun clockOf(key: String?) = if (key == "h24") ClockFormat.H24 else ClockFormat.H12

    private fun strings(e: JsonElement?): List<String?> = e!!.jsonArray.map { it.str }

    /** A live line as `{ text, spoken }`, or null. */
    private fun words(l: JsonElement): JsonElement =
        (l as? JsonObject)?.let { JsonObject(it.filterKeys { k -> k == "text" || k == "spoken" }) } ?: l

    @Test
    fun listsTheCatalogsLanguages() = assertEquals(strings(doc["languages"]), engineLanguages)

    @Test
    fun answers() {
        val cases = doc["answers"]!!.jsonObject["cases"]!!.jsonArray.map { it.jsonObject }
        assertEquals(true, cases.isNotEmpty())
        for (c in cases) {
            val id = c["id"].str
            val sc = Fixtures.load("scenarios/${c["scenario"].str}.json")
            val board = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), sc["board"]!!)
            val lang = c["lang"].str!!
            val a =
                computeAnswer(
                    board,
                    parseInstant(sc["now"].str!!),
                    Fixtures.scenarioPlan(sc),
                    sc["deviceTimeZone"].str!!,
                    clockOf(c["clock"].str),
                    here = Fixtures.here(sc["here"]),
                    lang = lang,
                )
            val e = c["expect"]!!.jsonObject
            assertEquals(sc["expect"]!!.jsonObject["state"].str, a.state.wire(), "$id state")
            val t = e["text"]!!.jsonObject
            assertEquals(t["headline"].str, a.text.headline, "$id headline")
            assertEquals(t["detail"].str, a.text.detail, "$id detail")
            assertEquals(t["next"].str, a.text.next, "$id next")
            assertEquals(strings(t["notes"]), a.text.notes, "$id notes")
            assertEquals(t["zoneNote"].str, a.text.zoneNote, "$id zoneNote")
            e["spoken"]?.let { assertEquals(it.str, a.spoken, "$id spoken") }
            (e["footnote"] as? JsonObject)?.let { f ->
                assertEquals(strings(f["text"]), a.footnote.map { it.text }, "$id footnote text")
                assertEquals(strings(f["spoken"]), a.footnote.map { it.spoken }, "$id footnote spoken")
            }
            (e["row"] as? JsonObject)?.let { r ->
                val row = a.rows.first()
                assertEquals(
                    listOf(r["status"].str, r["spoken"].str, r["arrival"].str, r["arrivalSpoken"].str),
                    listOf(row.text, row.spoken, row.arrival, row.arrivalSpoken),
                    "$id row",
                )
            }
        }
    }

    @Test
    fun labels() {
        val l = doc["labels"]!!.jsonObject

        fun each(name: String) = l[name]!!.jsonArray.map { it.jsonObject }
        for (c in each("fullTime")) {
            for (clock in ClockFormat.entries) {
                assertEquals(
                    c["expect"]!!.jsonObject[Fixtures.clockKey(clock)].str,
                    fullTime(parseInstant(c["at"].str!!), pt, clock, c["lang"].str!!),
                    "fullTime ${c["at"].str} ${c["lang"].str}",
                )
            }
        }
        for (c in each("absoluteDate")) {
            assertEquals(c["expect"].str, absoluteDate(c["date"].str!!, c["lang"].str!!), "absoluteDate $c")
        }
        for (c in each("dayLabel")) {
            assertEquals(c["expect"].str, dayLabel(c["date"].str!!, c["today"].str!!, c["lang"].str!!), "dayLabel $c")
        }
        for (c in each("dateLines")) {
            val status = DateStatus.entries.first { it.wire() == c["status"].str }
            assertEquals(c["expect"].str, dateLine(c["date"].str!!, status, c["today"].str!!, c["lang"].str!!), "dateLine $c")
        }
        for (c in each("alternatives")) {
            for (clock in ClockFormat.entries) {
                assertEquals(
                    c["expect"]!!.jsonObject[Fixtures.clockKey(clock)].str,
                    alternativeLabel(
                        parseInstant(c["departure"].str!!),
                        parseInstant(c["now"].str!!),
                        c["timeZone"].str!!,
                        clock,
                        c["lang"].str!!,
                    ),
                    "alternativeLabel $c [$clock]",
                )
            }
        }
        for (c in each("reminderLines")) {
            for (clock in ClockFormat.entries) {
                assertEquals(
                    c["expect"]!!.jsonObject[Fixtures.clockKey(clock)].str,
                    reminderLine(
                        c["from"].str!!,
                        c["to"].str!!,
                        parseInstant(c["departure"].str!!),
                        parseInstant(c["fireAt"].str!!),
                        pt,
                        clock,
                        c["lang"].str!!,
                    ),
                    "reminderLine $c [$clock]",
                )
            }
        }
        // The apps' own words with `{time|art}`, filled by the engine (never a hard-coded `las`).
        for (c in each("fill")) {
            val params = c["params"]!!.jsonObject.mapValues { it.value.str!! }
            assertEquals(c["expect"].str, fill(c["lang"].str!!, c["template"].str!!, params), "fill $c")
        }
    }

    @Test
    fun reminders() {
        val english = Fixtures.load("reminders/cases.json")["cases"]!!.jsonArray.map { it.jsonObject }
        for (c in doc["reminders"]!!.jsonObject["cases"]!!.jsonArray.map { it.jsonObject }) {
            val r = english.first { it["id"].str == c["case"].str }
            val plan = r["plan"]!!.jsonObject
            val out =
                planReminder(
                    Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), r["board"]!!),
                    ReminderRequest(
                        r["sailingId"].str!!,
                        Plan(plan["accessMinutes"]!!.jsonPrimitive.int, plan["marginMinutes"]!!.jsonPrimitive.int),
                        if (r["sound"].str == "horn") ReminderSound.Horn else ReminderSound.Quiet,
                    ),
                    parseInstant(r["now"].str!!),
                    clockOf(c["clock"].str),
                    c["lang"].str!!,
                )
            val t = c["expect"]!!.jsonObject
            assertEquals(
                ReminderText(t["title"].str, t["body"].str, t["confirmation"].str, t["summary"].str, t["message"].str),
                out.text,
                "${c["case"].str} ${c["lang"].str}",
            )
        }
    }

    @Test
    fun live() {
        val live = LiveFixtureTest()
        for (c in doc["live"]!!.jsonObject["cases"]!!.jsonArray.map { it.jsonObject }) {
            val out = live.liveOut(c["group"].str!!, c["case"].str!!, clockOf(c["clock"].str), c["lang"].str!!)
            val k = out.content!!.face
            val got =
                JsonObject(
                    mapOf(
                        "ferry" to live.line(k.ferry),
                        "route" to live.line(k.route),
                        "lead" to live.line(k.big.lead),
                        "arrival" to live.line(k.arrival?.line),
                        // A line's words only: its timer and plain form are the English case's own.
                        "lines" to JsonArray(k.lines.map { words(live.line(it)) }),
                        "spoken" to JsonPrimitive(k.spoken),
                    ),
                )
            // Not every case has the whole sentence.
            val expect = c["expect"]!!.jsonObject
            assertEquals(expect, JsonObject(got.filterKeys { it != "spoken" || it in expect }), "${c["case"].str} ${c["lang"].str}")
        }
    }

    @Test
    fun pace() {
        for (c in doc["pace"]!!.jsonObject["cases"]!!.jsonArray.map { it.jsonObject }) {
            val b = c["band"]!!.jsonObject
            val band = PaceEstimate(b["hiMinutes"]!!.jsonPrimitive.int, b["floorMinutes"]!!.jsonPrimitive.int)
            val e = c["expect"]
            val want = (e as? JsonObject)?.let { Spoken(it["text"].str!!, it["spoken"].str!!) }
            assertEquals(want, paceEffect(band, c["pace"].str, c["lang"].str!!), "pace $c")
        }
    }

    @Test
    fun glance() {
        for (c in doc["glance"]!!.jsonObject["cases"]!!.jsonArray.map { it.jsonObject }) {
            val sc = Fixtures.load("scenarios/${c["scenario"].str}.json")
            val board = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), sc["board"]!!)
            val now = parseInstant(sc["now"].str!!)
            val plan = Fixtures.scenarioPlan(sc)
            val lang = c["lang"].str!!
            for (clock in ClockFormat.entries) {
                val label = "${c["scenario"].str} $lang $clock"
                val answer = computeAnswer(board, now, plan, sc["deviceTimeZone"].str!!, clock, lang = lang)
                val g = glanceText(answer, clock, lang)
                val e = c["expect"]!!.jsonObject[Fixtures.clockKey(clock)]!!.jsonObject
                assertEquals(e["title"].str to e["ferry"].str, g.title to g.ferry, label)
                val heard = e["spoken"]!!.jsonObject
                val spoken = SpokenGlance(heard["title"].str!!, heard["detail"].str!!, heard["next"].str)
                assertEquals(spoken, spokenGlance(answer, board, plan, clock, now, lang), label)
            }
        }
    }

    @Test
    fun picksOneOnlyForExactlyOne() {
        assertEquals("one", formIndex("1"))
        assertEquals("one", formIndex("1:20"))
        assertEquals("one", formIndex("01:20"))
        assertEquals("one", formIndex("下午1:20"))
        assertEquals("other", formIndex("11"))
        assertEquals("other", formIndex("1.5"))
        assertEquals("other", formIndex("13:20"))
        assertEquals("other", formIndex("0"))
        assertEquals("other", formIndex("none"))
    }

    @Test
    fun refusesAnUnknownKeyOrAMissingPlaceholder() {
        assertFailsWith<IllegalStateException> { tr("es", "no.such.key") }
        assertFailsWith<IllegalStateException> { tr("es", "answer.leaveInMin") }
    }

    @Test
    fun matchesTheRidersPreferredLanguages() {
        assertEquals("es", matchLanguage(listOf("es-MX", "en-US")))
        assertEquals("zh-Hant", matchLanguage(listOf("zh-TW")))
        assertEquals("zh-Hant", matchLanguage(listOf("zh-HK")))
        assertEquals("zh-Hant", matchLanguage(listOf("zh-Hant-US")))
        assertEquals("zh-Hant", matchLanguage(listOf("zh_MO")))
        assertEquals("zh-Hans", matchLanguage(listOf("zh-CN")))
        assertEquals("zh-Hans", matchLanguage(listOf("zh")))
        assertEquals("zh-Hans", matchLanguage(listOf("zh-Hans-HK")))
        assertEquals("tl", matchLanguage(listOf("fil-PH")))
        assertEquals("tl", matchLanguage(listOf("tl")))
        assertEquals("vi", matchLanguage(listOf("vi-VN")))
        assertEquals("vi", matchLanguage(listOf("fr-FR", "vi")))
        assertEquals("en", matchLanguage(listOf("fr-FR")))
        assertEquals("en", matchLanguage(emptyList()))
    }

    @Test
    fun keepsTheEnglishConstantsEqualToTheEnCatalog() {
        val labels = advisoryLabels("en")
        assertEquals(
            listOf(AdvisoryLabels.MORE_LINK, AdvisoryLabels.DISMISS, AdvisoryLabels.LIST_TITLE, AdvisoryLabels.NO_SERVICE_GLYPH),
            listOf(labels.moreLink, labels.dismiss, labels.listTitle, labels.noServiceGlyph),
        )
        assertEquals(CONNECTIONS_NOTE, connectionsNote("en"))
        assertEquals(WAVE_MOTION_LABEL, waveMotionWords("en").label)
        assertEquals(WAVE_MOTION_FOOTER, waveMotionWords("en").footer)
        val v = Voice.fixedSentences("en")
        assertEquals(
            listOf(Voice.DEMO, Voice.SAILING_GONE, Voice.NO_ALERT, Voice.TERMINAL_GONE, Voice.WHICH_WAY),
            listOf(v.demo, v.sailingGone, v.noAlert, v.terminalGone, v.whichWay),
        )
        assertEquals(PaceSteps.ALL, PaceSteps.inLanguage("en"))
        for (g in GettingThere.entries) {
            assertEquals(g.label, g.label("en"))
            assertEquals(g.line, g.line("en"))
        }
    }

    @Test
    fun translatesEveryPaceStepAndGettingThereChoice() {
        for (lang in engineLanguages) {
            assertEquals(PaceSteps.ALL.size, PaceSteps.inLanguage(lang).size)
            for (g in GettingThere.entries) g.label(lang)
        }
    }

    @Test
    fun endsSentencesAsTheLanguageDoes() {
        assertEquals("A. B.", sentences("en", listOf("A", "B")))
        assertEquals("A。B。", sentences("zh-Hant", listOf("A", "B")))
        assertEquals("Sal a las 6:50 a. m. Otra.", sentences("es", listOf("Sal a las 6:50 a. m.", "Otra")))
        assertEquals("Sal a las 6:50 a. m.", firstSentence("es", "Sal a las 6:50 a. m. Otra opción."))
        assertEquals("Leave here in 12 minutes", firstSentence("en", "Leave here in 12 minutes. Leave by 5:00 PM."))
        assertEquals("12 分鐘後從這裡出發", firstSentence("zh-Hant", "12 分鐘後從這裡出發。17:00 前出發。"))
    }

    @Test
    fun `layouts split the engine's words in every language and rejoin exactly`() {
        val en = countdownLayout("Leave here in 1 hr 15 min")!!
        assertEquals("Leave here in", en.lead)
        assertEquals(listOf(LayoutFigure("1", "hr"), LayoutFigure("15", "min")), en.figures)
        assertEquals("Sal de aquí en", countdownLayout("Sal de aquí en 12 min", "es")!!.lead)
        assertEquals(listOf(LayoutFigure("2", "giờ")), countdownLayout("Đi từ đây sau 2 giờ", "vi")!!.figures)
        assertNull(countdownLayout("12 分鐘後從這裡出發", "zh-Hant"))
        assertEquals("Leave 5th Ave in", countdownLayout("Leave 5th Ave in 1 hr 15 min")!!.lead)
        assertEquals("Leave in", countdownLayout("Leave in 12 min")!!.lead)
        assertEquals("Sal de 5 Palmas en", countdownLayout("Sal de 5 Palmas en 12 min", "es")!!.lead)
        assertNull(countdownLayout("12 分鐘後從家出發", "zh-Hant"))
        assertNull(countdownLayout("Leave now"))
        assertNull(countdownLayout("Leave at 6:50"))
        assertNull(countdownLayout("Leave here in 12 min", "es"))
        assertEquals("Leave" to "5:00", glanceLeaveLayout(glanceLeave("en", "5:00")))
        assertEquals("Sal a las" to "5:00", glanceLeaveLayout(glanceLeave("es", "5:00"), "es"))
        assertNull(glanceLeaveLayout(glanceLeave("zh-Hans", "5:00"), "zh-Hans"))
        assertNull(glanceLeaveLayout("Leave now"))
        for (d in Direction.entries) assertEquals(d.captionName, d.captionName(ENGLISH))
        assertEquals("MAÑANA", Direction.Morning.captionName("es"))
        for (lang in engineLanguages) {
            val c = countdownLayout(tr(lang, "answer.leaveInHrMin", "h" to 1, "m" to 5), lang) ?: continue
            assertEquals(
                tr(lang, "answer.leaveInHrMin", "h" to 1, "m" to 5),
                (listOf(c.lead) + c.figures.map { "${it.number} ${it.unit}" }).joinToString(" "),
            )
        }
    }

    private fun DateStatus.wire() = Fixtures.json.encodeToJsonElement(DateStatus.serializer(), this).str
}
