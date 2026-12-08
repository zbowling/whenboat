package dev.whenboat.core

import dev.whenboat.core.engine.BOARDING_LEAD_MINUTES
import dev.whenboat.core.engine.BOARDING_LEAD_MINUTES_BY_ROUTE
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.TRACK_LEAD_ROOM_MINUTES
import dev.whenboat.core.engine.TRACK_LINGER_MINUTES
import dev.whenboat.core.engine.TRACK_MIN_WINDOW_MINUTES
import dev.whenboat.core.engine.Track
import dev.whenboat.core.engine.TrackVariant
import dev.whenboat.core.engine.WAVE_MOTION_FOOTER
import dev.whenboat.core.engine.WAVE_MOTION_LABEL
import dev.whenboat.core.engine.boardingLeadMinutes
import dev.whenboat.core.engine.boatPhase
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.nextTextChange
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.track
import dev.whenboat.core.engine.trackLayout
import dev.whenboat.core.engine.trackWindowMinutes
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.Sailing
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

/** service/fixtures/track/cases.json: boat progress on the answer panel's track. */
class TrackFixtureTest {
    private val doc = Fixtures.load("track/cases.json")

    private fun list(key: String) = doc[key]!!.jsonArray.map { it.jsonObject }

    private fun phaseName(e: dev.whenboat.core.engine.BoatPhase?) = e?.name?.replaceFirstChar { it.lowercase() }

    private fun glyphName(e: dev.whenboat.core.engine.TrackBoardingGlyph?) = e?.name?.replaceFirstChar { it.lowercase() }

