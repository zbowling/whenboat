package dev.whenboat.core

import dev.whenboat.core.CommuteFixtures.flag
import dev.whenboat.core.CommuteFixtures.instant
import dev.whenboat.core.CommuteFixtures.number
import dev.whenboat.core.CommuteFixtures.strings
import dev.whenboat.core.engine.LocationGrant
import dev.whenboat.core.engine.NearCall
import dev.whenboat.core.engine.NearTuning
import dev.whenboat.core.engine.atTerminal
import dev.whenboat.core.engine.crowMm
import dev.whenboat.core.engine.located
import dev.whenboat.core.engine.nearHold
import dev.whenboat.core.engine.nearYou
import dev.whenboat.core.engine.nearerEnd
import dev.whenboat.core.engine.nearestTerminal
import dev.whenboat.core.engine.onLand
import dev.whenboat.core.model.TravelTable
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.double
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import kotlin.test.assertEquals

/** near/cases.json: atTerminal, nearerEnd, nearestTerminal, the nearHold sequences, located, nearYou, crow, and the pinned tuning. */
@RunWith(Parameterized::class)
class NearFixtureTest(
    private val family: String,
    private val id: String,
) {
    companion object {
        private val doc by lazy { Fixtures.load("near/cases.json") }
        private val tables = HashMap<String, TravelTable>()

        private fun table(name: String?): TravelTable? =
            name?.let {
                tables.getOrPut(
                    it,
                ) { Fixtures.json.decodeFromJsonElement(TravelTable.serializer(), doc["tables"]!!.jsonObject[it]!!) }
            }

        @JvmStatic
        @Parameterized.Parameters(name = "{0}/{1}")
        fun cases(): List<Array<Any>> =
            listOf("atTerminal", "nearerEnd", "nearestTerminal", "nearHold", "located", "nearYou", "crow", "land").flatMap { f ->
                CommuteFixtures.cases(doc, f).map { arrayOf<Any>(f, it["id"].str!!) }
            } + listOf(arrayOf("constants", "tuning"), arrayOf("constants", "counts"))
    }

    private val c by lazy { CommuteFixtures.cases(doc, family).first { it["id"].str == id } }

    @Test
    fun matchesGolden() {
        when (family) {
            "atTerminal" -> atTheTerminal()
            "nearerEnd" -> nearer()
            "nearestTerminal" -> nearest()
            "nearHold" -> hold()
            "located" -> assertEquals(CommuteFixtures.located(c["expect"]), located(CommuteFixtures.nearHold(c["held"])))
            "nearYou" -> picker()
            "crow" -> crow()
            "land" -> assertEquals(c["expect"].flag, onLand(table(c["table"].str), CommuteFixtures.fix(c["fix"]!!.jsonObject)))
            else -> if (id == "counts") counts() else constants()
        }
    }

    private fun grant() = LocationGrant.of(c["grant"].str)!!

    /** The journey line's distance: whole mm, or null past 60 km on either axis. */
    private fun crow() {
        val want = c["expect"]?.takeIf { it !is JsonNull }?.jsonPrimitive?.long
        assertEquals(want, crowMm(table(c["table"].str), c["terminal"].str!!, CommuteFixtures.fix(c["fix"]!!.jsonObject)))
    }

    /** The FROM picker's `Near you` rows: names only, closest first, at most 4. */
    private fun picker() {
        val fix = c["fix"]?.takeIf { it !is JsonNull }?.let { CommuteFixtures.fix(it.jsonObject) }
        val got = nearYou(table(c["table"].str), fix, grant(), c["now"].instant!!, c["held"].strings, c["listed"].strings)
        assertEquals(c["expect"].strings, got)
    }

    /** Every family ran with the case count the fixtures were written with. */
    private fun counts() {
        val families = listOf("atTerminal", "nearerEnd", "nearestTerminal", "nearHold", "located", "nearYou", "crow", "land")
        assertEquals(listOf(23, 56, 31, 40, 7, 30, 16, 10), families.map { CommuteFixtures.cases(doc, it).size })
    }

    private fun atTheTerminal() {
        val got = atTerminal(table(c["table"].str), CommuteFixtures.fix(c["fix"]!!.jsonObject), grant(), c["now"].instant!!)
        assertEquals(c["expect"].str, got)
    }

    private fun nearer() {
        val fix = CommuteFixtures.fix(c["fix"]!!.jsonObject)
        val got = nearerEnd(table(c["table"].str), c["a"].str!!, c["b"].str!!, fix, grant(), c["now"].instant!!)
        val e = c["expect"]!!.jsonObject
        assertEquals(
            listOf(e["end"].str, e["via"].str, e["off"].str, e["close"].flag, e["precise"].flag, CommuteFixtures.demo(e["demo"])),
            listOf(got.end, got.via?.wire, got.off?.wire, got.close, got.precise, got.demo),
        )
    }

    private fun nearest() {
        val got = nearestTerminal(table(c["table"].str), CommuteFixtures.fix(c["fix"]!!.jsonObject), grant(), c["now"].instant!!)
        assertEquals(CommuteFixtures.nearest(c["expect"]!!.jsonObject), got)
    }

    private fun hold() {
        var held = CommuteFixtures.nearHold(c["start"])
        c["steps"]!!.jsonArray.forEachIndexed { i, step ->
            val call = step.jsonObject["call"]!!.jsonObject
            held =
                nearHold(
                    held,
                    if (call["event"].str == "show") {
                        NearCall.Show(call["now"].instant!!)
                    } else {
                        NearCall.Fix(CommuteFixtures.nearest(call["result"]!!.jsonObject))
                    },
                )
            assertEquals(CommuteFixtures.nearHold(step.jsonObject["expect"]), held, "step ${i + 1}: ${step.jsonObject["why"].str}")
        }
    }

    private fun part(
        k: JsonObject,
        group: String,
        name: String,
    ) = k[group]!!.jsonObject[name]!!.jsonPrimitive

    /** The engine hard-codes the tuning; this pins it to the fixture's one table of constants. */
    private fun constants() {
        val k = doc["constants"]!!.jsonObject
        val expected =
            listOf(
                k["maxAgeSeconds"]!!.jsonPrimitive.long,
                k["futureToleranceSeconds"]!!.jsonPrimitive.long,
                k["maxRadiusMeters"]!!.jsonPrimitive.long,
                part(k, "noNetPad", "walkUnits").long,
                part(k, "noNetPad", "driveMinutes").long,
                part(k, "atTerminal", "withinMeters").long,
                part(k, "drive", "factorNumerator").long,
                part(k, "drive", "factorDenominator").long,
                part(k, "drive", "plusMinutes").long,
                part(k, "bridge", "maxDriveMinutes").long,
                part(k, "line", "ratio").long,
                part(k, "line", "capMeters").long,
                part(k, "line", "walkUnitMeters").long,
                part(k, "nearHold", "keepMinutes").long,
                part(k, "nearHold", "confirmSeconds").long,
            )
        val actual =
            listOf(
                NearTuning.MAX_AGE_SECONDS,
                NearTuning.FUTURE_TOLERANCE_SECONDS,
                NearTuning.MAX_RADIUS_METERS,
                NearTuning.WALK_NO_NET_PAD_UNITS,
                NearTuning.DRIVE_NO_NET_PAD_MINUTES,
                NearTuning.AT_WITHIN_METERS,
                NearTuning.DRIVE_FACTOR_NUMERATOR,
                NearTuning.DRIVE_FACTOR_DENOMINATOR,
                NearTuning.DRIVE_PLUS_MINUTES,
                NearTuning.BRIDGE_MAX_DRIVE_MINUTES,
                NearTuning.LINE_RATIO,
                NearTuning.LINE_CAP_METERS,
                NearTuning.WALK_UNIT_METERS,
                NearTuning.HOLD_KEEP_MINUTES,
                NearTuning.HOLD_CONFIRM_SECONDS,
            )
        assertEquals(expected, actual)
        assertEquals(k["movingAboveMps"]!!.jsonPrimitive.double, NearTuning.MOVING_ABOVE_MPS)
        assertEquals(part(k, "atTerminal", "maxAccuracyMeters").double, NearTuning.AT_MAX_ACCURACY_METERS)
        assertEquals(part(k, "bridge", "maxAccuracyMeters").double, NearTuning.BRIDGE_MAX_ACCURACY_METERS)
        assertEquals(k["candidatesMax"].number, NearTuning.CANDIDATES_MAX)
        assertEquals(k["nearYouMax"].number, NearTuning.NEAR_YOU_MAX)
        assertEquals(k["nearYouReachMinutes"].number.toLong(), NearTuning.NEAR_YOU_REACH_MINUTES)
    }
}
