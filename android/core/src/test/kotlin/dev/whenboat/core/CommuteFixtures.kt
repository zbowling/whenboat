package dev.whenboat.core

import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.Located
import dev.whenboat.core.engine.NearChallenger
import dev.whenboat.core.engine.NearHold
import dev.whenboat.core.engine.NearOff
import dev.whenboat.core.engine.NearVia
import dev.whenboat.core.engine.Nearest
import dev.whenboat.core.engine.PaceBand
import dev.whenboat.core.engine.PaceEstimate
import dev.whenboat.core.engine.TerminalTiming
import dev.whenboat.core.engine.TimingSettings
import dev.whenboat.core.engine.TravelDemo
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.engine.TripEstimate
import dev.whenboat.core.engine.parseInstant
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.double
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import java.time.Instant

/**
 * Readers for the commute model's fixtures (near, pace and trip): the shapes
 * the three families share. Instants are parsed, so they compare as instants.
 */
object CommuteFixtures {
    val JsonElement?.obj: JsonObject? get() = this as? JsonObject

    val JsonElement?.instant: Instant? get() = str?.let(::parseInstant)

    val JsonElement?.flag: Boolean get() = this!!.jsonPrimitive.boolean

    val JsonElement?.number: Int get() = this!!.jsonPrimitive.int

    val JsonElement?.numberOrNull: Int? get() = this?.takeIf { it !is JsonNull }?.jsonPrimitive?.intOrNull

    val JsonElement?.strings: List<String> get() = this!!.jsonArray.map { it.str!! }

    /** A group's cases: `{ description, cases }`. */
    fun cases(
        doc: JsonObject,
        family: String,
    ): List<JsonObject> = doc[family]!!.jsonObject["cases"]!!.jsonArray.map { it.jsonObject }

    fun fix(o: JsonObject) =
        Fix(
            latE6 = o["latE6"]!!.jsonPrimitive.long,
            lonE6 = o["lonE6"]!!.jsonPrimitive.long,
            accuracyMeters = o["accuracyMeters"]!!.jsonPrimitive.double,
            speedMps = o["speedMps"]?.takeIf { it !is JsonNull }?.jsonPrimitive?.doubleOrNull,
            observedAt = o["observedAt"].instant!!,
            injected = o["injected"].flag,
        )

    fun demo(e: JsonElement?): TravelDemo = e!!.jsonObject.let { TravelDemo(table = it["table"].flag, location = it["location"].flag) }

    fun nearest(o: JsonObject) =
        Nearest(
            terminal = o["terminal"].str,
            candidates = o["candidates"].strings,
            via = NearVia.entries.firstOrNull { it.wire == o["via"].str },
            off = NearOff.of(o["off"].str),
            close = o["close"].flag,
            precise = o["precise"].flag,
            observedAt = o["observedAt"].instant,
            demo = demo(o["demo"]),
        )

    fun nearHold(e: JsonElement?): NearHold? {
        val o = e.obj ?: return null
        return NearHold(
            terminal = o["terminal"].str,
            candidates = o["candidates"].strings,
            lastAt = o["lastAt"].instant,
            confirmed = o["confirmed"].flag,
            challenger = o["challenger"].obj?.let { NearChallenger(it["terminal"].str!!, it["at"].instant!!) },
            demo = demo(o["demo"]),
        )
    }

    /** A located value; the captions' cases give only `confirmed` and `demo`. */
    fun located(e: JsonElement?): Located? {
        val o = e.obj ?: return null
        return Located(
            terminal = o["terminal"].str,
            candidates = o["candidates"]?.strings.orEmpty(),
            confirmed = o["confirmed"].flag,
            demo = demo(o["demo"]),
        )
    }

    fun estimate(e: JsonElement?): PaceEstimate? = e.obj?.let { PaceEstimate(it["hiMinutes"].number, it["floorMinutes"].number) }

    fun paceBand(e: JsonElement?): PaceBand? {
        val o = e.obj ?: return null
        return PaceBand(
            loMinutes = o["loMinutes"].number,
            hiMinutes = o["hiMinutes"].number,
            reachMinutes = o["reachMinutes"].number,
            floorMinutes = o["floorMinutes"].number,
            precise = o["precise"].flag,
            agrees = o["agrees"].flag,
            observedAt = o["observedAt"].instant!!,
            exact = o["exact"]?.flag == true,
        )
    }

    /** `walk`, `drive`, or null for `none` and null. */
    fun mode(e: JsonElement?): TravelMode? = TravelMode.of(e.str)

    fun tripEstimate(e: JsonElement?): TripEstimate? = e.obj?.let { TripEstimate(mode(it["mode"])!!, it["hi"].number, it["floor"].number) }

    /** What `usualMinutes` reads of the settings. */
    fun timing(e: JsonElement?): TimingSettings {
        val s = e!!.jsonObject
        val terminals =
            s["terminals"]!!.jsonObject.mapValues { (_, t) ->
                TerminalTiming(
                    t.jsonObject["typedMinutes"].numberOrNull,
                    t.jsonObject["ownTime"]?.flag ?: false,
                    t.jsonObject["gettingThere"].str,
                )
            }
        return TimingSettings(s["locationOn"].flag, GettingThere.of(s["gettingThere"].str), terminals)
    }

    fun entry(o: JsonObject) =
        TripEntry(
            date = o["date"].str!!,
            near = o["near"].str,
            from = o["from"].str!!,
            to = o["to"].str!!,
            firstAt = o["firstAt"].number,
            lastAt = o["lastAt"].number,
            boatAt = o["boatAt"].numberOrNull,
            picked = o["picked"].flag,
            guessed = o["guessed"].flag,
            est = tripEstimate(o["est"]),
            seeded = o["seeded"].flag,
        )

    fun memory(e: JsonElement?): List<TripEntry> = e!!.jsonArray.map { entry(it.jsonObject) }

    /** An entry's fields, printable (the type itself is redacted), for a readable failure. */
    fun fields(e: TripEntry): List<Any?> =
        listOf(
            e.date,
            e.near,
            e.from,
            e.to,
            e.firstAt,
            e.lastAt,
            e.boatAt,
            e.picked,
            e.guessed,
            e.est?.let {
                "${it.mode.wire} ${it.hi} ${it.floor}"
            },
            e.seeded,
        )
}
