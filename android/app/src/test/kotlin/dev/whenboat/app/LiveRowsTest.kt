package dev.whenboat.app

import dev.whenboat.app.data.LiveOperator
import dev.whenboat.app.data.Vessel
import dev.whenboat.app.data.WireJson
import dev.whenboat.app.ui.IdleGroup
import dev.whenboat.app.ui.LiveWords
import dev.whenboat.app.ui.byRoute
import dev.whenboat.app.ui.keepsReport
import dev.whenboat.app.ui.reportAge
import dev.whenboat.app.ui.share.shareable
import dev.whenboat.app.ui.vesselLine
import dev.whenboat.app.ui.withAge
import dev.whenboat.core.engine.parseInstant
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** service/fixtures/live-map/rows.json: the Live boats list, a boat's line and the status line (docs/flows/live-boats.md). */
class LiveRowsTest {
    private val doc = WireJson.parseToJsonElement(TestFixtures.text("live-map/rows.json")).jsonObject
    private val names = doc.getValue("names").jsonObject.mapValues { it.value.jsonPrimitive.content }

    /** Each string as its own name and what goes where in it. */
    private val words =
        LiveWords(
            dockedLeaves = "dockedLeaves at=%1\$s time=%2\$s to=%3\$s",
            dockedTo = "dockedTo at=%1\$s to=%2\$s",
            arrived = "arrived at=%1\$s",
            toVia = "toVia to=%1\$s next=%2\$s time=%3\$s",
            toDue = "toDue to=%1\$s time=%2\$s",
            to = "to to=%1\$s",
            idleAt = "idleAt at=%1\$s",
            eventAt = "eventAt at=%1\$s",
            eventFrom = "eventFrom from=%1\$s",
            idle = "idle",
            waiting = "waiting at=%1\$s time=%2\$s to=%3\$s",
            seen = "seen %1\$d",
        )

    /** Runs each case of [group]. */
    private fun each(
        group: String,
        check: (name: String, case: JsonObject) -> Unit,
    ) {
        val cases =
            doc
                .getValue(group)
                .jsonObject
                .getValue("cases")
                .jsonArray
                .map { it.jsonObject }
        assertTrue(cases.isNotEmpty())
        cases.forEach { check("$group ${it["id"]?.jsonPrimitive?.content ?: it}", it) }
    }

    private fun JsonObject.vessel() = WireJson.decodeFromJsonElement<Vessel>(getValue("vessel"))

    private fun JsonObject.text(key: String) = get(key)?.jsonPrimitive?.contentOrNull

    private fun JsonObject.millis(key: String) = parseInstant(getValue(key).jsonPrimitive.content).toEpochMilli()

    @Test
    fun lines() =
        each("lines") { id, c ->
            val expect = c.getValue("expect").jsonObject
            val args = expect.getValue("args").jsonObject.map { (k, v) -> "$k=${v.jsonPrimitive.content}" }
            val gate = expect.text("gate")?.let { " · Gate\u00A0$it" }.orEmpty()
            val said = (listOf(expect.text("line")) + args).joinToString(" ") + gate
            assertEquals(said, vesselLine(c.vessel(), { names[it] }, { it }, words), id)
        }

    @Test
    fun seen() =
        each("seen") { id, c ->
            val at = "2026-12-07T10:15:00-08:00"
            val now = parseInstant(at).plusSeconds(c.getValue("seconds").jsonPrimitive.long).toEpochMilli()
            val minutes = c.text("minutes")
            assertEquals(if (minutes == null) "to" else "to · seen $minutes", withAge("to", at, now, words), id)
        }

    @Test
    fun aBoatSeenAtATimeNothingCanReadHasNoAge() = assertEquals("to", withAge("to", "soon", 0, words))

    @Test
    fun ages() =
        each("ages") { id, c ->
            val observed = 1_000_000L
            val now = observed + c.getValue("milliseconds").jsonPrimitive.long
            assertEquals(c.getValue("seconds").jsonPrimitive.int, reportAge(observed, now), id)
        }

    @Test
    fun keeps() =
        each("keeps") { id, c ->
            val expect = c.getValue("expect").jsonPrimitive.boolean
            assertEquals(expect, keepsReport(c.millis("fetchedAt"), c.text("observedAt"), c.millis("now")), id)
        }

    private fun JsonElement.boats() = jsonObject.getValue("boats").jsonArray.map { it.jsonPrimitive.content }

    @Test
    fun groups() =
        each("groups") { id, c ->
            val vessels = WireJson.decodeFromJsonElement<List<Vessel>>(c.getValue("vessels"))
            val operators = c["operators"]?.let { WireJson.decodeFromJsonElement<List<LiveOperator>>(it) }.orEmpty()
            val (routes, events, idle) = byRoute(vessels, operators)
            val expect = c.getValue("expect").jsonObject
            assertEquals(
                expect.getValue("routes").jsonArray.map { it.jsonObject }.map { r ->
                    listOf("id", "name", "color", "operator").map { r.text(it) } to r.boats()
                },
                routes.map { r -> listOf(r.id, r.name, r.color, r.operator) to r.boats.map { it.id } },
                id,
            )

            fun expected(key: String) = expect.getValue(key).jsonArray.map { it.jsonObject.text("operator") to it.boats() }

            fun shown(groups: List<IdleGroup>) = groups.map { g -> g.operator to g.boats.map { it.id } }
            assertEquals(expected("events"), shown(events), "$id: events")
            assertEquals(expected("idle"), shown(idle), "$id: idle")
        }

    @Test
    fun shareable() =
        each("shareable") { id, c ->
            val got = shareable(c.vessel(), { names[it] }, c.millis("now"))
            val expect = c.getValue("expect").jsonObject
            assertEquals(expect.text("dock"), got.dock, id)
            val arrival = expect.getValue("arrival").takeUnless { it is JsonNull }?.jsonObject
            assertEquals(
                arrival?.let { a -> listOf("id", "place", "due").map { a.text(it) } },
                got.arrival?.let { listOf(it.id, it.place, it.due) },
                id,
            )
        }
}
