package dev.whenboat.core

import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.OffReason
import dev.whenboat.core.engine.TravelLookup
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.travelBand
import dev.whenboat.core.model.TravelTable
import kotlinx.serialization.json.jsonObject
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs

/** What the fixtures leave to each platform: a malformed table or a fix with no accuracy never crashes and never estimates. */
class TravelEdgesTest {
    private val table =
        Fixtures.json.decodeFromJsonElement(
            TravelTable.serializer(),
            Fixtures.load("travel/cases.json")["tables"]!!.jsonObject["synthetic"]!!,
        )
    private val now = parseInstant("2026-12-07T16:40:00-08:00")
    private val gate = Fix(37797500, -122395700, 20.0, null, now)

    private fun look(
        t: TravelTable = table,
        fix: Fix = gate,
        mode: TravelMode = TravelMode.Walk,
    ) = travelBand(t, "t-dock", mode, fix, now, parking = null, previous = null)

    @Test
    fun theSyntheticTableEstimatesAtTheGate() {
        assertIs<TravelLookup.Found>(look())
    }

    @Test
    fun aMalformedLayerIsNoTableNeverACrash() {
        val dock = table.terminals.getValue("t-dock")
        val zeroStep = dock.copy(walk = dock.walk.copy(stepE6 = listOf(0, 2850)))
        assertEquals(TravelLookup.Off(OffReason.NoTable), look(table.copy(terminals = mapOf("t-dock" to zeroStep))))
        val short = dock.copy(walk = dock.walk.copy(lo = "AAAA"))
        assertEquals(TravelLookup.Off(OffReason.NoTable), look(table.copy(terminals = mapOf("t-dock" to short))))
        val noScale = dock.copy(e6PerKm = listOf(8994))
        assertEquals(TravelLookup.Off(OffReason.NoTable), look(table.copy(terminals = mapOf("t-dock" to noScale))))
    }

    /** A bike layer comes with its boarding minutes, in minutes (travel-time.md "Format (bike)"); else bike has no table. */
    @Test
    fun aHalfBikePairOrABikeLayerNotInMinutesIsNoTableForBike() {
        assertIs<TravelLookup.Found>(look(mode = TravelMode.Bike))
        val dock = table.terminals.getValue("t-dock")
        val noBoarding = dock.copy(bikeBoardingMinutes = null)
        val noTable = TravelLookup.Off(OffReason.NoTable)
        assertEquals(noTable, look(table.copy(terminals = mapOf("t-dock" to noBoarding)), mode = TravelMode.Bike))
        val inMetres = dock.copy(bike = dock.bike!!.copy(unit = 50))
        assertEquals(noTable, look(table.copy(terminals = mapOf("t-dock" to inMetres)), mode = TravelMode.Bike))
        // The walk is untouched by a bad bike layer.
        assertIs<TravelLookup.Found>(look(table.copy(terminals = mapOf("t-dock" to inMetres))))
    }

    @Test
    fun aFixWithNoAccuracyIsNoFix() {
        assertEquals(TravelLookup.Off(OffReason.NoFix), look(fix = gate.copy(accuracyMeters = 0.0)))
        assertEquals(TravelLookup.Off(OffReason.NoFix), look(fix = gate.copy(accuracyMeters = Double.NaN)))
    }
}
