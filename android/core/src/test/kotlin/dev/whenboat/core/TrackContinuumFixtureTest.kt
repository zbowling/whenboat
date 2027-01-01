package dev.whenboat.core

import dev.whenboat.core.engine.CONTINUUM_BUOY_SLIDE_SECONDS
import dev.whenboat.core.engine.CONTINUUM_LOOK_LEAD_SECONDS
import dev.whenboat.core.engine.CONTINUUM_SLIDE_MIN_POINTS
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.GlyphLook
import dev.whenboat.core.engine.Noun
import dev.whenboat.core.engine.Rail
import dev.whenboat.core.engine.RailBoat
import dev.whenboat.core.engine.RailCaption
import dev.whenboat.core.engine.RailGlyph
import dev.whenboat.core.engine.RailLayout
import dev.whenboat.core.engine.RailMark
import dev.whenboat.core.engine.RailRole
import dev.whenboat.core.engine.RailWindow
import dev.whenboat.core.engine.TRACK_BEAD_GAP
import dev.whenboat.core.engine.TRACK_BEAD_HULL_CLEARANCE
import dev.whenboat.core.engine.TRACK_BEAD_START_BOW
import dev.whenboat.core.engine.TRACK_BEAD_TO_CENTER
import dev.whenboat.core.engine.TRACK_BERTH_INSET
import dev.whenboat.core.engine.TRACK_BOW_TO_CENTER
import dev.whenboat.core.engine.TRACK_BUOY_FLOAT
import dev.whenboat.core.engine.TRACK_BUOY_PIER_CLEARANCE
import dev.whenboat.core.engine.TRACK_DEPARTED_OPACITY
import dev.whenboat.core.engine.TRACK_DEPARTED_OUT
import dev.whenboat.core.engine.TRACK_LINGER_MINUTES
import dev.whenboat.core.engine.TRACK_MIN_WIDTH
import dev.whenboat.core.engine.TRACK_NARROW_RAIL_POINTS
import dev.whenboat.core.engine.TRACK_OVERLAP
import dev.whenboat.core.engine.TRACK_START_BOW
import dev.whenboat.core.engine.TRACK_WINDOW_BUOY_ROOM_MINUTES
import dev.whenboat.core.engine.TRACK_WINDOW_HEADWAYS
import dev.whenboat.core.engine.TRACK_WINDOW_LEAD_ROOM_MINUTES
import dev.whenboat.core.engine.TRACK_WINDOW_MAX_MINUTES
import dev.whenboat.core.engine.TRACK_WINDOW_MIN_MINUTES
import dev.whenboat.core.engine.buoyCaptionWidest
import dev.whenboat.core.engine.captionWidest
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.continuum
import dev.whenboat.core.engine.continuumLayout
import dev.whenboat.core.engine.continuumLightHop
import dev.whenboat.core.engine.continuumLookDelay
import dev.whenboat.core.engine.continuumWindow
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.typicalHeadwayMinutes
import dev.whenboat.core.model.DepartureBoard
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.double
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import kotlin.math.abs
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** service/fixtures/track/continuum.json: the track continuum, the stable rail. */
class TrackContinuumFixtureTest {
    private val doc = Fixtures.load("track/continuum.json")

    private fun list(key: String) = doc[key]!!.jsonArray.map { it.jsonObject }

    private val cases = list("cases")

    private fun byId(id: String) = cases.first { it["id"].str == id }

    private fun int(
        o: JsonObject,
        k: String,
    ) = o[k]!!.jsonPrimitive.int

    private fun dbl(
        o: JsonObject,
        k: String,
    ) = o[k]!!.jsonPrimitive.double

    private fun camel(name: String) = name.replaceFirstChar { it.lowercase() }

