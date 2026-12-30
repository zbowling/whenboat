package dev.whenboat.core

import dev.whenboat.core.CommuteFixtures.flag
import dev.whenboat.core.CommuteFixtures.number
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.PaceBand
import dev.whenboat.core.engine.PointE6
import dev.whenboat.core.engine.RoutedPaths
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.asksHere
import dev.whenboat.core.engine.exactBand
import dev.whenboat.core.model.TravelTable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.double
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Test
import java.time.Instant
import kotlin.test.assertEquals

/** arrive/cases.json `exact` and `asks`: the router's answer for where the rider is. */
class ExactFixtureTest {
    private val doc = Fixtures.load("arrive/cases.json")
    private val tables = Fixtures.load("travel/cases.json")["tables"]!!.jsonObject

    private fun table(c: JsonObject) = c["table"].str?.let { Fixtures.json.decodeFromJsonElement(TravelTable.serializer(), tables[it]!!) }

    private fun point(e: JsonElement) = e.jsonArray.map { it.jsonPrimitive.long }.let { (lat, lon) -> PointE6(lat, lon) }

    private fun fix(c: JsonObject): Fix {
        val f = c["fix"]!!.jsonObject
        return Fix(
            f["latE6"]!!.jsonPrimitive.long,
            f["lonE6"]!!.jsonPrimitive.long,
            f["accuracyMeters"]!!.jsonPrimitive.double,
            f["speedMps"]?.takeIf { it !is JsonNull }?.jsonPrimitive?.double,
            Instant.EPOCH,
        )
    }

    private fun band(e: JsonElement?): PaceBand? =
        e?.takeIf { it !is JsonNull }?.jsonObject?.let {
            PaceBand(
                loMinutes = it["loMinutes"].number,
                hiMinutes = it["hiMinutes"].number,
                reachMinutes = it["reachMinutes"].number,
                floorMinutes = it["floorMinutes"].number,
                precise = true,
                agrees = false,
                observedAt = Instant.EPOCH,
            )
        }

    @Test
    fun anAnswerNarrowsTheTablesBand() {
        for (c in CommuteFixtures.cases(doc, "exact")) {
            val routed = c["routed"]!!.takeIf { it !is JsonNull }?.let { Fixtures.json.decodeFromJsonElement(RoutedPaths.serializer(), it) }
            val got =
                exactBand(
                    table(c),
                    c["terminal"].str!!,
                    TravelMode.of(c["mode"].str)!!,
                    fix(c),
                    point(c["point"]!!),
                    routed,
                    band(c["band"])!!,
                )
            assertEquals(band(c["expect"])?.copy(exact = true), got, c["id"].str)
        }
    }

    @Test
    fun whenTheRouterIsAsked() {
        for (c in CommuteFixtures.cases(doc, "asks")) {
            val answered = c["answered"]!!.jsonArray.map(::point)
            val got = asksHere(table(c), c["terminal"].str!!, fix(c), c["near"].flag, c["banded"].flag, answered)
            assertEquals(c["expect"].flag, got, c["id"].str)
        }
    }
}
