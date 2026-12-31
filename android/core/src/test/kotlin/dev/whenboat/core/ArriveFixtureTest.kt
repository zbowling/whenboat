package dev.whenboat.core

import dev.whenboat.core.engine.Answer
import dev.whenboat.core.engine.Arrive
import dev.whenboat.core.engine.ArriveBy
import dev.whenboat.core.engine.ArriveKind
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.PlaceLeg
import dev.whenboat.core.engine.PlaceMinutes
import dev.whenboat.core.engine.RoutedPaths
import dev.whenboat.core.engine.Spoken
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.arriveByLabel
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.computeArriving
import dev.whenboat.core.engine.firstTime
import dev.whenboat.core.engine.likelyWay
import dev.whenboat.core.engine.nextTimeOfDay
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.placeMinutes
import dev.whenboat.core.engine.routedMinutes
import dev.whenboat.core.engine.routerPoint
import dev.whenboat.core.engine.stepTime
import dev.whenboat.core.engine.useInstead
import dev.whenboat.core.engine.useLabel
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.TravelTable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.int
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** The boat that gets there by a time (docs/domain/arrive-by.md), against arrive/cases.json. */
class ArriveFixtureTest {
    private val doc = Fixtures.load("arrive/cases.json")

    private fun group(name: String) = doc[name]!!.jsonObject["cases"]!!.jsonArray.map { it.jsonObject }

    private fun JsonElement?.orNull(): JsonObject? = this as? JsonObject

    private fun words(
        e: JsonElement?,
        clock: ClockFormat,
    ): Spoken? =
        e
            .orNull()
            ?.get(Fixtures.clockKey(clock))
            ?.jsonObject
            ?.let { Spoken(it["text"].str!!, it["spoken"].str!!) }

    private fun matches(
        name: String,
        e: JsonObject,
        a: Arrive,
        clock: ClockFormat,
    ) {
        val key = Fixtures.clockKey(clock)
        assertEquals(words(e["by"], clock), a.by, "$name by")
        assertEquals(e["kind"].str, a.kind.name.lowercase(), "$name kind")
        assertEquals(e["reason"].str, a.reason?.key, "$name reason")
        assertEquals(e["sailingId"].str, a.sailingId, "$name sailingId")
        assertEquals(e["thereAt"].str?.let(::parseInstant), a.thereAt, "$name thereAt")
        assertEquals(words(e["there"], clock), a.there, "$name there")
        assertEquals(words(e["next"], clock), a.next, "$name next")
        val p = e["problem"].orNull()
        assertEquals(words(p?.get("title"), clock), a.problem?.title, "$name title")
        assertEquals(words(p?.get("aboard"), clock), a.problem?.aboard, "$name aboard")
        assertEquals(words(p?.get("soonest"), clock), a.problem?.soonest, "$name soonest")
        assertEquals(words(p?.get("row"), clock), a.problem?.row, "$name row")
        e["listed"]?.jsonArray?.let { listed -> assertEquals(listed.map { it.str }, a.listed, "$name listed") }
        e["rows"]?.jsonArray?.map { it.jsonObject }?.let { rows ->
            assertEquals(
                rows.map { r ->
                    listOf(
                        r["sailingId"].str,
                        r["kind"].str,
                        r["time"]!!.jsonObject[key].str,
                        r["diff"].str,
                        r["spoken"]!!.jsonObject[key].str,
                    )
                },
                a.rows.map { listOf(it.sailingId, it.kind.name.lowercase(), it.time, it.diff, it.spoken) },
                "$name rows",
            )
        }
    }

    /** The answer and the lines beside it are always about one boat. */
    private fun matchesAnswer(
        name: String,
        e: JsonObject,
        answer: Answer,
        arrive: Arrive,
        clock: ClockFormat,
    ) {
        if (arrive.sailingId != null) assertEquals(arrive.sailingId, answer.primary?.sailingId, "$name answer")
        val a = e["answer"].orNull() ?: return
        assertEquals(a["state"].str, answer.state.wire(), "$name state")
        assertEquals(a["primary"].str, answer.primary?.sailingId, "$name primary")
        assertEquals(a["headline"]!!.jsonObject[Fixtures.clockKey(clock)].str, answer.text.headline, "$name headline")
    }

