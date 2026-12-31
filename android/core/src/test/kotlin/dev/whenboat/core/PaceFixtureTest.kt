package dev.whenboat.core

import dev.whenboat.core.CommuteFixtures.flag
import dev.whenboat.core.CommuteFixtures.instant
import dev.whenboat.core.CommuteFixtures.number
import dev.whenboat.core.CommuteFixtures.numberOrNull
import dev.whenboat.core.CommuteFixtures.obj
import dev.whenboat.core.engine.AccessTo
import dev.whenboat.core.engine.BasisSource
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.FloorParts
import dev.whenboat.core.engine.GateNext
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.HoldSource
import dev.whenboat.core.engine.PaceBand
import dev.whenboat.core.engine.PaceHeld
import dev.whenboat.core.engine.PaceHoldCall
import dev.whenboat.core.engine.PaceHoldKey
import dev.whenboat.core.engine.PaceSteps
import dev.whenboat.core.engine.PaceTuning
import dev.whenboat.core.engine.RefixBand
import dev.whenboat.core.engine.RowTravel
import dev.whenboat.core.engine.Spoken
import dev.whenboat.core.engine.TravelBasis
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.TravelTuning
import dev.whenboat.core.engine.UnbandedBasis
import dev.whenboat.core.engine.UsualSource
import dev.whenboat.core.engine.UsualTime
import dev.whenboat.core.engine.atFrom
import dev.whenboat.core.engine.atTerminalText
import dev.whenboat.core.engine.bandFloor
import dev.whenboat.core.engine.beyondWalkBasis
import dev.whenboat.core.engine.chooseMode
import dev.whenboat.core.engine.holdCandidate
import dev.whenboat.core.engine.leaveBy
import dev.whenboat.core.engine.lookEstimate
import dev.whenboat.core.engine.neverTimed
import dev.whenboat.core.engine.paceBasis
import dev.whenboat.core.engine.paceEffect
import dev.whenboat.core.engine.paceHold
import dev.whenboat.core.engine.pacedMinutes
import dev.whenboat.core.engine.refixAt
import dev.whenboat.core.engine.rowBasis
import dev.whenboat.core.engine.rowTravel
import dev.whenboat.core.engine.scaleMinutes
import dev.whenboat.core.engine.travelFootnote
import dev.whenboat.core.engine.unbandedBasis
import dev.whenboat.core.engine.unplaced
import dev.whenboat.core.engine.untimed
import dev.whenboat.core.engine.usualMinutes
import dev.whenboat.core.engine.usualTakesLine
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import java.time.Instant
import kotlin.test.assertEquals

