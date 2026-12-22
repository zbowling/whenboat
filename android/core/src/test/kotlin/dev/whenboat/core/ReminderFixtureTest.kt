package dev.whenboat.core

import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.ReminderRequest
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.ReminderText
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.planReminder
import dev.whenboat.core.model.DepartureBoard
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import kotlin.test.assertEquals

@RunWith(Parameterized::class)
class ReminderFixtureTest(
    private val id: String,
    private val clock: ClockFormat,
) {
    companion object {
        private val doc by lazy { Fixtures.load("reminders/cases.json") }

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
        val board = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), c["board"]!!)
        val plan = c["plan"]!!.jsonObject
        val r =
            planReminder(
                board = board,
                request =
                    ReminderRequest(
                        sailingId = c["sailingId"].str!!,
                        plan = Plan(plan["accessMinutes"]!!.jsonPrimitive.int, plan["marginMinutes"]!!.jsonPrimitive.int),
                        sound = if (c["sound"].str == "horn") ReminderSound.Horn else ReminderSound.Quiet,
                    ),
                now = parseInstant(c["now"].str!!),
                clock = clock,
            )
        val e = c["expect"]!!.jsonObject
        assertEquals(e["result"].str, r.result.name.replaceFirstChar { it.lowercase() }, "result")
        assertEquals(e["key"].str, r.key, "key")
        assertEquals(e["fireAt"].str?.let(::parseInstant), r.fireAt, "fireAt")
        assertEquals(e["leadMinutes"]!!.jsonPrimitive.int, r.leadMinutes, "leadMinutes")
        assertEquals(e["alternatives"]!!.jsonArray.map { it.str!! }, r.alternatives, "alternatives")
        val t = e["text"]!!.jsonObject[if (clock == ClockFormat.H12) "h12" else "h24"]!!.jsonObject
        val expected = ReminderText(t["title"].str, t["body"].str, t["confirmation"].str, t["summary"].str, t["message"].str)
        assertEquals(expected, r.text, "text")
    }
}