    @Test
    fun matchesGolden() {
        for (c in doc["cases"]!!.jsonArray.map { it.jsonObject }) {
            for (clock in ClockFormat.entries) {
                val name = "${c["id"].str} [$clock]"
                val sc = Fixtures.load("scenarios/${c["scenario"].str}.json")
                val board = Fixtures.caseBoard(c, sc)
                val plan = Fixtures.casePlan(c, sc)
                val here = Fixtures.here(sc["here"])
                val now = parseInstant((c["now"] ?: sc["now"]).str!!)
                val by = c["arriveBy"]!!.jsonObject
                val arriveBy =
                    ArriveBy(parseInstant(by["at"].str!!), parseInstant(by["setAt"].str!!), by["afterMinutes"]!!.jsonPrimitive.int)
                val zone = sc["deviceTimeZone"].str!!
                val lang = c["lang"].str ?: "en"
                val (answer, arrive) =
                    computeArriving(board, now, plan, arriveBy, zone, clock, here = here, lang = lang, picked = c["picked"].str)
                val e = c["expect"].orNull()
                if (e == null) {
                    assertNull(arrive, name)
                    assertEquals(computeAnswer(board, now, plan, zone, clock, here = here), answer, name)
                    continue
                }
                matches(name, e, arrive!!, clock)
                matchesAnswer(name, e, answer, arrive, clock)
                assertEquals(arrive.kind == ArriveKind.None, arrive.sailingId == null, name)
            }
        }
    }

    @Test
    fun minutesToAndFromAPlace() {
        val tables = Fixtures.load("travel/cases.json")["tables"]!!.jsonObject
        for (c in group("minutes")) {
            val table = c["table"].str?.let { Fixtures.json.decodeFromJsonElement(TravelTable.serializer(), tables[it]!!) }
            val (lat, lon) = c["point"]!!.jsonArray.map { it.jsonPrimitive.long }
            val leg = if (c["leg"].str == "to") PlaceLeg.To else PlaceLeg.After
            val parking = c["parking"]?.takeIf { it !is JsonNull }?.jsonPrimitive?.int
            val found = placeMinutes(table, c["terminal"].str!!, TravelMode.of(c["mode"].str)!!, lat, lon, leg, c["pace"].str, parking)
            assertPlaceMinutes(c, found)
        }
    }

    @Test
    fun minutesFromTheRoutersAnswer() {
        val tables = Fixtures.load("travel/cases.json")["tables"]!!.jsonObject
        for (c in group("routed")) {
            val table = c["table"].str?.let { Fixtures.json.decodeFromJsonElement(TravelTable.serializer(), tables[it]!!) }
            val routed = c["routed"].orNull()?.let { Fixtures.json.decodeFromJsonElement(RoutedPaths.serializer(), it) }
            val leg = if (c["leg"].str == "to") PlaceLeg.To else PlaceLeg.After
            val parking = c["parking"]?.takeIf { it !is JsonNull }?.jsonPrimitive?.int
            val found = routedMinutes(table, c["terminal"].str!!, TravelMode.of(c["mode"].str)!!, routed, leg, c["pace"].str, parking)
            assertPlaceMinutes(c, found)
        }
    }

    @Test
    fun thePointAQuestionCarries() {
        for (c in group("question")) {
            val (lat, lon) = c["point"]!!.jsonArray.map { it.jsonPrimitive.int }
            assertEquals(c["expect"].str, routerPoint(lat, lon), c["id"].str)
        }
    }