/** pace/cases.json: every group of the time to the terminal, in 12 h and 24 h where a group has strings, and the tunables' tables. */
@RunWith(Parameterized::class)
class PaceFixtureTest(
    private val family: String,
    private val id: String,
    private val clock: ClockFormat,
) {
    companion object {
        private val doc by lazy { Fixtures.load("pace/cases.json") }
        private val worded = setOf("paceEffect", "footnote", "atTerminalText")
        private val families =
            listOf(
                "floor",
                "percent",
                "pace",
                "paceEffect",
                "mode",
                "beyondWalk",
                "untimed",
                "unplaced",
                "neverTimed",
                "usual",
                "gettingThereFor",
                "gettingThereFrom",
                "lookEstimate",
                "candidate",
                "hold",
                "basis",
                "unbanded",
                "rowBasis",
                "usualLine",
                "rowTravel",
                "refixAt",
                "leaveBy",
                "footnote",
                "atFrom",
                "atTerminalText",
            )

        @JvmStatic
        @Parameterized.Parameters(name = "{0}/{1} [{2}]")
        fun cases(): List<Array<Any>> =
            families.flatMap { f ->
                CommuteFixtures.cases(doc, f).flatMap { c ->
                    val clocks = if (f in worded) ClockFormat.entries else listOf(ClockFormat.H12)
                    clocks.map { arrayOf<Any>(f, c["id"].str!!, it) }
                }
            } + listOf(arrayOf("choices", "tables", ClockFormat.H12))
    }

    private val c by lazy { CommuteFixtures.cases(doc, family).first { it["id"].str == id } }
    private val key = Fixtures.clockKey(clock)

    private val checks: Map<String, () -> Unit> =
        mapOf(
            "floor" to { assertEquals(c["expect"].number, bandFloor(floorParts())) },
            "percent" to ::percent,
            "pace" to { assertEquals(c["expect"].number, pacedMinutes(CommuteFixtures.estimate(c["band"])!!, c["pace"].str)) },
            "paceEffect" to { assertEquals(said(c["expect"]), paceEffect(CommuteFixtures.estimate(c["band"]), c["pace"].str)) },
            "mode" to ::mode,
            "beyondWalk" to ::beyondWalk,
            "untimed" to {
                val source = UsualSource.entries.first { it.wire == c["source"].str }
                assertEquals(c["expect"].flag, untimed(c["canLocate"].flag, c["locationOn"].flag, source))
            },
            "unplaced" to {
                val source = UsualSource.entries.first { it.wire == c["source"].str }
                val way = GettingThere.of(c["way"].str)
                assertEquals(c["expect"].flag, unplaced(c["estimates"].flag, source, way, c["placed"].flag, c["straight"].flag))
            },
            "neverTimed" to {
                val source = UsualSource.entries.first { it.wire == c["source"].str }
                val memory = CommuteFixtures.memory(c["memory"])
                assertEquals(
                    c["expect"].flag,
                    neverTimed(c["estimates"].flag, c["terminal"].str!!, source, GettingThere.of(c["way"].str), memory),
                )
            },
            "usual" to ::usual,
            "gettingThereFor" to {
                val s = c["settings"]!!.jsonObject
                val own =
                    s["terminals"]!!
                        .jsonObject[c["terminal"].str]
                        ?.jsonObject
                        ?.get("gettingThere")
                        .str
                assertEquals(c["expect"].str, GettingThere.forTerminal(own, GettingThere.of(s["gettingThere"].str)).wire)
            },
            "gettingThereFrom" to { assertEquals(c["expect"].str, GettingThere.fromLabel(c["name"].str!!, c["lang"].str!!)) },
            "lookEstimate" to ::look,
            "candidate" to ::candidate,
            "hold" to ::hold,
            "basis" to ::basis,
            "unbanded" to ::unbanded,
            "rowBasis" to ::row,
            "usualLine" to ::usualLine,
            "rowTravel" to ::rowTravelCase,
            "refixAt" to ::refix,
            "leaveBy" to ::leave,
            "footnote" to ::footnote,
            "atFrom" to ::gate,
            "atTerminalText" to ::gateText,
            "choices" to ::choices,
        )

    @Test
    fun matchesGolden() = checks.getValue(family)()

    private fun row() = assertEquals(c["expect"].number, rowBasis(c["basis"].number, c["T"].number, at("effectiveDeparture"), at("now")))

    private fun usualLine() {
        val u = c["usual"]!!.jsonObject
        val t = c["terminal"].obj
        val got =
            usualTakesLine(
                UsualSource.entries.first { it.wire == u["source"].str },
                CommuteFixtures.mode(u["mode"]),
                GettingThere.of(c["gettingThere"].str),
                ownTime = t?.get("ownTime")?.flag ?: false,
                drove = t?.get("drove")?.flag ?: false,
                terminalGettingThere = t?.get("gettingThere").str,
            )
        assertEquals(c["expect"].flag, got)
    }

    private fun basisSource(e: JsonElement?) = BasisSource.entries.first { it.name.replaceFirstChar(Char::lowercase) == e.str }

    private fun rowTravelCase() {
        val got =
            rowTravel(
                c["today"].flag,
                c["basis"].number,
                c["T"].number,
                basisSource(c["source"]),
                CommuteFixtures.mode(c["bandMode"]),
                c["usualDrives"].flag,
                at("effectiveDeparture"),
                at("now"),
            )
        val e = c["expect"]!!.jsonObject
        assertEquals(RowTravel(e["minutes"].number, e["drives"].flag), got)
    }

    private fun refixBand(e: JsonElement?) = e.obj?.let { RefixBand(it["observedAt"].instant!!, it["hiMinutes"].number) }

    private fun refix() {
        val got =
            refixAt(
                GettingThere.of(c["setting"].str),
                refixBand(c["walkBand"]),
                refixBand(c["driveBand"]),
                c["gateFixAt"].instant,
                bikeBand = refixBand(c["bikeBand"]),
                straightAt = c["straightAt"].instant,
            )
        assertEquals(c["expect"].instant, got)
    }

    private fun leave() {
        val got = leaveBy(at("effectiveDeparture"), c["travelMinutes"].number, c["bufferMinutes"].numberOrNull)
        assertEquals(c["expect"].instant, got)
    }

    private fun at(name: String): Instant = c[name].instant!!

    /** `{ text: { h12, h24 }, spoken: { h12, h24 } }` for this clock, or null. */
    private fun said(e: JsonElement?): Spoken? =
        e.obj?.let { Spoken(it["text"]!!.jsonObject[key].str!!, it["spoken"]!!.jsonObject[key].str!!) }

    private fun accessTo() = AccessTo.entries.first { it.wire == c["accessTo"].str }

    private fun floorParts() =
        FloorParts(
            mode = CommuteFixtures.mode(c["mode"])!!,
            loMinutes = c["loMinutes"].number,
            hiMinutes = c["hiMinutes"].number,
            reachMinutes = c["reachMinutes"].number,
            crossingDelayMinutes = c["crossingDelayMinutes"].number,
            approachDelayMinutes = c["approachDelayMinutes"].number,
            parkingMinutes = c["parkingMinutes"].numberOrNull,
            bikeBoardingMinutes = c["bikeBoardingMinutes"].numberOrNull,
        )

    private fun percent() {
        val band = CommuteFixtures.estimate(c["band"])!!
        val expected = c["expect"]!!.jsonObject.mapValues { it.value.jsonPrimitive.int }
        assertEquals(expected, expected.mapValues { (percent, _) -> scaleMinutes(band, percent.toInt()) })
    }

    private fun mode() {
        val got =
            chooseMode(
                GettingThere.of(c["setting"].str),
                c["walkBand"].obj?.get("hiMinutes").numberOrNull,
                c["driveBand"].obj?.get("hiMinutes").numberOrNull,
                bikeHiMinutes = c["bikeBand"].obj?.get("hiMinutes").numberOrNull,
            )
        val e = c["expect"]!!.jsonObject
        assertEquals(e["mode"].str, got.mode?.wire ?: "none")
    }

    private fun beyondWalk() {
        val got = beyondWalkBasis(c["usual"].number, CommuteFixtures.estimate(c["driveBand"])!!, c["pace"].str)
        val e = c["expect"]!!.jsonObject
        assertEquals(e["minutes"].number to e["source"].str, got.minutes to got.source.wire)
    }

    private fun usualTime(o: JsonObject) =
        UsualTime(
            o["minutes"].number,
            UsualSource.entries.first { it.wire == o["source"].str },
            CommuteFixtures.mode(o["mode"]),
            o["pastDate"].flag,
        )

    private fun usual() {
        val timing = CommuteFixtures.timing(c["settings"])
        val memory = CommuteFixtures.memory(c["memory"])
        val got = usualMinutes(c["terminal"].str!!, timing, memory, c["pace"].str, at("now"), c["timeZone"].str!!)
        assertEquals(usualTime(c["expect"]!!.jsonObject), got)
    }

    private fun source(e: JsonElement?) = HoldSource.entries.first { it.wire == e.str }

    private fun candidate() {
        val got = holdCandidate(CommuteFixtures.paceBand(c["band"])!!, c["T"].number, c["pace"].str)
        val e = c["expect"]!!.jsonObject
        assertEquals(e["minutes"].number to source(e["source"]), got.minutes to got.source)
    }

    private fun holdKey(o: JsonObject) = PaceHoldKey(o["terminal"].str!!, CommuteFixtures.mode(o["mode"]), o["T"].number, o["pace"].str!!)

    private fun held(e: JsonElement?): PaceHeld? =
        e.obj?.let {
            PaceHeld(
                holdKey(it["key"]!!.jsonObject),
                it["minutes"].number,
                source(it["source"]),
                CommuteFixtures.paceBand(it["band"])!!,
            )
        }

    private fun hold() {
        var held = held(c["start"])
        c["steps"]!!.jsonArray.forEachIndexed { i, step ->
            val call = step.jsonObject["call"]!!.jsonObject
            val callKey = holdKey(call["key"]!!.jsonObject)
            held =
                paceHold(
                    held,
                    if (call["event"].str == "show") {
                        PaceHoldCall.Show(callKey, call["now"].instant!!)
                    } else {
                        PaceHoldCall.Fix(callKey, call["near"].flag, CommuteFixtures.paceBand(call["band"]))
                    },
                )
            assertEquals(held(step.jsonObject["expect"]), held, "step ${i + 1}: ${step.jsonObject["why"].str}")
        }
    }

    private fun basis() {
        val got = paceBasis(c["near"].flag, held(c["held"]), c["T"].number, CommuteFixtures.paceBand(c["hereBand"]))
        val e = c["expect"]!!.jsonObject
        assertEquals(e["basis"].number to e["fromBand"].flag, got.basis to got.fromBand)
    }

    private fun unbanded() {
        val got =
            unbandedBasis(
                c["near"].flag,
                held(c["held"]),
                c["T"].number,
                c["pace"].str,
                CommuteFixtures.estimate(c["driveBand"]),
                c["straight"].numberOrNull,
            )
        val e = c["expect"]!!.jsonObject
        assertEquals(UnbandedBasis(e["basis"].number, basisSource(e["source"])), got)
    }

    private fun travelBasis(o: JsonObject): TravelBasis =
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
                TravelBasis.Usual(usualTime(o))
            }

            "driveFloor" -> {
                TravelBasis.DriveFloor(o["minutes"].number)
            }

            else -> {
                TravelBasis.AtTerminal
            }
        }

    private fun footnote() {
        val got =
            travelFootnote(travelBasis(c["basis"]!!.jsonObject), c["bufferMinutes"].numberOrNull, accessTo(), c["timeZone"].str!!, clock)
        assertEquals(said(c["expect"]), got)
    }

    private fun gate() {
        val band =
            c["band"].obj?.let {
                PaceBand(it["loMinutes"].number, 0, it["reachMinutes"].number, 0, it["precise"].flag, it["agrees"].flag, Instant.EPOCH)
            }
        val got = atFrom(CommuteFixtures.mode(c["mode"]), band, c["atTerminal"].str, c["from"].str!!)
        val e = c["expect"]!!.jsonObject
        assertEquals(e["atFrom"].flag to e["suppressReach"].flag, got.atFrom to got.suppressReach)
    }

    private fun look() {
        val got = lookEstimate(c["atFrom"].flag, CommuteFixtures.mode(c["mode"]), CommuteFixtures.estimate(c["band"]))
        assertEquals(CommuteFixtures.tripEstimate(c["expect"]), got)
    }

    private fun gateText() {
        val next = c["next"].obj?.let { GateNext(it["ferry"].instant!!, it["arrival"].instant) }
        val got = atTerminalText(at("now"), at("departure"), at("ferry"), next, accessTo(), c["timeZone"].str!!, clock)
        val e = c["expect"]!!.jsonObject
        assertEquals(
            listOf("headline", "detail", "next", "spoken").map { e[it]!!.jsonObject[key].str } + e["nextChange"].instant,
            listOf(got.headline, got.detail, got.next, got.spoken, got.nextChange),
        )
    }

    /** The tunable choices each sit in one table; this pins the engine's to the fixture's. */
    private fun choices() {
        val steps = doc["paces"]!!.jsonObject["steps"]!!.jsonArray.map { it.jsonObject }
        assertEquals(
            steps.map { listOf(it["id"].str, it["percent"].number, it["label"].str, it["line"].str, it["default"].flag) },
            PaceSteps.ALL.map { listOf(it.id, it.percent, it.label, it.line, it.isDefault) },
        )
        val options = doc["gettingThere"]!!.jsonObject["options"]!!.jsonArray.map { it.jsonObject }
        assertEquals(
            options.map { listOf(it["id"].str, it["label"].str, it["line"].str, it["default"].flag) },
            GettingThere.entries.map { listOf(it.wire, it.label, it.line, it.isDefault) },
        )
        val k = doc["constants"]!!.jsonObject
        val buffer = k["buffer"]!!.jsonObject
        assertEquals(
            listOf("agePadMinutes", "defaultMinutes", "usualDates").map { k[it].number } +
                listOf("default", "woodstockDefault", "min", "max").map { buffer[it].number },
            listOf(
                PaceTuning.AGE_PAD_MINUTES,
                PaceTuning.DEFAULT_MINUTES,
                PaceTuning.USUAL_DATES,
                PaceTuning.BUFFER_DEFAULT_MINUTES,
                PaceTuning.WOODSTOCK_BUFFER_DEFAULT_MINUTES,
                PaceTuning.BUFFER_MIN_MINUTES,
                PaceTuning.BUFFER_MAX_MINUTES,
            ),
        )
        assertEquals(k["typedChoices"]!!.jsonArray.map { it.jsonPrimitive.int }, PaceTuning.TYPED_CHOICES)
        assertEquals(k["hereHorizonMinutes"]!!.jsonPrimitive.long, PaceTuning.HERE_HORIZON_MINUTES)
        assertEquals(k["holdKeepMinutes"]!!.jsonPrimitive.long, PaceTuning.HOLD_KEEP_MINUTES)
        assertEquals(TravelTuning.HERE_HORIZON_MINUTES, PaceTuning.HERE_HORIZON_MINUTES)
        assertEquals(TravelMode.Walk, GettingThere.DEFAULT.let { TravelMode.of(it.wire) })
    }
}