    /** A scenario or a track case: the answer, then its track. */
    private fun run(
        sc: JsonObject,
        clock: ClockFormat,
    ): Triple<dev.whenboat.core.engine.Answer, Track, java.time.Instant> {
        val board = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), sc["board"]!!)
        val plan = Fixtures.plan(sc["plan"]!!.jsonObject)
        val here = Fixtures.here(sc["here"])
        val now = parseInstant(sc["now"].str!!)
        val a = computeAnswer(board, now, plan, sc["deviceTimeZone"].str!!, clock, here = here)
        return Triple(a, track(a, board, plan, now, clock, here), now)
    }

    private fun assertTrack(
        id: String,
        t: Track,
        e: JsonObject,
        clock: ClockFormat,
        spoken: String,
    ) {
        val key = Fixtures.clockKey(clock)
        assertEquals(e["mode"].str, t.mode.name.lowercase(), "$id mode")
        assertEquals(e["windowMinutes"]!!.jsonPrimitive.int, t.windowMinutes, "$id windowMinutes")
        assertEquals(e["leaveMarkMinutes"]?.jsonPrimitive?.intOrNull, t.leaveMarkMinutes, "$id leaveMarkMinutes")
        val mark = e["leaveMark"]?.jsonPrimitive?.doubleOrNull
        assertEquals(mark == null, t.leaveMark == null, "$id leaveMark")
        if (mark != null) assertTrue(abs(mark - t.leaveMark!!) < FRACTION, "$id leaveMark ${t.leaveMark}")
        val boats = e["boats"]!!.jsonArray.map { it.jsonObject }
        assertEquals(boats.map { it["sailingId"].str }, t.boats.map { it.sailingId }, "$id boats")
        boats.zip(t.boats).forEach { (w, b) ->
            val at = "$id ${b.sailingId}"
            assertEquals(w["role"].str, b.role.name.replaceFirstChar { it.lowercase() }, "$at role")
            assertEquals(w["noted"]!!.jsonPrimitive.content.toBoolean(), b.noted, "$at noted")
            assertEquals(w["reach"].str, b.reach?.name?.lowercase(), "$at reach")
            assertEquals(w["phase"].str, phaseName(b.phase), "$at phase")
            assertEquals(w["minutesToDock"]!!.jsonPrimitive.int, b.minutesToDock, "$at minutesToDock")
            assertTrue(abs(w["progress"]!!.jsonPrimitive.double - b.progress) < FRACTION, "$at progress ${b.progress}")
            assertEquals(parseInstant(w["dockAt"].str!!), b.dockAt, "$at dockAt")
            assertEquals(w["boardingEnd"].str?.let(::parseInstant), b.boardingEnd, "$at boardingEnd")
            assertEquals(parseInstant(w["departsAt"].str!!), b.departsAt, "$at departsAt")
        }
        val departing = e["departing"]!!.jsonArray.map { it.jsonObject }
        assertEquals(departing.map { it["sailingId"].str }, t.departing.map { it.sailingId }, "$id departing")
        departing.zip(t.departing).forEach { (w, d) ->
            val at = "$id departing ${d.sailingId}"
            assertEquals(parseInstant(w["departedAt"].str!!), d.departedAt, "$at departedAt")
            assertEquals(parseInstant(w["lingerUntil"].str!!), d.lingerUntil, "$at lingerUntil")
            // A lingering boat has left: it is never one of the boats, and never the one the label names.
            assertTrue(t.boats.none { it.sailingId == d.sailingId }, "$at is also a boat")
            assertTrue(t.boarding?.sailingId != d.sailingId, "$at is labelled")
        }
        val boarding = e["boarding"] as? JsonObject
        assertEquals(boarding?.get("sailingId").str, t.boarding?.sailingId, "$id boarding")

        fun clocked(field: String) = (boarding?.get(field) as? JsonObject)?.get(key).str
        assertEquals(boarding?.get("glyph").str, glyphName(t.boarding?.glyph), "$id boarding.glyph")
        assertEquals(clocked("label"), t.boarding?.label, "$id boarding.label")
        assertEquals(clocked("spoken"), t.boarding?.spoken, "$id boarding.spoken")
        val panel = (e["panelSpoken"] as? JsonObject)?.get(key).str ?: spoken
        assertEquals(panel, t.panelSpoken, "$id panelSpoken")
        assertEquals(e["nextChange"].str?.let(::parseInstant), t.nextChange, "$id nextChange")
    }

    @Test
    fun constantsAndStrings() {
        val c = doc["constants"]!!.jsonObject
        assertEquals(c["BOARDING_LEAD_MINUTES"]!!.jsonPrimitive.int, BOARDING_LEAD_MINUTES)
        assertEquals(
            c["BOARDING_LEAD_MINUTES_BY_ROUTE"]!!.jsonObject.mapValues { it.value.jsonPrimitive.intOrNull },
            BOARDING_LEAD_MINUTES_BY_ROUTE,
        )
        assertEquals(c["TRACK_MIN_WINDOW_MINUTES"]!!.jsonPrimitive.int, TRACK_MIN_WINDOW_MINUTES)
        assertEquals(c["TRACK_LEAD_ROOM_MINUTES"]!!.jsonPrimitive.int, TRACK_LEAD_ROOM_MINUTES)
        assertEquals(c["TRACK_LINGER_MINUTES"]!!.jsonPrimitive.int, TRACK_LINGER_MINUTES)
        val s = doc["strings"]!!.jsonObject
        assertEquals(s["waveMotionLabel"].str, WAVE_MOTION_LABEL)
        assertEquals(s["waveMotionFooter"].str, WAVE_MOTION_FOOTER)
        list(
            "leads",
        ).forEach { assertEquals(it["expect"]?.jsonPrimitive?.intOrNull, boardingLeadMinutes(it["routeId"].str!!), it.toString()) }
        list(
            "windows",
        ).forEach { assertEquals(it["expect"]!!.jsonPrimitive.int, trackWindowMinutes(it["T"]!!.jsonPrimitive.int), it.toString()) }
    }

    @Test
    fun phases() {
        list("phases").forEach { c ->
            val s = Fixtures.json.decodeFromJsonElement(Sailing.serializer(), c["sailing"]!!)
            val plan = Fixtures.plan(c["plan"]!!.jsonObject)
            assertEquals(c["expect"].str, phaseName(boatPhase(s, plan, parseInstant(c["now"].str!!))), c["id"].str)
        }
    }

    @Test
    fun everyScenarioIsPinnedOrPending() {
        val listed = list("scenarios").map { it["scenario"].str } + list("pending").map { it["scenario"].str }
        assertEquals(Fixtures.scenarioIds().sorted(), listed.filterNotNull().sorted())
    }

    @Test
    fun scenarios() {
        list("scenarios").forEach { s ->
            val id = s["scenario"].str!!
            ClockFormat.entries.forEach { clock ->
                val (a, t) = run(Fixtures.load("scenarios/$id.json"), clock)
                assertTrack("$id [$clock]", t, s["expect"]!!.jsonObject, clock, a.spoken)
            }
        }
    }

    @Test
    fun cases() {
        list("cases").forEach { c ->
            val e = c["expect"]!!.jsonObject
            ClockFormat.entries.forEach { clock ->
                val id = "${c["id"].str} [$clock]"
                val key = Fixtures.clockKey(clock)
                val (a, t, now) = run(c, clock)
                assertEquals(e["state"].str, a.state.wire(), "$id state")
                assertEquals(e["headline"]!!.jsonObject[key].str, a.text.headline, "$id headline")
                assertEquals(e["spoken"]!!.jsonObject[key].str, a.spoken, "$id spoken")
                assertEquals(parseInstant(e["nextTextChange"].str!!), nextTextChange(a, now), "$id nextTextChange")
                assertTrack(id, t, e["track"]!!.jsonObject, clock, a.spoken)
            }
        }
    }

    /** The answer always comes from the same board; a caller that mixes two must get a track, not a throw. */
    @Test
    fun anAnswerAndABoardThatDisagreeListNoBoatForAMissingSailing() {
        val sc = list("cases").first { it["id"].str == "boarding-short-walk-primary" }
        val board = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), sc["board"]!!)
        val plan = Fixtures.plan(sc["plan"]!!.jsonObject)
        val (a, whole, now) = run(sc, ClockFormat.H12)
        assertEquals(listOf("Primary", "Next"), whole.boats.map { it.role.name })
        assertTrue(whole.boarding != null)
        val t = track(a, board.copy(sailings = emptyList()), plan, now, ClockFormat.H12, Fixtures.here(sc["here"]))
        assertEquals("countdown", t.mode.name.lowercase())
        assertEquals(emptyList(), t.boats)
        assertEquals(emptyList(), t.departing)
        assertNull(t.leaveMarkMinutes)
        assertNull(t.leaveMark)
        assertNull(t.boarding)
        assertEquals(a.spoken, t.panelSpoken)
        assertNull(t.nextChange)
    }

    @Test
    fun layout() {
        val cases = list("cases").associateBy { it["id"].str }
        doc["layout"]!!.jsonObject["cases"]!!.jsonArray.map { it.jsonObject }.forEach { l ->
            val (_, t) = run(cases[l["case"].str]!!, ClockFormat.H12)
            val variant = if (l["variant"].str == "woodstock") TrackVariant.Woodstock else TrackVariant.WhenBoat
            l["widths"]!!.jsonArray.map { it.jsonObject }.forEach { w ->
                val width = w["width"]!!.jsonPrimitive.double
                val at = "${l["case"].str} at $width"
                val layout = trackLayout(t, width, variant)
                assertEquals(width - 72, layout.xDock, "$at xDock")
                assertEquals(w["drawn"]!!.jsonArray.map { it.str }, layout.boats.filter { it.drawn }.map { it.sailingId }, "$at drawn")
                assertEquals(w["buoy"]!!.jsonPrimitive.content.toBoolean(), layout.buoyX != null, "$at buoy")
                val buoyX = w["buoyX"]!!.jsonPrimitive.doubleOrNull
                if (buoyX == null) assertNull(layout.buoyX, "$at buoyX") else assertEquals(buoyX, layout.buoyX!!, POINT, "$at buoyX")
                val xs = w["xs"]!!.jsonArray.map { it.jsonPrimitive.double }
                assertEquals(xs.size, layout.boats.size, "$at xs")
                layout.boats.zip(xs).forEach { (b, x) -> assertEquals(x, b.x, POINT, "$at ${b.sailingId}") }
            }
        }
    }

    private companion object {
        const val FRACTION = 0.00005

        /** Layout points are pinned to 2 decimals. */
        const val POINT = 0.005
    }
}