    private fun run(
        c: JsonObject,
        clock: ClockFormat,
        lang: String = "en",
    ): Pair<dev.whenboat.core.engine.Answer, Rail> {
        val board = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), c["board"]!!)
        val plan = Fixtures.casePlan(c, c)
        val here = Fixtures.here(c["here"])
        val now = parseInstant(c["now"].str!!)
        val a = computeAnswer(board, now, plan, c["deviceTimeZone"].str!!, clock, here = here, lang = lang, picked = c["picked"].str)
        val noun = if (c["noun"].str == "shuttle") Noun.SHUTTLE else Noun.FERRY
        val slowest = c["slowestMinutes"]?.jsonPrimitive?.intOrNull
        return a to continuum(a, board, plan, now, clock, here, lang, noun, slowest)
    }

    private fun widest(
        lang: String,
        noun: String,
    ) = list("captionWidest")
        .first { it["lang"].str == lang && it["noun"].str == noun }["expect"]!!
        .jsonArray
        .map { RailCaption(it.jsonObject["title"].str!!, it.jsonObject["status"].str!!) }

    private fun mark(o: JsonObject) = RailMark(o["id"].str!!, o["title"].str!!, o["status"].str!!, o["spoken"].str!!)

    private fun assertRail(
        id: String,
        r: Rail,
        e: JsonObject,
        clock: ClockFormat,
        noun: String,
    ) {
        assertEquals(e["mode"].str, r.mode.name.lowercase(), "$id mode")
        assertEquals(int(e, "windowMinutes"), r.windowMinutes, "$id windowMinutes")
        assertEquals(e["typicalHeadwayMinutes"]?.jsonPrimitive?.intOrNull, r.typicalHeadwayMinutes, "$id headway")
        assertEquals(e["buoyMinutes"]?.jsonPrimitive?.intOrNull, r.buoyMinutes, "$id buoyMinutes")
        val boats = e["boats"]!!.jsonArray.map { it.jsonObject }
        assertEquals(boats.map { it["sailingId"].str }, r.boats.map { it.sailingId }, "$id boats")
        boats.zip(r.boats).forEach { (w, b) ->
            val at = "$id ${b.sailingId}"
            assertEquals(w["role"].str, b.role.wire, "$at role")
            assertEquals(w["next"]!!.jsonPrimitive.content.toBoolean(), b.next, "$at next")
            assertEquals(w["reach"].str, b.reach?.name?.lowercase(), "$at reach")
            assertEquals(w["phase"].str, camel(b.phase.name), "$at phase")
            assertEquals(w["look"].str, b.look.wire, "$at look")
            assertEquals(int(w, "minutesToDock"), b.minutesToDock, "$at minutesToDock")
            assertEquals(parseInstant(w["dockAt"].str!!), b.dockAt, "$at dockAt")
            assertEquals(w["boardingEnd"].str?.let(::parseInstant), b.boardingEnd, "$at boardingEnd")
            assertEquals(parseInstant(w["departsAt"].str!!), b.departsAt, "$at departsAt")
            assertEquals(w["minutesSinceDeparture"]?.jsonPrimitive?.intOrNull, b.minutesSinceDeparture, "$at minutesSinceDeparture")
        }
        val marks = e["marks"]!!.jsonObject[Fixtures.clockKey(clock)]!!.jsonArray.map { mark(it.jsonObject) }
        assertEquals(marks, r.marks, "$id marks")
        assertEquals(doc["groupLabels"]!!.jsonObject["en"].str, r.groupLabel, "$id groupLabel")
        assertEquals(widest("en", noun), r.captionWidest, "$id captionWidest")
        assertEquals(e["nextChange"].str?.let(::parseInstant), r.nextChange, "$id nextChange")
    }

    @Test
    fun constants() {
        val k = doc["constants"]!!.jsonObject
        assertEquals(int(k, "TRACK_LINGER_MINUTES"), TRACK_LINGER_MINUTES)
        assertEquals(int(k, "TRACK_WINDOW_MIN_MINUTES"), TRACK_WINDOW_MIN_MINUTES)
        assertEquals(int(k, "TRACK_WINDOW_MAX_MINUTES"), TRACK_WINDOW_MAX_MINUTES)
        assertEquals(int(k, "TRACK_WINDOW_LEAD_ROOM_MINUTES"), TRACK_WINDOW_LEAD_ROOM_MINUTES)
        assertEquals(dbl(k, "TRACK_WINDOW_HEADWAYS"), TRACK_WINDOW_HEADWAYS)
        assertEquals(int(k, "TRACK_WINDOW_BUOY_ROOM_MINUTES"), TRACK_WINDOW_BUOY_ROOM_MINUTES)
        assertEquals(int(k, "TRACK_NARROW_RAIL_POINTS"), TRACK_NARROW_RAIL_POINTS)
        assertEquals(dbl(k, "TRACK_OVERLAP"), TRACK_OVERLAP)
        assertEquals(dbl(k, "TRACK_BERTH_INSET"), TRACK_BERTH_INSET)
        assertEquals(dbl(k, "TRACK_START_BOW"), TRACK_START_BOW)
        assertEquals(dbl(k, "TRACK_BOW_TO_CENTER"), TRACK_BOW_TO_CENTER)
        assertEquals(dbl(k, "TRACK_BUOY_FLOAT"), TRACK_BUOY_FLOAT)
        assertEquals(dbl(k, "TRACK_BUOY_PIER_CLEARANCE"), TRACK_BUOY_PIER_CLEARANCE)
        assertEquals(dbl(k, "TRACK_DEPARTED_OUT"), TRACK_DEPARTED_OUT)
        assertEquals(k["TRACK_DEPARTED_OPACITY"]!!.jsonArray.map { it.jsonPrimitive.double }, TRACK_DEPARTED_OPACITY)
        assertEquals(dbl(k, "TRACK_BEAD_TO_CENTER"), TRACK_BEAD_TO_CENTER)
        assertEquals(dbl(k, "TRACK_BEAD_HULL_CLEARANCE"), TRACK_BEAD_HULL_CLEARANCE)
        assertEquals(dbl(k, "TRACK_BEAD_GAP"), TRACK_BEAD_GAP)
        assertEquals(dbl(k, "TRACK_BEAD_START_BOW"), TRACK_BEAD_START_BOW)
        assertEquals(dbl(k, "TRACK_MIN_WIDTH"), TRACK_MIN_WIDTH)
        val m = doc["motion"]!!.jsonObject
        assertEquals(dbl(m, "BUOY_SLIDE_SECONDS"), CONTINUUM_BUOY_SLIDE_SECONDS)
        assertEquals(dbl(m, "LOOK_LEAD_SECONDS"), CONTINUUM_LOOK_LEAD_SECONDS)
        assertEquals(dbl(m, "SLIDE_MIN_POINTS"), CONTINUUM_SLIDE_MIN_POINTS)
    }

    @Test
    fun headwaysAndWindows() {
        for (h in list("headways")) {
            val board = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), h["board"]!!)
            assertEquals(h["expect"]?.jsonPrimitive?.intOrNull, typicalHeadwayMinutes(board, h["date"].str!!), h["id"].str)
        }
        for (w in list("windows")) {
            val e = w["expect"]!!.jsonObject
            assertEquals(
                RailWindow(int(e, "want"), e["fit"]?.jsonPrimitive?.intOrNull, int(e, "floor"), int(e, "W")),
                continuumWindow(w["headway"]?.jsonPrimitive?.intOrNull, int(w, "slowestMinutes"), int(w, "boardingLead")),
                w["id"].str,
            )
        }
    }

    @Test
    fun rails() {
        for (c in cases) {
            for (clock in ClockFormat.entries) {
                val id = "${c["id"].str} [${Fixtures.clockKey(clock)}]"
                val (a, r) = run(c, clock)
                val answer = c["expect"]!!.jsonObject["answer"]!!.jsonObject
                assertEquals(answer["state"].str, camel(a.state.name), "$id state")
                assertEquals(answer["headline"]!!.jsonObject[Fixtures.clockKey(clock)].str, a.text.headline, "$id headline")
                assertRail(id, r, c["expect"]!!.jsonObject["rail"]!!.jsonObject, clock, c["noun"].str!!)
            }
        }
    }

    /** The notes, the rows and the footnote of the answer the rail is for, in the cases that list them. */
    @Test
    fun notesRowsAndFootnotes() {
        val checked = mutableListOf<String>()
        val wrong = mutableListOf<String>()
        for (c in cases) {
            val e = c["expect"]!!.jsonObject
            for (clock in ClockFormat.entries) {
                val key = Fixtures.clockKey(clock)
                val (a, _) = run(c, clock)

                fun check(
                    part: String,
                    source: JsonObject,
                    got: List<Any?>,
                    read: (JsonElement) -> Any?,
                ) {
                    val want = (source[part] as? JsonObject)?.get(key)?.jsonArray?.map(read) ?: return
                    checked += part
                    if (want != got) wrong += "${c["id"].str} [$key] $part: expected $want, got $got"
                }
                check("notes", e["answer"]!!.jsonObject, a.text.notes) { it.str }
                check("rows", e, a.rows.map(Fixtures::rowWords)) { Fixtures.rowWords(it.jsonObject) }
                check("footnoteSegments", e, a.footnote.map(Fixtures::wire), Fixtures::segment)
                check("footnoteSpoken", e, a.footnote.map { it.spoken }) { it.str }
            }
        }
        assertEquals("", wrong.joinToString("\n"))
        assertEquals(setOf("notes", "rows", "footnoteSegments", "footnoteSpoken"), checked.toSet())
    }

    /** The next line and the whole answer as heard, in the cases that give them. */
    @Test
    fun nextLinesAndSpokenAnswers() {
        for (part in listOf("next", "spoken")) {
            val given = cases.filter { it["expect"]!!.jsonObject["answer"]!!.jsonObject[part] != null }
            assertTrue(given.isNotEmpty(), part)
            val wrong =
                given.flatMap { c ->
                    val want = c["expect"]!!.jsonObject["answer"]!!.jsonObject[part]!!.jsonObject
                    ClockFormat.entries.mapNotNull { clock ->
                        val key = Fixtures.clockKey(clock)
                        val (a, _) = run(c, clock)
                        val got = if (part == "next") a.text.next else a.spoken
                        "${c["id"].str} [$key]: expected ${want[key].str}, got $got".takeIf { want[key].str != got }
                    }
                }
            assertEquals("", wrong.joinToString("\n"), part)
        }
    }

    /** At the terminal the rows say what the captions do, a boat after midnight included. */
    @Test
    fun atTheTerminalTheRowsSayWhatTheCaptionsDo() {
        val atTerminal = cases.filter { it["atFrom"] != null }
        assertTrue(atTerminal.isNotEmpty())
        for (c in atTerminal) {
            val (a, r) = run(c, ClockFormat.H12)
            for (b in r.boats.filter { it.role == RailRole.Later || it.role == RailRole.Parked }) {
                val row = a.rows.first { it.sailingId == b.sailingId }
                val caption = r.marks.first { it.id == b.sailingId }.status
                // With no arrival in the timetable the row has nothing to say.
                val same = row.text.isEmpty() || caption == row.text || caption == "next option, ${row.text}"
                assertTrue(same, "${c["id"].str} ${b.sailingId}: ${row.text} / $caption")
            }
        }
    }

    @Test
    fun layouts() {
        for (c in cases) {
            val layouts = c["expect"]!!.jsonObject["layout"]?.jsonArray ?: continue
            val (_, r) = run(c, ClockFormat.H12)
            for (l in layouts.map { it.jsonObject }) {
                val width = dbl(l, "width")
                val id = "${c["id"].str} at $width"
                val got = continuumLayout(r, width)
                assertEquals(l["still"]!!.jsonPrimitive.content.toBoolean(), got.still, "$id still")
                assertEquals(width - 53, got.xBerth, "$id xBerth")
                val buoy = l["buoyX"]?.jsonPrimitive?.doubleOrNull
                if (buoy ==
                    null
                ) {
                    assertNull(got.buoyX, "$id buoyX")
                } else {
                    assertTrue(abs(buoy - got.buoyX!!) < 0.005, "$id buoyX ${got.buoyX}")
                }
                val glyphs = l["glyphs"]!!.jsonArray.map { it.jsonObject }
                assertEquals(glyphs.map { it["sailingId"].str }, got.glyphs.map { it.sailingId }, "$id glyphs")
                glyphs.zip(got.glyphs).forEach { (w, g) ->
                    val at = "$id ${g.sailingId}"
                    assertEquals(w["look"].str, g.look.wire, "$at look")
                    assertEquals(w["drawn"]!!.jsonPrimitive.content.toBoolean(), g.drawn, "$at drawn")
                    assertEquals(dbl(w, "opacity"), g.opacity, "$at opacity")
                    assertTrue(abs(dbl(w, "bow") - g.bow) < 0.005, "$at bow ${g.bow}")
                    assertTrue(abs(dbl(w, "x") - g.x) < 0.005, "$at x ${g.x}")
                }
            }
        }
    }

    @Test
    fun modeInvariance() {
        val ids = doc["invariance"]!!.jsonObject["cases"]!!.jsonArray.map { it.str!! }
        val rails = ids.map { run(byId(it), ClockFormat.H12).second }

        fun same(r: Rail) = r.boats.map { listOf(it.sailingId, it.minutesToDock, it.dockAt, it.departsAt) }
        rails.forEach { assertEquals(same(rails[0]), same(it)) }
        for (width in listOf(288.0, 308.0, 358.0, 398.0, 448.0)) {
            fun places(r: Rail) = continuumLayout(r, width).glyphs.map { listOf(it.sailingId, it.x, it.bow, it.drawn) }
            rails.forEach { assertEquals(places(rails[0]), places(it), "at $width") }
        }
    }

    /**
     * Every instant of each sweep, every pair of plans: no boat moves, appears, vanishes or changes size,
     * except that the boat lit in one plan is always a full hull (fixture `invariance.description`).
     */
    @Test
    fun modeInvarianceSweeps() {
        val sweeps = doc["invariance"]!!.jsonObject["sweeps"]!!.jsonArray.map { it.jsonObject }
        assertTrue(sweeps.isNotEmpty())
        for (sw in sweeps) {
            val (failures, swaps) = sweepFailures(sw)
            assertTrue(failures.isEmpty(), "${sw["id"].str}: ${failures.size} differences, first: ${failures.take(5)}")
            assertEquals(sw["startBeadSwaps"]!!.jsonPrimitive.content.toBoolean(), swaps > 0, "${sw["id"].str} startBeadSwaps")
        }
    }

    private fun size(look: GlyphLook) = if (look == GlyphLook.Bead || look == GlyphLook.Ring) "small" else "hull"

    private fun time(r: Rail) =
        listOf(r.mode, r.windowMinutes, r.typicalHeadwayMinutes) +
            r.boats.map {
                listOf(it.sailingId, it.minutesToDock, it.dockAt, it.boardingEnd, it.departsAt, it.phase, it.minutesSinceDeparture)
            }

    /** The primary's glyph is always a solid hull, x = bow − 19. */
    private fun primaryIsAHull(
        r: Rail,
        l: RailLayout,
    ) = r.boats.indices.all { i ->
        val g = l.glyphs[i]
        r.boats[i].role != RailRole.Primary || (g.drawn && g.look == GlyphLook.Solid && g.x == g.bow - TRACK_BOW_TO_CENTER)
    }

    private fun shape(g: RailGlyph) = listOf(g.bow, g.drawn, g.x, size(g.look))

    /** The parked boat that crowding makes the bead at the rail's start, lit in the other plan only. */
    private fun startBeadSwap(
        unlit: RailGlyph,
        bothLit: Boolean,
        parked: Boolean,
    ): Boolean {
        val startBead = unlit.bow == TRACK_BEAD_START_BOW && size(unlit.look) == "small"
        return !bothLit && parked && startBead
    }

    /**
     * One glyph in two plans: what failed, or null. A glyph lit in neither plan is the same in both;
     * a lit one keeps its bow but for the parked boat that crowding makes the bead at the rail's start.
     */
    private fun glyphFailure(
        a: Pair<RailBoat, RailGlyph>,
        b: Pair<RailBoat, RailGlyph>,
        window: Int,
    ): String? {
        val (boatP, g) = a
        val (boatQ, h) = b
        val litP = boatP.role == RailRole.Primary
        val litQ = boatQ.role == RailRole.Primary
        return when {
            g.opacity != h.opacity -> "opacity"
            !litP && !litQ -> if (shape(g) == shape(h)) null else "moved or drawn differently"
            g.bow == h.bow -> null
            startBeadSwap(if (litP) h else g, litP && litQ, boatP.minutesToDock == window) -> "swap"
            else -> "the lit boat moved"
        }
    }

    private fun frame(l: RailLayout) = listOf(l.still, l.xBerth, l.glyphs.size)

    /** Plans [p] and [q] at one width: each glyph's verdict ("swap" for the start-bead exception). */
    private fun pairVerdicts(
        rails: List<Rail>,
        layouts: List<RailLayout>,
        p: Int,
        q: Int,
    ): List<Pair<String, String?>> =
        if (frame(layouts[p]) != frame(layouts[q])) {
            listOf("layout" to "the layouts differ")
        } else {
            layouts[p].glyphs.indices.map { i ->
                layouts[p].glyphs[i].sailingId to
                    glyphFailure(
                        rails[p].boats[i] to layouts[p].glyphs[i],
                        rails[q].boats[i] to layouts[q].glyphs[i],
                        rails[p].windowMinutes,
                    )
            }
        }

    /** Every pair of plans at one width: failures, and how many start-bead swaps. */
    private fun widthFailures(
        where: String,
        rails: List<Rail>,
        width: Double,
    ): Pair<List<String>, Int> {
        val layouts = rails.map { continuumLayout(it, width) }
        val hulls = rails.zip(layouts).filterNot { (r, l) -> primaryIsAHull(r, l) }.map { "$where: the primary isn't a solid hull" }
        val verdicts = layouts.indices.flatMap { p -> (p + 1 until layouts.size).flatMap { q -> pairVerdicts(rails, layouts, p, q) } }
        val failures = verdicts.filter { it.second != null && it.second != "swap" }.map { "$where ${it.first}: ${it.second}" }
        return (hulls + failures) to verdicts.count { it.second == "swap" }
    }

    private fun sweepFailures(sw: JsonObject): Pair<List<String>, Int> {
        val board = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), sw["board"]!!)
        val plans = sw["plans"]!!.jsonArray.map { Fixtures.plan(it.jsonObject) }
        val zone = sw["deviceTimeZone"].str!!
        val noun = if (sw["noun"].str == "shuttle") Noun.SHUTTLE else Noun.FERRY
        val slowest = sw["slowestMinutes"]?.jsonPrimitive?.intOrNull
        val widths = sw["widths"]!!.jsonArray.map { it.jsonPrimitive.double }
        val to = parseInstant(sw["to"].str!!)
        val step = java.time.Duration.ofSeconds(sw["stepSeconds"]!!.jsonPrimitive.int.toLong())
        val failures = mutableListOf<String>()
        var swaps = 0
        var instants = 0
        var now = parseInstant(sw["from"].str!!)
        while (now < to) {
            instants++
            val rails =
                plans.map { plan ->
                    val a = computeAnswer(board, now, plan, zone, ClockFormat.H12)
                    continuum(a, board, plan, now, ClockFormat.H12, noun = noun, slowestMinutes = slowest)
                }
            rails.drop(1).forEach { if (time(it) != time(rails[0])) failures += "$now: the rails differ" }
            for (width in widths) {
                val (f, s) = widthFailures("$now $width", rails, width)
                failures += f
                swaps += s
            }
            now = now.plus(step)
        }
        assertTrue(instants > 400, "${sw["id"].str}: $instants instants")
        return failures to swaps
    }

    @Test
    fun languages() {
        for (l in list("languages")) {
            val lang = l["lang"].str!!
            for (clock in ClockFormat.entries) {
                val key = Fixtures.clockKey(clock)
                val id = "${l["case"].str} $lang ${l["id"].str} [$key]"
                val (_, r) = run(byId(l["case"].str!!), clock, lang)
                val m = r.marks.first { it.id == l["id"].str }
                val e = l["expect"]!!.jsonObject[key]!!.jsonObject
                assertEquals(e["title"].str, m.title, "$id title")
                assertEquals(e["status"].str, m.status, "$id status")
                assertEquals(e["spoken"].str, m.spoken, "$id spoken")
                assertEquals(doc["groupLabels"]!!.jsonObject[lang].str, r.groupLabel, "$id groupLabel")
            }
        }
        for (w in list("captionWidest")) {
            val noun = if (w["noun"].str == "shuttle") Noun.SHUTTLE else Noun.FERRY
            assertEquals(
                widest(w["lang"].str!!, w["noun"].str!!),
                captionWidest(w["lang"].str!!, noun),
                "${w["lang"].str} ${w["noun"].str}",
            )
        }
        for (b in doc["buoyCaptionWidest"]!!.jsonObject["cases"]!!.jsonArray.map { it.jsonObject }) {
            val want = b["expect"]!!.jsonArray.map { RailCaption(it.jsonObject["title"].str!!, it.jsonObject["status"].str!!) }
            assertEquals(want, buoyCaptionWidest(Fixtures.plan(b["plan"]!!.jsonObject), b["lang"].str!!), "buoy widest ${b["id"].str}")
        }
    }

    @Test
    fun motion() {
        val m = doc["motion"]!!.jsonObject
        for (c in m["lookDelays"]!!.jsonArray.map { it.jsonObject }) {
            val got = continuumLookDelay(dbl(c, "fromX"), dbl(c, "toX"), dbl(c, "bow"))
            val want = c["expect"]?.jsonPrimitive?.doubleOrNull
            if (want == null) assertNull(got, c["id"].str) else assertTrue(abs(want - got!!) < 0.00005, "${c["id"].str} $got")
        }
        for (c in m["lightHops"]!!.jsonArray.map { it.jsonObject }) {
            val got = continuumLightHop(dbl(c, "fromX"), dbl(c, "toX"), dbl(c, "oldBow"), dbl(c, "newBow"))
            assertTrue(abs(dbl(c, "expect") - got) < 0.00005, "${c["id"].str} $got")
        }
    }
}
