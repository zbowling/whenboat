package dev.whenboat.core

import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ReconcileText
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.SavedReminder
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.reconcile
import dev.whenboat.core.model.DepartureBoard
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import kotlin.test.assertEquals

/** Reconciling an armed reminder with new data: reminders/cases.json `reconcile`. */
@RunWith(Parameterized::class)
class ReconcileFixtureTest(
    private val id: String,
    private val clock: ClockFormat,
) {
    companion object {
        private val doc by lazy { Fixtures.load("reminders/cases.json")["reconcile"]!!.jsonObject }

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
        val board =
            c["board"]?.takeUnless { it is JsonNull }?.let { Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), it) }
        val r = c["reminder"]!!.jsonObject
        val saved =
            SavedReminder(
                key = r["key"].str!!,
                sailingId = r["sailingId"].str!!,
                serviceDate = r["serviceDate"].str!!,
                tripId = r["tripId"].str!!,
                fromId = r["from"].str!!,
                toId = r["to"].str!!,
                scheduledDeparture = parseInstant(r["scheduledDeparture"].str!!),
                fireAt = parseInstant(r["fireAt"].str!!),
                accessMinutes = r["accessMinutes"]!!.jsonPrimitive.int,
                marginMinutes = r["marginMinutes"]!!.jsonPrimitive.int,
                sound = if (r["sound"].str == "horn") ReminderSound.Horn else ReminderSound.Quiet,
            )
        val out = reconcile(saved, board, parseInstant(c["now"].str!!), clock)
        val e = c["expect"]!!.jsonObject
        assertEquals(e["action"].str, out.action.name.replaceFirstChar { it.lowercase() }, "action")
        assertEquals(e["fireAt"].str?.let(::parseInstant), out.fireAt, "fireAt")
        assertEquals(e["alternatives"]!!.jsonArray.map { it.str!! }, out.alternatives, "alternatives")
        val t = e["text"]!!.jsonObject[if (clock == ClockFormat.H12) "h12" else "h24"]!!.jsonObject
        val expected =
            ReconcileText(
                t["title"].str,
                t["body"].str,
                t["confirmation"].str,
                t["summary"].str,
                t["message"].str,
                t["alternatives"]!!.jsonArray.map { it.str!! },
            )
        assertEquals(expected, out.text, "text")
    }
}
