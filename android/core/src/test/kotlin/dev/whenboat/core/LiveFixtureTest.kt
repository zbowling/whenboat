package dev.whenboat.core

import dev.whenboat.core.engine.BOARDING_LEAD_MINUTES
import dev.whenboat.core.engine.BOARDING_LEAD_MINUTES_BY_ROUTE
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.CountdownAlert
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.FRESH_ESTIMATE_SECONDS
import dev.whenboat.core.engine.HereStatus
import dev.whenboat.core.engine.LiveAlert
import dev.whenboat.core.engine.LiveBand
import dev.whenboat.core.engine.LiveBoat
import dev.whenboat.core.engine.LiveCannotSeen
import dev.whenboat.core.engine.LiveContent
import dev.whenboat.core.engine.LiveFace
import dev.whenboat.core.engine.LiveFollow
import dev.whenboat.core.engine.LiveHere
import dev.whenboat.core.engine.LiveLine
import dev.whenboat.core.engine.LiveMemory
import dev.whenboat.core.engine.LiveResult
import dev.whenboat.core.engine.LiveRoll
import dev.whenboat.core.engine.LiveSettings
import dev.whenboat.core.engine.LiveTrip
import dev.whenboat.core.engine.LiveTuning
import dev.whenboat.core.engine.LiveVariant
import dev.whenboat.core.engine.OffReason
import dev.whenboat.core.engine.RollReason
import dev.whenboat.core.engine.TravelDemo
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.TravelTuning
import dev.whenboat.core.engine.TripStopped
import dev.whenboat.core.engine.countdownAlert
import dev.whenboat.core.engine.liveContent
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.trackWindowMinutes
import dev.whenboat.core.model.DepartureBoard
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import java.time.Instant
import kotlin.test.assertEquals

/**
 * service/fixtures/live/cases.json: the Live Activity's content, table-driven in both clocks, and
 * live/holder.json: which alert's countdown shows.
 */
class LiveFixtureTest {
    private val doc = Fixtures.load("live/cases.json")
    private val iso = Regex("""^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$""")

    /** Instants as epoch ms, and every `{ h12, h24 }` pair as the clock's form. */
    private fun project(
        e: JsonElement,
        key: String,
    ): JsonElement =
        when (e) {
            is JsonObject -> {
                if (e.keys == setOf("h12", "h24")) {
                    e[key]!!
                } else {
                    JsonObject(e.mapValues { project(it.value, key) })
                }
            }

            is JsonArray -> {
                JsonArray(e.map { project(it, key) })
            }

            is JsonPrimitive -> {
                if (e.isString && iso.matches(e.content)) ms(parseInstant(e.content)) else e
            }
        }

    private fun ms(t: Instant?): JsonElement = t?.let { JsonPrimitive(it.toEpochMilli()) } ?: JsonNull

    private fun s(v: String?): JsonElement = JsonPrimitive(v)

    internal fun line(l: LiveLine?): JsonElement {
        if (l == null) return JsonNull
        val m = linkedMapOf<String, JsonElement>("text" to s(l.text), "spoken" to s(l.spoken))
        l.timer?.let { m["timer"] = JsonObject(mapOf("target" to ms(it))) }
        l.plain?.let { m["plain"] = line(it) }
        return JsonObject(m)
    }

    private fun face(f: LiveFace): Map<String, JsonElement> =
        mapOf(
            "layer" to s(f.layer.wire),
            "phase" to s(f.phase.wire),
            "claim" to s(f.claim.wire),
            "sailingId" to s(f.sailingId),
            "ferry" to line(f.ferry),
            "route" to line(f.route),
            "big" to
                JsonObject(
                    f.big.headline?.let { mapOf("headline" to line(it)) }
                        ?: mapOf("lead" to line(f.big.lead), "target" to ms(f.big.target)),
                ),
            "arrival" to (f.arrival?.let { JsonObject(mapOf("line" to line(it.line), "at" to ms(it.at))) } ?: JsonNull),
            "lines" to JsonArray(f.lines.map(::line)),
            "boarding" to line(f.boarding),
            "compact" to (
                f.compact?.let { c ->
                    JsonObject(
                        mapOf(
                            "glyph" to s(c.glyph.wire),
                            "timer" to (c.timer?.let { JsonObject(mapOf("start" to ms(it.start), "target" to ms(it.target))) } ?: JsonNull),
                            "text" to line(c.text),
                        ),
                    )
                } ?: JsonNull
            ),
            "short" to line(f.short),
            "tags" to JsonArray(f.tags.map(::line)),
            "offers" to JsonObject(mapOf("onMyWay" to JsonPrimitive(f.onMyWay))),
            "spoken" to s(f.spoken),
            "leaveBy" to ms(f.leaveBy),
            "lastCall" to ms(f.lastCall),
            "boardingFrom" to ms(f.boardingFrom),
            "beThereBy" to ms(f.beThereBy),
            "departure" to ms(f.departure),
            "endAt" to ms(f.endAt),
            "arrivalAt" to ms(f.arrivalAt),
            "progress" to (
                f.progress?.let { p ->
                    JsonObject(
                        mapOf(
                            "start" to ms(p.start),
                            "end" to ms(p.end),
                            "marks" to JsonArray(p.marks.map { JsonObject(mapOf("kind" to s(it.kind.wire), "at" to ms(it.at))) }),
                        ),
                    )
                } ?: JsonNull
            ),
            "staleAt" to ms(f.staleAt),
            "nextChangeAt" to ms(f.nextChangeAt),
            "dismissAt" to ms(f.dismissAt),
        )

