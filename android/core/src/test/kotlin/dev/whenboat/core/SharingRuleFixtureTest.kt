package dev.whenboat.core

import dev.whenboat.core.engine.AgeGroup
import dev.whenboat.core.engine.SHARING_SCREEN_SHOWS_AT_MOST
import dev.whenboat.core.engine.SHARING_SETS
import dev.whenboat.core.engine.SharedFeature
import dev.whenboat.core.engine.SharedKind
import dev.whenboat.core.engine.SharingAction
import dev.whenboat.core.engine.SharingChoice
import dev.whenboat.core.engine.sharedMiles
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Test
import kotlin.test.assertEquals

/** sharing/cases.json: the rider's choice to help improve WhenBoat (docs/flows/sharing.md). */
class SharingRuleFixtureTest {
    private val doc by lazy { Fixtures.load("sharing/cases.json") }

    private fun cases(name: String) = doc[name]!!.jsonArray.map { it.jsonObject }

    private fun state(e: JsonElement?) = Json.decodeFromJsonElement<SharingChoice>(e!!)

    private fun strings(e: JsonElement?) = e!!.jsonArray.map { it.jsonPrimitive.content }

    private fun sets(c: JsonObject) = c["sets"]!!.jsonArray.map { strings(it) }

    private fun group(c: JsonObject) = AgeGroup.entries.first { it.wire == c["group"].str }

    private fun JsonObject.flag(name: String) = this[name]!!.jsonPrimitive.boolean

    private fun action(e: JsonElement?): SharingAction {
        val o = e!!.jsonObject
        return when (val kind = o["kind"].str) {
            "recommended" -> SharingAction.Recommended
            "nothing" -> SharingAction.Nothing
            "custom" -> SharingAction.Custom(strings(o["kinds"]))
            "close" -> SharingAction.Close
            "add" -> SharingAction.Add
            "decline" -> SharingAction.Decline
            "minor" -> SharingAction.Minor
            else -> error("unknown action $kind")
        }
    }

    @Test
    fun theSetsAreTheFixtures() {
        val config = doc["config"]!!.jsonObject
        assertEquals(sets(config), SHARING_SETS)
        assertEquals(config["screenShowsAtMost"]!!.jsonPrimitive.int, SHARING_SCREEN_SHOWS_AT_MOST)
        assertEquals(SharedKind.entries.map { it.wire }.toSet(), SHARING_SETS.flatten().toSet())
    }

    @Test
    fun whatACountCanSay() {
        assertEquals(strings(doc["config"]!!.jsonObject["features"]), SharedFeature.entries.map { it.wire })
        for (c in doc["miles"]!!.jsonArray.map { it.jsonObject }) {
            assertEquals(c["range"].str, sharedMiles(c["meters"]!!.jsonPrimitive.long), "${c["meters"]} m")
        }
    }

    @Test
    fun send() {
        for (c in cases("send")) {
            assertEquals(strings(c["kinds"]), state(c["state"]).sends(group(c), sets(c)), c["id"].str)
        }
    }

    @Test
    fun ask() {
        for (c in cases("ask")) {
            val ask =
                state(c["state"]).ask(group(c), c.flag("setUp"), c.flag("ordinary"), c.flag("onTrip"), sets(c))
            assertEquals(c["ask"].str, ask.wire, c["id"].str)
        }
    }

    @Test
    fun apply() {
        for (c in cases("apply")) {
            assertEquals(state(c["after"]), state(c["state"]).after(action(c["action"]), sets(c)), c["id"].str)
        }
    }
}
