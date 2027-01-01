package dev.whenboat.core

import dev.whenboat.core.CommuteFixtures.flag
import dev.whenboat.core.CommuteFixtures.instant
import dev.whenboat.core.CommuteFixtures.number
import dev.whenboat.core.CommuteFixtures.obj
import dev.whenboat.core.CommuteFixtures.strings
import dev.whenboat.core.engine.MemoryShape
import dev.whenboat.core.engine.Pick
import dev.whenboat.core.engine.TripBoard
import dev.whenboat.core.engine.TripBoardDay
import dev.whenboat.core.engine.TripCatalog
import dev.whenboat.core.engine.TripChoice
import dev.whenboat.core.engine.TripFix
import dev.whenboat.core.engine.TripInput
import dev.whenboat.core.engine.TripKey
import dev.whenboat.core.engine.TripLook
import dev.whenboat.core.engine.TripPair
import dev.whenboat.core.engine.TripSource
import dev.whenboat.core.engine.TripStop
import dev.whenboat.core.engine.TripTuning
import dev.whenboat.core.engine.chooseTrip
import dev.whenboat.core.engine.defaultDestination
import dev.whenboat.core.engine.lastDeparture
import dev.whenboat.core.engine.pickStop
import dev.whenboat.core.engine.pickTrip
import dev.whenboat.core.engine.recordLook
import dev.whenboat.core.engine.settlePick
import dev.whenboat.core.engine.setupState
import dev.whenboat.core.engine.tripAnnouncement
import dev.whenboat.core.engine.tripCaption
import dev.whenboat.core.engine.tripDecision
import dev.whenboat.core.model.DateStatus
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.TerminalRef
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.double
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import kotlin.test.assertEquals

