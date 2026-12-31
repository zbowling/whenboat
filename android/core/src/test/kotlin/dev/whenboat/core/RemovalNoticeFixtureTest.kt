package dev.whenboat.core

import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.removalHolds
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import kotlin.test.assertEquals

/** How long a removal message waits on the main screen: reminders/cases.json `removalNotice`. */
@RunWith(Parameterized::class)
class RemovalNoticeFixtureTest(
    private val id: String,
) {
    companion object {
        private val cases by lazy {
            Fixtures
                .load("reminders/cases.json")["removalNotice"]!!
                .jsonObject["cases"]!!
                .jsonArray
                .map { it.jsonObject }
        }

        @JvmStatic
        @Parameterized.Parameters(name = "{0}")
        fun ids(): List<Array<Any>> = cases.map { arrayOf(it["id"].str!!) }
    }

    @Test
    fun matchesGolden() {
        val c = cases.first { it["id"].str == id }
        val holds =
            removalHolds(
                parseInstant(c["departure"].str!!),
                c["offers"]!!.jsonPrimitive.int,
                parseInstant(c["now"].str!!),
                c["timeZone"].str!!,
            )
        assertEquals(c["expect"]!!.jsonPrimitive.boolean, holds, c["note"].str)
    }
}
