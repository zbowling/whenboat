package dev.whenboat.core

import dev.whenboat.core.CommuteFixtures.flag
import dev.whenboat.core.CommuteFixtures.number
import dev.whenboat.core.CommuteFixtures.obj
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.LegacyBrowse
import dev.whenboat.core.engine.LegacyCommute
import dev.whenboat.core.engine.LegacyCommuteSettings
import dev.whenboat.core.engine.LegacyLeg
import dev.whenboat.core.engine.MigratedEntry
import dev.whenboat.core.engine.MigratedTime
import dev.whenboat.core.engine.TripPair
import dev.whenboat.core.engine.tripFromCommutes
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import kotlin.test.assertEquals

/** migration/cases.json (fixture plan H): saved commutes to the commute model, one neutral shape in, the same settings out. */
@RunWith(Parameterized::class)
class MigrationFixtureTest(
    private val id: String,
) {
    companion object {
        private val doc by lazy { Fixtures.load("migration/cases.json") }

        @JvmStatic
        @Parameterized.Parameters(name = "{0}")
        fun cases(): List<Array<Any>> = doc["cases"]!!.jsonArray.map { arrayOf<Any>(it.jsonObject["id"]!!.jsonPrimitive.content) }
    }

    private val c by lazy { doc["cases"]!!.jsonArray.map { it.jsonObject }.first { it["id"]!!.jsonPrimitive.content == id } }

    private fun JsonElement?.text(): String = this!!.jsonPrimitive.content

    private fun pair(e: JsonElement?): TripPair? = e.obj?.let { TripPair(it["from"].text(), it["to"].text()) }

    private fun leg(o: JsonObject) =
        LegacyLeg(o["accessMinutes"].number, o["marginMinutes"].number, o["mode"].text(), o["start"].text(), o["end"].text())

    private fun legacy(i: JsonObject) =
        LegacyCommuteSettings(
            commutes =
                i["commutes"]!!.jsonArray.map {
                    val o = it.jsonObject
                    LegacyCommute(
                        o["id"].text(),
                        o["home"].text(),
                        o["work"].text(),
                        leg(o["morning"]!!.jsonObject),
                        leg(o["evening"]!!.jsonObject),
                    )
                },
            defaultCommuteId = i["defaultCommuteId"]?.jsonPrimitive?.takeIf { it.isString }?.content,
            firstIsDefault = i["firstIsDefault"].flag,
            browse =
                i["browse"].obj?.let {
                    LegacyBrowse(pair(it["pair"]), it["accessMinutes"].number, it["marginMinutes"].number, it["mode"].text())
                },
            dockMinutes = i["dockMinutes"].obj?.mapValues { it.value.number },
            headsUp = i["headsUp"].flag,
            useLocation = i["useLocation"].flag,
        )

    @Test
    fun matchesGolden() {
        val got = tripFromCommutes(legacy(c["input"]!!.jsonObject))
        val e = c["expect"]!!.jsonObject
        val s = e["settings"]!!.jsonObject
        assertEquals(s["useLocation"].flag, got.useLocation, "useLocation")
        assertEquals(s["bufferMinutes"].number, got.bufferMinutes, "bufferMinutes")
        assertEquals(s["gettingThere"].text(), got.gettingThere.wire, "gettingThere")
        assertEquals(s["gettingThereAsked"].flag, got.gettingThereAsked, "gettingThereAsked")
        val terminals =
            s["terminals"]!!.jsonObject.mapValues { (_, t) ->
                val o = t.jsonObject
                MigratedTime(o["typedMinutes"].number, o["ownTime"].flag, o["drove"].flag, o["gettingThere"]?.text()?.let(GettingThere::of))
            }
        assertEquals(terminals, got.terminals, "terminals")
        assertEquals(s["carriedMinutes"]?.jsonPrimitive?.content?.toIntOrNull(), got.carriedMinutes, "carriedMinutes")
        assertEquals(pair(e["seed"]), got.seed, "seed")
        val entries =
            e["seedEntries"]!!.jsonArray.map {
                val o = it.jsonObject
                MigratedEntry(o["from"].text(), o["to"].text(), o["at"].number, o["picked"].flag)
            }
        assertEquals(entries, got.seedEntries, "seedEntries")
        assertEquals(e["setupShown"].flag, got.setupShown, "setupShown")
        assertEquals(e["headsUpNote"].flag, got.headsUpNote, "headsUpNote")
    }
}
