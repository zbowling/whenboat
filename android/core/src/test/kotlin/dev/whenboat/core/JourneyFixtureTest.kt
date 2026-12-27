package dev.whenboat.core

import dev.whenboat.core.CommuteFixtures.flag
import dev.whenboat.core.CommuteFixtures.instant
import dev.whenboat.core.CommuteFixtures.number
import dev.whenboat.core.CommuteFixtures.obj
import dev.whenboat.core.engine.AccessTo
import dev.whenboat.core.engine.DistanceUnits
import dev.whenboat.core.engine.LocationGrant
import dev.whenboat.core.engine.Spoken
import dev.whenboat.core.engine.TravelBasis
import dev.whenboat.core.engine.UsualSource
import dev.whenboat.core.engine.UsualTime
import dev.whenboat.core.engine.YouFix
import dev.whenboat.core.engine.YouLine
import dev.whenboat.core.engine.YouLineInput
import dev.whenboat.core.engine.YouLineResult
import dev.whenboat.core.engine.YouLocation
import dev.whenboat.core.engine.distanceUnits
import dev.whenboat.core.engine.hereDistance
import dev.whenboat.core.engine.legLabel
import dev.whenboat.core.engine.youLine
import dev.whenboat.core.engine.youLocation
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import kotlin.test.assertEquals

/**
 * labels/cases.json: the journey line above FROM (commute-model.md "The
 * journey line"): `distanceUnits`, `hereDistances`, `legLabels`, `youLines`.
 * No times, so one run per case.
 */
@RunWith(Parameterized::class)
class JourneyFixtureTest(
    private val family: String,
    private val id: String,
) {
    companion object {
        private val doc by lazy { Fixtures.load("labels/cases.json") }

        private fun cases(family: String) = doc[family]!!.jsonObject["cases"]!!.jsonArray.map { it.jsonObject }

        @JvmStatic
        @Parameterized.Parameters(name = "{0}/{1}")
        fun cases(): List<Array<Any>> =
            listOf("distanceUnits", "hereDistances", "legLabels", "youLocations", "youLines").flatMap { f ->
                cases(f).map { c -> arrayOf<Any>(f, c["id"].str!!) }
            }
    }

    private val c by lazy { cases(family).first { it["id"].str == id } }

    private fun said(e: JsonElement?): Spoken? = e.obj?.let { Spoken(it["text"].str!!, it["spoken"].str!!) }

    private fun accessTo(e: JsonElement?) = AccessTo.entries.first { it.wire == e.str }

    private fun mm(e: JsonElement?): Long? = e?.takeIf { it !is JsonNull }?.jsonPrimitive?.long

    private fun basis(o: JsonObject): TravelBasis =
        when (o["kind"].str) {
            "band" -> {
                TravelBasis.Estimate(
                    CommuteFixtures.mode(o["mode"])!!,
                    CommuteFixtures.estimate(o["band"])!!,
                    o["pace"].str,
                    o["from"].instant,
                )
            }

            "usual" -> {
                val source = UsualSource.entries.first { it.wire == o["source"].str }
                val pastDate = o["pastDate"]!!.jsonPrimitive.boolean
                TravelBasis.Usual(UsualTime(o["minutes"].number, source, CommuteFixtures.mode(o["mode"]), pastDate))
            }

            "driveFloor" -> {
                TravelBasis.DriveFloor(o["minutes"].number)
            }

            else -> {
                TravelBasis.AtTerminal
            }
        }

    @Test
    fun matchesGolden() {
        when (family) {
            "distanceUnits" -> {
                assertEquals(DistanceUnits.of(c["expect"].str), distanceUnits(c["region"].str))
            }

            "hereDistances" -> {
                assertEquals(said(c["expect"]), hereDistance(mm(c["crowMm"])!!, DistanceUnits.of(c["units"].str)!!))
            }

            "legLabels" -> {
                assertEquals(
                    said(c["expect"]),
                    legLabel(basis(c["basis"]!!.jsonObject), c["ownWay"].flag, c["hereBand"].flag, accessTo(c["accessTo"])),
                )
            }

            "youLocations" -> {
                val e = c["expect"]!!.jsonObject
                val got =
                    youLocation(
                        LocationGrant.of(c["grant"].str)!!,
                        c["fix"].obj?.let { CommuteFixtures.fix(it) },
                        CommuteFixtures.mode(c["mode"])!!,
                        c["now"].instant!!,
                    )
                assertEquals(YouFix(YouLocation.of(e["location"].str)!!, e["until"].instant), got)
            }

            else -> {
                val i = c["input"]!!.jsonObject
                val got =
                    youLine(
                        YouLineInput(
                            location = YouLocation.of(i["location"].str)!!,
                            atFrom = i["atFrom"].flag,
                            atTo = i["atTo"].flag,
                            crowMm = mm(i["crowMm"]),
                            units = DistanceUnits.of(i["units"].str)!!,
                            basis = basis(i["basis"]!!.jsonObject),
                            ownWay = i["ownWay"].flag,
                            hereBand = i["hereBand"].flag,
                            early = i["early"].flag,
                            accessTo = accessTo(i["accessTo"]),
                            from = i["from"].str!!,
                        ),
                    )
                val e = c["expect"]!!.jsonObject
                val line =
                    e["line"].obj?.let {
                        YouLine(it["text"].str!!, it["distance"].str!!, it["leg"].str, it["spoken"].str!!)
                    }
                assertEquals(YouLineResult(line, e["spokenFrom"].str!!), got)
            }
        }
    }
}
