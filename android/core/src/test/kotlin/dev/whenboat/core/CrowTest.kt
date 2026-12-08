package dev.whenboat.core

import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.crowMm
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.TravelTable
import kotlinx.serialization.json.jsonObject
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The journey line's `crowMm` (commute-model.md "The journey line"): the
 * nearest-terminal tests' straight line to the nearest walk point, in whole
 * millimetres. What the fixtures leave to each platform: the edges.
 */
class CrowTest {
    private val table =
        Fixtures.json.decodeFromJsonElement(
            TravelTable.serializer(),
            Fixtures.load("travel/cases.json")["tables"]!!.jsonObject["synthetic"]!!,
        )
    private val now = parseInstant("2026-12-07T16:40:00-08:00")

    private fun fixAt(
        latE6: Long,
        lonE6: Long,
    ) = Fix(latE6, lonE6, 10.0, null, now)

    @Test
    fun onAWalkPointItIsZero() {
        val (lat, lon) =
            table.terminals
                .getValue("t-dock")
                .walk.pointsE6
                .first()
        assertEquals(0L, crowMm(table, "t-dock", fixAt(lat, lon)))
    }

    @Test
    fun itGrowsWithTheStraightLineAndUsesTheTablesScale() {
        val dock = table.terminals.getValue("t-dock")
        val (lat, lon) = dock.walk.pointsE6.first()
        // One kilometre north on the table's own scale is at most a kilometre from the nearest point.
        val km = crowMm(table, "t-dock", fixAt(lat + dock.e6PerKm[0], lon))!!
        assertTrue(km in 1L..1_000_000L, "$km mm")
    }

    @Test
    fun noTableNoTerminalOrTooFarIsNone() {
        val fix = fixAt(37_797_500, -122_395_700)
        assertNull(crowMm(null, "t-dock", fix))
        assertNull(crowMm(table, "nowhere", fix))
        assertNull(crowMm(table.copy(apiVersion = table.apiVersion + 1), "t-dock", fix))
        val dock = table.terminals.getValue("t-dock")
        assertNull(crowMm(table.copy(terminals = mapOf("t-dock" to dock.copy(e6PerKm = listOf(8994)))), "t-dock", fix))
        assertNull(crowMm(table, "t-dock", fixAt(-37_797_500, 57_604_300)))
    }
}
