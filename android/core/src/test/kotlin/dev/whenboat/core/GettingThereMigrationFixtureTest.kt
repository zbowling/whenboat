package dev.whenboat.core

import dev.whenboat.core.CommuteFixtures.flag
import dev.whenboat.core.CommuteFixtures.number
import dev.whenboat.core.CommuteFixtures.numberOrNull
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.TerminalTiming
import dev.whenboat.core.engine.TerminalWay
import dev.whenboat.core.engine.TimingSettings
import dev.whenboat.core.engine.gettingThereMigration
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.usualMinutes
import dev.whenboat.core.engine.usualTakesLine
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * migration/cases.json `gettingThere` and `notLater`: what a stored `Walk or
 * drive` becomes now that the way of getting there is remembered per terminal
 * (owner decision 2026-12-08), and that no leave-by at a driven terminal moves later.
 */
@RunWith(Parameterized::class)
class GettingThereMigrationFixtureTest(
    private val group: String,
    private val id: String,
) {
    companion object {
        private val doc by lazy { Fixtures.load("migration/cases.json") }

        private fun cases(group: String) = doc[group]!!.jsonObject["cases"]!!.jsonArray.map { it.jsonObject }

        @JvmStatic
        @Parameterized.Parameters(name = "{0}/{1}")
        fun cases(): List<Array<Any>> = listOf("gettingThere", "notLater").flatMap { g -> cases(g).map { arrayOf<Any>(g, it["id"].str!!) } }
    }

    private val c by lazy { cases(group).first { it["id"].str == id } }

    private fun ways(o: JsonObject) =
        o.mapValues { (_, t) -> TerminalWay(t.jsonObject["drove"]?.flag ?: false, t.jsonObject["gettingThere"].str) }

    @Test
    fun matchesGolden() {
        val terminals = c["terminals"]!!.jsonObject
        val memory = CommuteFixtures.memory(c["memory"])
        if (group == "gettingThere") {
            val got = gettingThereMigration(c["gettingThere"].str!!, ways(terminals), memory)
            val e = c["expect"]!!.jsonObject
            assertEquals(e["gettingThere"].str, got.gettingThere)
            assertEquals(e["choices"]!!.jsonObject.mapValues { it.value.str }, got.choices)
            return
        }
        val terminal = c["terminal"].str!!
        val got = gettingThereMigration("auto", ways(terminals), memory)
        val timings =
            (terminals.keys + got.choices.keys).associateWith { id ->
                val t = terminals[id]?.jsonObject
                TerminalTiming(t?.get("typedMinutes").numberOrNull, t?.get("ownTime")?.flag ?: false, got.choices[id])
            }
        val default = GettingThere.of(got.gettingThere)
        val usual =
            usualMinutes(
                terminal,
                TimingSettings(true, default, timings),
                memory,
                c["pace"].str,
                parseInstant(c["now"].str!!),
                c["timeZone"].str!!,
            )
        val own = timings[terminal]
        val line =
            usualTakesLine(
                usual.source,
                usual.mode,
                default,
                ownTime = own?.ownTime ?: false,
                drove = terminals[terminal]?.jsonObject?.get("drove")?.flag ?: false,
                terminalGettingThere = own?.gettingThere,
            )
        val e = c["expect"]!!.jsonObject
        val u = e["usual"]!!.jsonObject
        assertEquals(e["setting"].str, GettingThere.forTerminal(own?.gettingThere, default).wire)
        assertEquals(u["minutes"].number, usual.minutes)
        assertEquals(u["source"].str, usual.source.wire)
        assertEquals(u["mode"].str, usual.mode?.wire)
        assertEquals(u["pastDate"].flag, usual.pastDate)
        assertEquals(e["line"].flag, line)
        val before = c["before"]!!.jsonObject
        assertTrue(usual.minutes >= before["minutes"].number, "never later")
        if (before["line"].flag) assertTrue(line, "the line stays")
    }
}