    private fun content(c: LiveContent?): JsonElement =
        c?.let {
            JsonObject(
                face(it.face) +
                    mapOf(
                        "fallback" to (it.fallback?.let { f -> JsonObject(face(f)) } ?: JsonNull),
                        "alert" to (it.alert?.let { a -> JsonObject(mapOf("title" to s(a.title), "body" to s(a.body))) } ?: JsonNull),
                        "stopLocation" to JsonPrimitive(it.stopLocation),
                    ),
            )
        } ?: JsonNull

    private fun follow(f: LiveFollow): JsonElement =
        JsonObject(
            mapOf(
                "picked" to s(f.picked),
                "sailingId" to s(f.sailingId),
                "boats" to
                    JsonObject(
                        f.boats.mapValues { (_, b) ->
                            JsonObject(mapOf("scheduledDeparture" to ms(b.scheduledDeparture), "floor" to ms(b.floor)))
                        },
                    ),
                "rolls" to
                    JsonArray(
                        f.rolls.map { JsonObject(mapOf("from" to s(it.from), "to" to s(it.to), "reason" to s(it.reason.wire))) },
                    ),
                "alerted" to JsonPrimitive(f.alerted),
                "trip" to (
                    f.trip?.let {
                        JsonObject(
                            mapOf(
                                "startedAt" to ms(it.startedAt),
                                "located" to JsonPrimitive(it.located),
                                "stopped" to s(it.stopped?.wire),
                            ),
                        )
                    } ?: JsonNull
                ),
            ),
        )

    private fun memory(m: LiveMemory): JsonElement =
        JsonObject(
            mapOf(
                "cannotSeen" to (
                    m.cannotSeen?.let { JsonObject(mapOf("sailingId" to s(it.sailingId), "observedAt" to ms(it.observedAt))) }
                        ?: JsonNull
                ),
            ),
        )

    // ── Inputs ──

    private fun inst(e: JsonElement?): Instant? = e.str?.let(::parseInstant)

    private fun followIn(o: JsonObject): LiveFollow =
        LiveFollow(
            picked = o["picked"].str!!,
            sailingId = o["sailingId"].str!!,
            boats =
                o["boats"]!!.jsonObject.mapValues { (_, b) ->
                    LiveBoat(inst(b.jsonObject["scheduledDeparture"])!!, inst(b.jsonObject["floor"]))
                },
            rolls =
                o["rolls"]!!.jsonArray.map {
                    val r = it.jsonObject
                    LiveRoll(r["from"].str!!, r["to"].str!!, RollReason.entries.first { x -> x.wire == r["reason"].str })
                },
            alerted = o["alerted"]!!.jsonPrimitive.boolean,
            trip =
                (o["trip"] as? JsonObject)?.let { t ->
                    LiveTrip(
                        inst(t["startedAt"])!!,
                        t["located"]!!.jsonPrimitive.boolean,
                        TripStopped.entries.firstOrNull { it.wire == t["stopped"].str },
                    )
                },
        )

    private fun bandIn(e: JsonElement?): LiveBand? {
        val o = (e as? JsonObject) ?: return null
        return LiveBand(
            loMinutes = o["loMinutes"]!!.jsonPrimitive.int,
            hiMinutes = o["hiMinutes"]!!.jsonPrimitive.int,
            reachMinutes = o["reachMinutes"]!!.jsonPrimitive.int,
            floorMinutes = o["floorMinutes"]!!.jsonPrimitive.int,
            observedAt = inst(o["observedAt"])!!,
            confident = o["confident"]!!.jsonPrimitive.boolean,
            precise = o["precise"]!!.jsonPrimitive.boolean,
            agrees = o["agrees"]!!.jsonPrimitive.boolean,
        )
    }

