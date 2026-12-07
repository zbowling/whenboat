package dev.whenboat.core

import dev.whenboat.core.engine.AdvisoryGlyph
import dev.whenboat.core.engine.AdvisoryInput
import dev.whenboat.core.engine.AdvisoryLabels
import dev.whenboat.core.engine.AdvisorySource
import dev.whenboat.core.engine.AdvisoryView
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.advisoryDismissKey
import dev.whenboat.core.engine.fnv1a32
import dev.whenboat.core.engine.pairRouteIds
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.selectAdvisories
import dev.whenboat.core.model.DayFile
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import kotlin.test.assertEquals

/** advisories/cases.json: every client family (`hashVectors`, `dismissKeys`, `routeIds`, `cases`). `serve` is the service's. */
@RunWith(Parameterized::class)
class AdvisoryFixtureTest(
    private val family: String,
    private val id: String,
    private val clock: ClockFormat,
) {
    companion object {
        private val doc by lazy { Fixtures.load("advisories/cases.json") }

        private fun list(family: String): List<JsonObject> =
            when (family) {
                "routeIds" -> doc["routeIds"]!!.jsonObject["cases"]!!.jsonArray.map { it.jsonObject }
                else -> doc[family]!!.jsonArray.map { it.jsonObject }
            }

        private fun idOf(
            family: String,
            c: JsonObject,
            i: Int,
        ) = c["id"].str ?: "$family-$i"

        @JvmStatic
        @Parameterized.Parameters(name = "{0}/{1} [{2}]")
        fun cases(): List<Array<Any>> =
            listOf("hashVectors", "dismissKeys", "routeIds").flatMap { f ->
                list(f).mapIndexed { i, c -> arrayOf<Any>(f, idOf(f, c, i), ClockFormat.H12) }
            } +
                list("cases").flatMap { c -> ClockFormat.entries.map { arrayOf<Any>("cases", c["id"].str!!, it) } }
    }

    private fun case(): JsonObject = list(family).withIndex().first { (i, c) -> idOf(family, c, i) == id }.value

    @Test
    fun matchesGolden() {
        val c = case()
        when (family) {
            "hashVectors" -> assertEquals(c["fnv1a32"].str, fnv1a32(c["input"].str!!))
            "dismissKeys" -> dismissKey(c)
            "routeIds" -> routeIds(c)
            else -> selection(c)
        }
    }

    private fun source(s: String?) = AdvisorySource.entries.first { it.wire == s }

    private fun dismissKey(c: JsonObject) {
        val key = advisoryDismissKey(c["region"].str!!, source(c["source"].str), c["id"].str!!, c["header"].str!!, c["description"].str)
        assertEquals(c["expect"].str, key)
    }

    private fun routeIds(c: JsonObject) {
        val days =
            doc["routeIds"]!!.jsonObject["days"]!!.jsonObject.values.map {
                Fixtures.json.decodeFromJsonElement(
                    DayFile.serializer(),
                    it,
                )
            }
        assertEquals(c["expect"]!!.jsonArray.map { it.str!! }, pairRouteIds(days, c["from"].str!!, c["to"].str!!))
    }

    private fun selection(c: JsonObject) {
        val v = c["view"]!!.jsonObject
        val sel =
            selectAdvisories(
                AdvisoryInput(
                    now = parseInstant(c["now"].str!!),
                    timeZone = doc["timeZone"].str!!,
                    clock = clock,
                    operatorName = doc["operatorName"].str!!,
                    view =
                        AdvisoryView(
                            v["region"].str!!,
                            v["from"].str!!,
                            v["to"].str!!,
                            v["routeIds"]!!.jsonArray.map { it.str!! },
                            operatorAlerts = v["operatorAlerts"]?.jsonPrimitive?.boolean ?: true,
                        ),
                    fetchedAt = c["fetchedAt"].str?.let(::parseInstant),
                    alerts = c["alerts"]!!.jsonArray,
                    dismissed = c["dismissed"]!!.jsonArray.map { it.str!! },
                ),
            )
        val e = c["expect"]!!.jsonObject
        assertEquals(e["banner"].str, sel.banner?.id, "banner")
        assertEquals(e["more"]!!.jsonPrimitive.int, sel.more, "more")
        assertEquals(e["moreLabel"].str, sel.moreLabel, "moreLabel")
        assertEquals(e["nextChange"].str?.let(::parseInstant), sel.nextChange, "nextChange")
        val h = if (clock == ClockFormat.H12) "h12" else "h24"
        val expected =
            e["list"]!!.jsonArray.map { it.jsonObject }.map { i ->
                listOf(
                    i["source"].str,
                    i["id"].str,
                    i["glyph"].str,
                    i["header"].str,
                    i["description"].str,
                    i["url"].str,
                    i["attribution"]!!.jsonObject[h].str,
                    i["dismissKey"].str,
                )
            }
        val actual =
            sel.list.map { i ->
                listOf(
                    i.source.wire,
                    i.id,
                    if (i.glyph == AdvisoryGlyph.NoService) "noService" else "info",
                    i.header,
                    i.description,
                    i.url,
                    i.attribution,
                    i.dismissKey,
                )
            }
        assertEquals(expected, actual, "list")
    }
}

/** The fixed banner words (`labels`). */
class AdvisoryLabelsTest {
    @Test
    fun labelsMatch() {
        val l = Fixtures.load("advisories/cases.json")["labels"]!!.jsonObject
        assertEquals(l["moreLink"].str, AdvisoryLabels.MORE_LINK)
        assertEquals(l["dismiss"].str, AdvisoryLabels.DISMISS)
        assertEquals(l["listTitle"].str, AdvisoryLabels.LIST_TITLE)
        assertEquals(l["noServiceGlyph"].str, AdvisoryLabels.NO_SERVICE_GLYPH)
    }
}
