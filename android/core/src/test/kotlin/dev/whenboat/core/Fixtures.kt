package dev.whenboat.core

import dev.whenboat.core.engine.AccessTo
import dev.whenboat.core.engine.Band
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.FootnoteSegment
import dev.whenboat.core.engine.Held
import dev.whenboat.core.engine.Here
import dev.whenboat.core.engine.HereStatus
import dev.whenboat.core.engine.HoldKey
import dev.whenboat.core.engine.HoldSource
import dev.whenboat.core.engine.OffReason
import dev.whenboat.core.engine.OtherWay
import dev.whenboat.core.engine.PaceHeld
import dev.whenboat.core.engine.PaceHoldKey
import dev.whenboat.core.engine.PacedPlan
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.PlanLine
import dev.whenboat.core.engine.RowStatus
import dev.whenboat.core.engine.TooFar
import dev.whenboat.core.engine.TravelBasis
import dev.whenboat.core.engine.TravelDemo
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.UsualSource
import dev.whenboat.core.engine.UsualTime
import dev.whenboat.core.engine.paceBasis
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.LineWindow
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File

/** Loads the shared golden fixtures owned by service/fixtures. */
object Fixtures {
    val dir: File =
        System.getProperty("whenboat.fixtures")?.let(::File)
            ?: File(System.getProperty("user.dir"), "../../service/fixtures")

    val json = Json { ignoreUnknownKeys = true }

    fun load(rel: String): JsonObject = json.parseToJsonElement(File(dir, rel).readText()).jsonObject

    fun scenarioIds(): List<String> = load("scenarios/index.json")["scenarios"]!!.jsonArray.map { it.jsonPrimitive.content }

    /** A fixture plan: `{ accessMinutes, marginMinutes, placeLabel, mode, parkingMinutes, ownMinutes, accessTo }`. */
    fun plan(o: JsonObject): Plan =
        Plan(
            accessMinutes = o["accessMinutes"]!!.jsonPrimitive.int,
            marginMinutes = o["marginMinutes"]!!.jsonPrimitive.int,
            placeLabel = o["placeLabel"].str,
            mode = TravelMode.of(o["mode"].str),
            parkingMinutes = o["parkingMinutes"]?.takeIf { it !is JsonNull }?.jsonPrimitive?.intOrNull,
            ownMinutes = o["ownMinutes"]?.takeIf { it !is JsonNull }?.jsonPrimitive?.boolean ?: false,
            accessTo = AccessTo.entries.firstOrNull { it.wire == o["accessTo"].str } ?: AccessTo.Terminal,
            line = planLine(o["line"]),
            untimed = o["untimed"]?.jsonPrimitive?.boolean ?: false,
            unplaced = o["unplaced"]?.jsonPrimitive?.boolean ?: false,
        )

    /** A scenario's plan with its `tooFar` input (absent or null: none). */
    fun scenarioPlan(sc: JsonObject): Plan {
        val t = sc["tooFar"] as? JsonObject ?: return plan(sc["plan"]!!.jsonObject)
        val demo = t["demo"]!!.jsonObject
        return plan(sc["plan"]!!.jsonObject).copy(
            tooFar =
                TooFar(
                    TravelMode.of(t["mode"].str)!!,
                    parseInstant(t["until"].str!!),
                    TravelDemo(demo["table"]!!.jsonPrimitive.boolean, demo["location"]!!.jsonPrimitive.boolean),
                ),
        )
    }

    /** The scenario's board with the case's patches. */
    fun caseBoard(
        c: JsonObject,
        sc: JsonObject,
    ): DepartureBoard {
        val b = sc["board"]!!.jsonObject
        val drop = c["drop"]?.jsonArray?.map { it.str }.orEmpty()
        val patches = c["sailings"] as? JsonObject
        val dates = c["dates"] as? JsonObject
        val sailings =
            b["sailings"]!!.jsonArray.map { it.jsonObject }.filter { it["id"].str !in drop }.map {
                JsonObject(it + (patches?.get(it["id"].str!!) as? JsonObject).orEmpty())
            }
        val days =
            b["dates"]!!.jsonArray.map { it.jsonObject }.map { d ->
                dates?.get(d["date"].str!!)?.let { JsonObject(d + ("status" to it)) } ?: d
            }
        val patched = JsonObject(b + ("sailings" to JsonArray(sailings)) + ("dates" to JsonArray(days)))
        return json.decodeFromJsonElement(DepartureBoard.serializer(), patched)
    }

    /**
     * The scenario's plan. A case with `atFrom`, `usual` or `heldEstimate` takes the commute model's: at the
     * from-terminal or not, with where the usual minutes came from (typed when it doesn't say), and with the estimate
     * the plan holds, which is also the one from here now.
     */
    fun casePlan(
        c: JsonObject,
        sc: JsonObject,
    ): Plan {
        val plan = scenarioPlan(sc)
        if (listOf("atFrom", "usual", "heldEstimate").all { c[it] == null }) return plan
        val usual = usualTime(c["usual"], plan.accessMinutes)
        val atFrom = c["atFrom"]?.jsonPrimitive?.boolean ?: false
        val paced = PacedPlan(plan.accessMinutes, false, TravelBasis.Usual(usual), usual, atFrom = atFrom)
        val held = (c["heldEstimate"] as? JsonObject)?.let { heldEstimate(it, sc, plan) }
        return plan.copy(paced = held?.let { paced.holding(it, plan.accessMinutes) } ?: paced)
    }

