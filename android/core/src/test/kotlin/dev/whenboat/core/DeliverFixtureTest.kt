package dev.whenboat.core

import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.deliver
import dev.whenboat.core.engine.parseInstant
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import kotlin.test.assertEquals

/** The OS delivering an armed alert, possibly late: reminders/cases.json `deliver`. */
@RunWith(Parameterized::class)
class DeliverFixtureTest(
    private val id: String,
    private val clock: ClockFormat,
) {
    companion object {
        private val doc by lazy { Fixtures.load("reminders/cases.json")["deliver"]!!.jsonObject }

        @JvmStatic
        @Parameterized.Parameters(name = "{0} [{1}]")
        fun cases(): List<Array<Any>> =
            doc["cases"]!!.jsonArray.flatMap { c ->
                ClockFormat.entries.map { arrayOf<Any>(c.jsonObject["id"].str!!, it) }
            }
    }

    @Test
    fun matchesGolden() {
        val c = doc["cases"]!!.jsonArray.map { it.jsonObject }.first { it["id"].str == id }
        val out = deliver(c.savedReminder(), c.board(), parseInstant(c["now"].str!!), clock)
        val e = c["expect"]!!.jsonObject
        assertEquals(e["action"].str, out.action.name.lowercase(), "action")
        assertEquals(e["alternatives"]!!.jsonArray.map { it.str!! }, out.alternatives, "alternatives")
        assertEquals(e.rekey(), out.rekey, "rekey")
        assertEquals(e.text(clock), out.text, "text")
    }
}
