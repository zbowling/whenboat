package dev.whenboat.core

import dev.whenboat.core.engine.FeatureSettings
import dev.whenboat.core.engine.ReviewLog
import dev.whenboat.core.engine.ReviewMoment
import dev.whenboat.core.engine.ReviewTuning
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.reviewDue
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Test
import kotlin.test.assertEquals

/** review/cases.json: how the days are counted, and when a good moment may ask for a store rating. */
class ReviewAskFixtureTest {
    private val doc by lazy { Fixtures.load("review/cases.json") }

    private fun instant(e: JsonElement?) = e.str?.let(::parseInstant)

    private fun log(e: JsonElement?): ReviewLog {
        val o = e!!.jsonObject
        return ReviewLog(
            since = instant(o["since"]),
            days = o["days"]!!.jsonPrimitive.int,
            lastDay = o["lastDay"].str,
            alerts = o["alerts"]!!.jsonPrimitive.int,
            askedAt = instant(o["askedAt"]),
            askedVersion = o["askedVersion"].str,
        )
    }

    private fun moment(e: JsonElement?): ReviewMoment {
        val o = e!!.jsonObject
        return when (val kind = o["kind"].str) {
            "alertSet" -> ReviewMoment.AlertSet(instant(o["leaveBy"])!!)
            "caughtBoat" -> ReviewMoment.CaughtBoat(instant(o["departure"])!!)
            else -> error("unknown moment $kind")
        }
    }

    @Test
    fun theTuningIsTheFixtures() {
        val c = doc["config"]!!.jsonObject.mapValues { it.value.jsonPrimitive.long }
        assertEquals(
            mapOf(
                "minAgeDays" to ReviewTuning.MIN_AGE.toDays(),
                "minDays" to FeatureSettings().ratingDays.toLong(),
                "minAlerts" to FeatureSettings().ratingAlerts.toLong(),
                "calmMinutes" to ReviewTuning.CALM.toMinutes(),
                "aboardMinutes" to ReviewTuning.ABOARD.toMinutes(),
                "gapDays" to ReviewTuning.GAP.toDays(),
                "settleSeconds" to ReviewTuning.SETTLE.seconds,
            ),
            c,
        )
    }

    @Test
    fun opened() {
        for (c in doc["opened"]!!.jsonArray.map { it.jsonObject }) {
            val got = log(c["log"]).opened(instant(c["now"])!!, c["day"].str!!, instant(c["setUpAt"]))
            assertEquals(log(c["expect"]), got, c["id"].str)
        }
    }

    @Test
    fun due() {
        for (c in doc["due"]!!.jsonArray.map { it.jsonObject }) {
            val got = reviewDue(log(c["log"]), moment(c["moment"]), instant(c["now"])!!, c["version"].str!!)
            assertEquals(c["expect"]!!.jsonPrimitive.boolean, got, c["id"].str)
        }
    }
}