    private fun usualTime(
        e: JsonElement?,
        minutes: Int,
    ): UsualTime {
        val o = (e as? JsonObject) ?: return UsualTime(minutes, UsualSource.Typed, null)
        val source = UsualSource.entries.first { it.wire == o["source"].str }
        return UsualTime(minutes, source, TravelMode.of(o["mode"].str), o["pastDate"]!!.jsonPrimitive.boolean)
    }

    /** The plan as the app builds it near departure, from the hold and the same estimate now. */
    private fun PacedPlan.holding(
        held: PaceHeld,
        usualMinutes: Int,
    ): PacedPlan {
        val (basis, fromBand) = paceBasis(near = true, held, usualMinutes, held.band)
        val mode = held.key.mode!!
        return copy(
            basis = basis,
            fromBand = fromBand,
            travel = TravelBasis.Estimate(mode, held.band.estimate, held.key.pace),
            drive = mode == TravelMode.Drive,
        )
    }

    private fun heldEstimate(
        o: JsonObject,
        sc: JsonObject,
        plan: Plan,
    ): PaceHeld {
        val from = sc["board"]!!.jsonObject["from"]!!.jsonObject["id"].str!!
        val key = PaceHoldKey(from, TravelMode.of(o["mode"].str), plan.accessMinutes, o["pace"].str!!)
        return PaceHeld(key, o["minutes"]!!.jsonPrimitive.int, HoldSource.Band, CommuteFixtures.paceBand(o["band"])!!)
    }

    /** A fixture plan's `line`: `{ timeZone, windows: [{ minutes, days, from, to }] }`, or null (absent reads as null). */
    fun planLine(e: JsonElement?): PlanLine? {
        val o = (e as? JsonObject) ?: return null
        return PlanLine(
            timeZone = o["timeZone"].str!!,
            windows = o["windows"]!!.jsonArray.map { json.decodeFromJsonElement(LineWindow.serializer(), it) },
        )
    }

    fun band(e: JsonElement?): Band? {
        val o = (e as? JsonObject) ?: return null
        return Band(
            loMinutes = o["loMinutes"]!!.jsonPrimitive.int,
            hiMinutes = o["hiMinutes"]!!.jsonPrimitive.int,
            reachMinutes = o["reachMinutes"]!!.jsonPrimitive.int,
            observedAt = parseInstant(o["observedAt"].str!!),
            confident = o["confident"]!!.jsonPrimitive.boolean,
        )
    }

    fun holdKey(o: JsonObject) = HoldKey(o["terminal"].str!!, TravelMode.of(o["mode"].str)!!, o["T"]!!.jsonPrimitive.int)

    fun held(e: JsonElement?): Held? {
        val o = (e as? JsonObject) ?: return null
        return Held(holdKey(o["key"]!!.jsonObject), o["basisMinutes"]!!.jsonPrimitive.int, band(o["band"])!!)
    }

    /** A scenario's `here`, or null. */
    fun here(e: JsonElement?): Here? {
        val o = (e as? JsonObject) ?: return null
        val demo = o["demo"]?.jsonObject
        return Here(
            mode = TravelMode.of(o["mode"].str)!!,
            status = HereStatus.entries.first { it.name.lowercase() == o["status"].str },
            offReason = OffReason.of(o["offReason"].str),
            band = band(o["band"]),
            other = band(o["other"]),
            held = held(o["held"]),
            demo =
                TravelDemo(
                    table = demo?.get("table")?.jsonPrimitive?.boolean ?: false,
                    location = demo?.get("location")?.jsonPrimitive?.boolean ?: false,
                ),
            ways =
                (o["ways"] as? JsonArray).orEmpty().map {
                    val w = it.jsonObject
                    OtherWay(TravelMode.of(w["mode"].str)!!, w["minutes"]!!.jsonPrimitive.int, parseInstant(w["observedAt"].str!!))
                },
        )
    }

    fun clockKey(clock: ClockFormat) = if (clock == ClockFormat.H12) "h12" else "h24"

    /** A row's words as the fixtures list them: sailingId, status, spoken, arrival, arrivalSpoken. */
    fun rowWords(r: JsonObject): List<String?> =
        listOf(r["sailingId"].str, r["status"].str, r["spoken"].str, r["arrival"].str, r["arrivalSpoken"].str)

    fun rowWords(r: RowStatus): List<String?> = listOf(r.sailingId, r.text, r.spoken, r.arrival, r.arrivalSpoken)

    /** Footnote segments as the fixtures write them: `{ kind, text, url }`, and the spoken list beside them. */
    fun segments(e: JsonElement?): List<Triple<String, String?, String?>> = e!!.jsonArray.map(::segment)

    fun segment(e: JsonElement): Triple<String, String?, String?> =
        e.jsonObject.let { Triple(it["kind"].str!!, it["text"].str, it["url"].str) }

    fun wire(s: FootnoteSegment) = Triple(s.kind.wire, s.text, s.url)
}

val JsonElement?.str: String? get() = if (this == null || this is JsonNull) null else jsonPrimitive.contentOrNull