    private fun assertPlaceMinutes(
        c: JsonObject,
        found: PlaceMinutes,
    ) {
        val e = c["expect"]!!.jsonObject
        when (found) {
            is PlaceMinutes.Found -> assertEquals((e["minutes"] as? JsonPrimitive)?.int, found.minutes, c["id"].str)
            is PlaceMinutes.Off -> assertEquals(e["off"].str, found.reason.name.replaceFirstChar { it.lowercase() }, c["id"].str)
        }
    }

    @Test
    fun leavingFromAPlaceTheRiderSet() {
        for (c in group("origin")) {
            val sc = Fixtures.load("scenarios/${c["scenario"].str}.json")
            val board = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), sc["board"]!!)
            val plan = Fixtures.scenarioPlan(sc).copy(placeLabel = c["placeLabel"].str, origin = true)
            val a = computeAnswer(board, parseInstant(sc["now"].str!!), plan, sc["deviceTimeZone"].str!!, ClockFormat.H12)
            assertEquals(c["headline"].str, a.text.headline, c["id"].str)
            c["spoken"].str?.let { assertEquals(it, a.spoken, c["id"].str) }
        }
    }

    @Test
    fun theSheetsLineNamesTheDay() {
        for (c in group("dayLine")) {
            val (at, now) = listOf("at", "now").map { parseInstant(c[it].str!!) }
            val said = arriveByLabel(at, now, "America/Los_Angeles", ClockFormat.H12, c["lang"].str ?: "en", always = true)
            assertEquals(Spoken(c["expect"].str!!, c["expect"].str!!), said, c["id"].str)
        }
    }

    @Test
    fun theTimeOfferedInstead() {
        for (c in group("instead")) {
            val sc = Fixtures.load("scenarios/${c["scenario"].str}.json")
            val board = Fixtures.caseBoard(c, sc)
            val now = parseInstant(c["now"].str!!)
            val by = ArriveBy(parseInstant(c["at"].str!!), now, c["afterMinutes"]!!.jsonPrimitive.int)
            val at = useInstead(board, now, Fixtures.casePlan(c, sc), by, sc["deviceTimeZone"].str!!)
            assertEquals(c["expect"].str?.let(::parseInstant), at, c["id"].str)
            assertEquals(c["label"].str, at?.let { useLabel(it, now, board.timeZone, ClockFormat.H12).text }, c["id"].str)
        }
    }

    @Test
    fun theTimeANewSettingStartsAt() {
        for (c in group("firstTime")) {
            val sc = Fixtures.load("scenarios/${c["scenario"].str}.json")
            val got =
                firstTime(
                    Fixtures.caseBoard(c, sc),
                    parseInstant(c["now"].str!!),
                    Fixtures.casePlan(c, sc),
                    c["afterMinutes"]!!.jsonPrimitive.int,
                    sc["deviceTimeZone"].str!!,
                )
            assertEquals(parseInstant(c["expect"].str!!), got, c["id"].str)
        }
    }

    @Test
    fun theTimeARiderMeans() {
        for (c in group("nextTime")) {
            val (h, m) = c["time"].str!!.split(":").map { it.toInt() }
            assertEquals(
                parseInstant(c["expect"].str!!),
                nextTimeOfDay(h, m, parseInstant(c["now"].str!!), "America/Los_Angeles"),
                c["id"].str,
            )
        }
    }

    @Test
    fun earlierAndLater() {
        for (c in group("step")) {
            val (at, now) = listOf("at", "now").map { parseInstant(c[it].str!!) }
            val to = stepTime(at, c["minutes"]!!.jsonPrimitive.int, now, "America/Los_Angeles")
            assertEquals(c["expect"].str?.let(::parseInstant), to, c["id"].str)
        }
    }

    @Test
    fun theWayAPlaceStartsOn() {
        for (c in group("likelyWay")) {
            val (walk, bike, drive) = listOf("walk", "bike", "drive").map { c[it]!!.jsonPrimitive.intOrNull }
            assertEquals(c["expect"].str, likelyWay(walk, bike, drive)?.wire, c["id"].str)
        }
    }
}