    private fun hereIn(e: JsonElement?): LiveHere? {
        val o = (e as? JsonObject) ?: return null
        val demo = o["demo"]!!.jsonObject
        return LiveHere(
            mode = TravelMode.of(o["mode"].str)!!,
            status = HereStatus.entries.first { it.name.lowercase() == o["status"].str },
            offReason = OffReason.of(o["offReason"].str),
            band = bandIn(o["band"]),
            other = bandIn(o["other"]),
            demo = TravelDemo(demo["table"]!!.jsonPrimitive.boolean, demo["location"]!!.jsonPrimitive.boolean),
        )
    }

    /** The case [group]/[id] of live/cases.json, in [clock] and [lang], its board changed by [edit]. */
    internal fun liveOut(
        group: String,
        id: String,
        clock: ClockFormat,
        lang: String,
        edit: (DepartureBoard) -> DepartureBoard = { it },
    ): LiveResult {
        val c =
            doc[group]!!
                .jsonObject["cases"]!!
                .jsonArray
                .map { it.jsonObject }
                .first { it["id"].str == id }
        return liveOut(c, clock, lang, edit)
    }

    private fun liveOut(
        c: JsonObject,
        clock: ClockFormat,
        lang: String = ENGLISH,
        edit: (DepartureBoard) -> DepartureBoard = { it },
    ): LiveResult {
        val i = c["input"]!!.jsonObject
        val board =
            i["board"].str?.let { edit(Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), doc["boards"]!!.jsonObject[it]!!)) }
        val st = i["settings"]!!.jsonObject
        val plan = st["plan"]!!.jsonObject
        val settings =
            LiveSettings(
                accessMinutes = plan["accessMinutes"]!!.jsonPrimitive.int,
                marginMinutes = plan["marginMinutes"]!!.jsonPrimitive.int,
                mode = TravelMode.of(plan["mode"].str)!!,
                pace = st["pace"].str!!,
                variant = LiveVariant.entries.first { it.wire == st["variant"].str },
                noun = st["noun"].str!!,
                deviceZone = st["deviceZone"].str!!,
                clock = clock,
                lang = lang,
            )
        val alert =
            (i["alert"] as? JsonObject)?.let {
                LiveAlert(
                    it["sailingId"].str!!,
                    inst(it["fireAt"])!!,
                    it["accessMinutes"]!!.jsonPrimitive.int,
                    it["marginMinutes"]!!.jsonPrimitive.int,
                    it["leadMinutes"]?.jsonPrimitive?.int ?: 0,
                )
            }
        val seen =
            (i["memory"]!!.jsonObject["cannotSeen"] as? JsonObject)?.let {
                LiveCannotSeen(
                    it["sailingId"].str!!,
                    inst(it["observedAt"])!!,
                )
            }
        return liveContent(
            board,
            followIn(i["follow"]!!.jsonObject),
            inst(i["now"])!!,
            settings,
            alert,
            hereIn(i["here"]),
            LiveMemory(seen),
        )
    }

    private fun run(
        c: JsonObject,
        clock: ClockFormat,
    ) {
        val id = c["id"].str!!
        val out = liveOut(c, clock)
        val key = Fixtures.clockKey(clock)
        val e = project(c["expect"]!!, key).jsonObject
        assertEquals(e["status"].str, out.status.wire, "$id ($key) status")
        // JsonObject equality ignores key order; a fallback has no fallback, alert or stopLocation of its own.
        assertEquals(e["content"], content(out.content), "$id ($key) content")
        assertEquals(e["follow"], follow(out.follow), "$id ($key) follow")
        assertEquals(e["memory"], memory(out.memory), "$id ($key) memory")
    }

    @Test
    fun constants() {
        val c = doc["constants"]!!.jsonObject
        assertEquals(c["lastCallMinutes"]!!.jsonPrimitive.int.toLong(), LiveTuning.LAST_CALL_MINUTES)
        val leads = c["boardingLeadMinutes"]!!.jsonObject
        assertEquals(leads["default"]!!.jsonPrimitive.int, BOARDING_LEAD_MINUTES)
        assertEquals(null, BOARDING_LEAD_MINUTES_BY_ROUTE["77075"])
        assertEquals(true, BOARDING_LEAD_MINUTES_BY_ROUTE.containsKey("77075"))
        assertEquals(60, trackWindowMinutes(20))
        assertEquals(70, trackWindowMinutes(45))
        val age = c["maxAgeSeconds"]!!.jsonObject
        assertEquals(age["walk"]!!.jsonPrimitive.int.toLong(), TravelTuning.WALK_MAX_AGE_SECONDS)
        assertEquals(age["drive"]!!.jsonPrimitive.int.toLong(), TravelTuning.DRIVE_MAX_AGE_SECONDS)
        assertEquals(age["bike"]!!.jsonPrimitive.int.toLong(), TravelTuning.BIKE_MAX_AGE_SECONDS)
        assertEquals(c["lastBoatSlackMinutes"]!!.jsonPrimitive.int.toLong(), LiveTuning.LAST_BOAT_SLACK_MINUTES)
        assertEquals(c["cannotSpacingSeconds"]!!.jsonPrimitive.int.toLong(), LiveTuning.CANNOT_SPACING_SECONDS)
        assertEquals(c["tripCapMinutes"]!!.jsonPrimitive.int.toLong(), LiveTuning.TRIP_CAP_MINUTES)
        assertEquals(c["hereHorizonMinutes"]!!.jsonPrimitive.int.toLong(), LiveTuning.HERE_HORIZON_MINUTES)
        assertEquals(c["goneDismissMinutes"]!!.jsonPrimitive.int.toLong(), LiveTuning.GONE_DISMISS_MINUTES)
        assertEquals(c["estimateFreshSeconds"]!!.jsonPrimitive.int.toLong(), FRESH_ESTIMATE_SECONDS)
    }

    @Test
    fun cases() {
        var n = 0
        for (group in listOf("countdown", "follow", "trip", "woodstock")) {
            for (c in doc[group]!!.jsonObject["cases"]!!.jsonArray) {
                for (clock in ClockFormat.entries) run(c.jsonObject, clock)
                n++
            }
        }
        assertEquals(111, n)
    }

    /** live/holder.json, in the order the alerts are written and the other way round: the order never matters. */
    @Test
    fun oneCountdownAtATime() {
        val cases = Fixtures.load("live/holder.json")["cases"]!!.jsonArray.map { it.jsonObject }
        for (c in cases) {
            val alerts =
                c["alerts"]!!.jsonArray.map { it.jsonObject }.map {
                    CountdownAlert(it["key"].str!!, inst(it["leaveBy"])!!, inst(it["fireAt"])!!, inst(it["departure"])!!)
                }
            for (list in listOf(alerts, alerts.reversed())) {
                val got = countdownAlert(list, c["showing"].str, inst(c["busyUntil"]), inst(c["now"])!!)
                assertEquals(c["expect"].str, got, c["id"].str)
            }
        }
        assertEquals(29, cases.size)
    }

    /** liveContent replaces liveCountdownText, whose glance/cases.json `live` line and route it reproduces exactly. */
    @Test
    fun glanceLive() {
        for (g in Fixtures.load("glance/cases.json")["live"]!!.jsonArray.map { it.jsonObject }) {
            val board = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), g["board"]!!)
            val plan = g["plan"]!!.jsonObject
            for (clock in ClockFormat.entries) {
                val key = Fixtures.clockKey(clock)
                val out =
                    liveContent(
                        board,
                        LiveFollow(g["sailingId"].str!!),
                        parseInstant(g["now"].str!!),
                        LiveSettings(
                            accessMinutes = plan["accessMinutes"]!!.jsonPrimitive.int,
                            marginMinutes = plan["marginMinutes"]!!.jsonPrimitive.int,
                            mode = TravelMode.Walk,
                            pace = "usual",
                            variant = LiveVariant.WhenBoat,
                            noun = "ferry",
                            deviceZone = board.timeZone,
                            clock = clock,
                        ),
                    )
                val want = g["expect"]!!.jsonObject[key]!!.jsonObject
                val face = out.content!!.face
                assertEquals(want["line"].str, face.lines[0]?.text, "${g["id"].str} ($key) line")
                assertEquals(want["route"].str, face.route.text, "${g["id"].str} ($key) route")
                assertEquals(parseInstant(g["expect"]!!.jsonObject["leaveBy"].str!!), face.leaveBy, "${g["id"].str} ($key) leaveBy")
            }
        }
    }
}