/** trip/cases.json: which trip is on screen, the manual pick, the trip memory, the captions and the pinned tuning. */
@RunWith(Parameterized::class)
class TripFixtureTest(
    private val family: String,
    private val id: String,
) {
    companion object {
        private val doc by lazy { Fixtures.load("trip/cases.json") }
        private val families =
            listOf(
                "captions",
                "chooseTrip",
                "settlePick",
                "pickTrip",
                "recordLook",
                "defaultDestination",
                "pickStop",
                "lastDeparture",
                "tripAnnouncement",
                "setup",
                "decision",
            )

        @JvmStatic
        @Parameterized.Parameters(name = "{0}/{1}")
        fun cases(): List<Array<Any>> =
            families.flatMap { f -> CommuteFixtures.cases(doc, f).map { arrayOf<Any>(f, it["id"].str!!) } } +
                listOf(arrayOf("constants", "tuning"))
    }

    private val c by lazy { CommuteFixtures.cases(doc, family).first { it["id"].str == id } }

    private val checks: Map<String, () -> Unit> =
        mapOf(
            "captions" to ::captions,
            "chooseTrip" to { assertEquals(choice(c["expect"]), chooseTrip(input(c["input"]!!.jsonObject))) },
            "settlePick" to
                { assertEquals(pick(c["expect"]), settlePick(pick(c["pick"]), CommuteFixtures.located(c["located"]), c["now"].instant!!)) },
            "pickTrip" to ::picks,
            "recordLook" to ::records,
            "defaultDestination" to ::destination,
            "pickStop" to ::pickedStop,
            "lastDeparture" to ::last,
            "tripAnnouncement" to ::announcement,
            "setup" to ::setup,
            "decision" to ::decision,
            "constants" to ::constants,
        )

    @Test
    fun matchesGolden() = checks.getValue(family)()

    private fun pair(e: JsonElement?): TripPair? = e.obj?.let { TripPair(it["from"].str!!, it["to"].str!!) }

    private fun catalog(name: JsonElement?): TripCatalog {
        val o = doc["catalogs"]!!.jsonObject[name.str!!]!!.jsonObject
        return TripCatalog(
            terminals = Fixtures.json.decodeFromJsonElement(ListSerializer(TerminalRef.serializer()), o["terminals"]!!),
            pairs = o["pairs"]!!.jsonArray.map { pair(it)!! },
            replacedBy = o["replacedBy"]!!.jsonObject.mapValues { it.value.str!! },
        )
    }

    private fun boards(name: JsonElement?): List<TripBoard> =
        doc["boards"]!!.jsonObject[name.str!!]!!.jsonArray.map { b ->
            val o = b.jsonObject
            TripBoard(
                o["from"].str!!,
                o["to"].str!!,
                o["days"]!!.jsonArray.map { d ->
                    val day = d.jsonObject
                    val status = Fixtures.json.decodeFromJsonElement(DateStatus.serializer(), day["status"]!!)
                    TripBoardDay(day["date"].str!!, status, day["sailings"].number, day["lastDeparture"].instant)
                },
            )
        }

    private fun pick(e: JsonElement?): Pick? =
        e.obj?.let { Pick(it["from"].str!!, it["to"].str!!, it["setAt"].instant!!, it["lastShownAt"].instant!!, it["at"].strings) }

    private fun input(o: JsonObject) =
        TripInput(
            catalog = catalog(o["catalog"]),
            boards = boards(o["boards"]),
            timeZone = o["timeZone"].str!!,
            now = o["now"].instant!!,
            trip = pair(o["trip"]),
            pick = pick(o["pick"]),
            located = CommuteFixtures.located(o["located"]),
            memory = CommuteFixtures.memory(o["memory"]),
            seed = pair(o["seed"]),
            fix =
                o["fix"].obj?.let { f ->
                    TripFix(
                        observedAt = f["observedAt"].instant!!,
                        accuracyMeters = f["accuracyMeters"]!!.jsonPrimitive.double,
                        crowMm = f["crowMm"]!!.jsonObject.mapValues { it.value.jsonPrimitive.long },
                        demo = CommuteFixtures.demo(f["demo"]),
                        speedMps = f["speedMps"]?.takeIf { it !is JsonNull }?.jsonPrimitive?.double,
                        onLand = f["onLand"]!!.jsonPrimitive.boolean,
                    )
                },
        )

    private fun source(e: JsonElement?) = TripSource.entries.first { it.wire == e.str }

    private fun choice(e: JsonElement?): TripChoice? =
        e.obj?.let {
            TripChoice(
                it["from"].str,
                it["to"].str,
                source(it["source"]),
                it["guessed"].flag,
                it["caption"].str,
                it["spokenCaption"].str,
                it["nextChange"].instant,
            )
        }

    private fun captions() {
        val got = tripCaption(source(c["source"]), CommuteFixtures.located(c["located"]))
        val e = c["expect"]!!.jsonObject
        assertEquals(e["caption"].str to e["spokenCaption"].str, got.caption to got.spokenCaption)
    }

    private fun lookFields(look: TripLook?) = look?.let { listOf(it.near, it.from, it.to, it.picked, it.guessed) }

    private fun picks() {
        val got = pickTrip(input(c["input"]!!.jsonObject), pair(c["choice"]))
        val e = c["expect"]!!.jsonObject
        assertEquals(pick(e["pick"]), got.pick, "pick")
        val look = e["look"].obj?.let { listOf(it["near"].str, it["from"].str, it["to"].str, it["picked"].flag, it["guessed"].flag) }
        assertEquals(look, lookFields(got.look), "look")
    }

    private fun records() {
        val l = c["look"]!!.jsonObject
        val look =
            TripLook(
                near = l["near"].str,
                from = l["from"].str!!,
                to = l["to"].str!!,
                picked = l["picked"].flag,
                guessed = l["guessed"].flag,
                boatAt = l["boatAt"].instant,
                est = CommuteFixtures.tripEstimate(l["est"]),
                replaces = l["replaces"].obj?.let { TripKey(it["near"].str, it["from"].str!!, it["to"].str!!) },
            )
        val got = recordLook(CommuteFixtures.memory(c["memory"]), look, c["now"].instant!!, c["timeZone"].str!!)
        assertEquals(CommuteFixtures.memory(c["expect"]).map(CommuteFixtures::fields), got.map(CommuteFixtures::fields))
    }

    private fun destination() {
        val got =
            defaultDestination(catalog(c["catalog"]), boards(c["boards"]), c["terminal"].str!!, c["now"].instant!!, c["timeZone"].str!!)
        assertEquals(c["expect"].str, got)
    }

    private fun pickedStop() {
        val got =
            pickStop(
                catalog(c["catalog"]),
                boards(c["boards"]),
                pair(c["shown"]),
                TripStop.entries.first { it.name.lowercase() == c["stop"].str },
                c["terminal"].str!!,
                c["now"].instant!!,
                c["timeZone"].str!!,
            )
        assertEquals(pair(c["expect"]), got)
    }

    private fun last() {
        val board = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), c["board"]!!)
        val got = lastDeparture(board, c["serviceDate"].str!!)
        val e = c["expect"]!!.jsonObject
        assertEquals(e["kind"].str to e["at"].instant, got.kind.wire to got.at)
    }

    private fun announcement() {
        val got = tripAnnouncement(choice(c["previous"]), choice(c["next"])!!, catalog(c["catalog"]))
        assertEquals(c["expect"].str, got)
    }

    private fun setup() {
        val got = setupState(c["useLocation"].flag, c["askedAt"].instant, c["granted"].flag, c["known"].flag)
        val e = c["expect"]!!.jsonObject
        assertEquals(e["ask"].flag to e["locationOn"].flag, got.ask to got.locationOn)
        assertEquals(e["find"].flag, got.find)
    }

    private fun decision() {
        val i = c["input"]!!.jsonObject
        val got = tripDecision(input(i), CommuteFixtures.timing(i["settings"]), i["pace"].str)
        val expected =
            c["expect"]!!.jsonArray.map { it.jsonObject }.map { e ->
                listOf(e["at"].instant, e["from"].str, e["to"].str, e["minutes"].number, CommuteFixtures.mode(e["mode"]))
            }
        // Field by field: a leg prints redacted.
        assertEquals(expected, got.timeline.map { listOf(it.at, it.from, it.to, it.minutes, it.mode) })
    }

    /** The engine hard-codes the tuning; this pins it to the fixture's one table of constants. */
    private fun constants() {
        val k = doc["constants"]!!.jsonObject
        val weights = k["weights"]!!.jsonObject
        val habit = k["newHabit"]!!.jsonObject
        assertEquals(k["memoryShape"].str, TripTuning.MEMORY_SHAPE.wire)
        assertEquals(MemoryShape.NearAndEst, TripTuning.MEMORY_SHAPE)
        assertEquals(
            listOf(
                "noonMinutes",
                "eveningFloorMinutes",
                "memoryMaxEntries",
                "roundToMinutes",
                "seededGoAtRealEntries",
            ).map { k[it].number } +
                listOf("picked", "guessed", "looked").map { weights[it].number } + habit["picks"].number,
            listOf(
                TripTuning.NOON_MINUTES,
                TripTuning.EVENING_FLOOR_MINUTES,
                TripTuning.MEMORY_MAX_ENTRIES,
                TripTuning.ROUND_TO_MINUTES,
                TripTuning.SEEDED_GO_AT_REAL_ENTRIES,
                TripTuning.WEIGHT_PICKED,
                TripTuning.WEIGHT_GUESSED,
                TripTuning.WEIGHT_LOOKED,
                TripTuning.NEW_HABIT_PICKS,
            ),
        )
        assertEquals(
            listOf(k["keepHours"], k["pickGraceMinutes"], k["scoreDays"], habit["withinDates"]).map { it!!.jsonPrimitive.long },
            listOf(TripTuning.KEEP_HOURS, TripTuning.PICK_GRACE_MINUTES, TripTuning.SCORE_DAYS, TripTuning.NEW_HABIT_WITHIN_DATES),
        )
        val direction = k["direction"]!!.jsonObject
        assertEquals(
            listOf("marginAccuracyTimes", "marginMinMeters", "nearWithinMeters", "fixMaxAgeMinutes", "futureToleranceSeconds").map {
                direction[it]!!.jsonPrimitive.long
            },
            listOf(
                TripTuning.DIRECTION_MARGIN_ACCURACY_TIMES.toLong(),
                TripTuning.DIRECTION_MARGIN_MIN_METERS.toLong(),
                TripTuning.DIRECTION_NEAR_WITHIN_METERS.toLong(),
                TripTuning.DIRECTION_FIX_MAX_AGE_MINUTES,
                TripTuning.DIRECTION_FUTURE_TOLERANCE_SECONDS,
            ),
        )
        assertEquals(direction["movingAboveMps"]!!.jsonPrimitive.double, TripTuning.DIRECTION_MOVING_ABOVE_MPS)
    }
}
