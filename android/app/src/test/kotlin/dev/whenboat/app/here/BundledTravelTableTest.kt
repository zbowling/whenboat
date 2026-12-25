package dev.whenboat.app.here

import dev.whenboat.app.bundledRegion
import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.data.WireJson
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.TravelGrid
import dev.whenboat.core.engine.TravelLookup
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.travelBand
import dev.whenboat.core.model.TRAVEL_TABLE_API_VERSION
import dev.whenboat.core.model.TravelTable
import dev.whenboat.core.model.TravelTerminal
import kotlinx.coroutines.test.runTest
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The shipped travel table (assets/travel, written by the pipeline's ship
 * step; docs/domain/travel-time.md "Format"): it loads through the app's own
 * reader, and every layer decodes. What a pack takes or refuses is in
 * RegionStoreTest.
 */
class BundledTravelTableTest {
    @Test
    fun theShippedTableLoadsAndEveryLayerDecodes() =
        runTest {
            val table = assertNotNull(RegionTravelTable(::bundledRegion).table())
            assertEquals(TRAVEL_TABLE_API_VERSION, table.apiVersion)
            assertEquals(false, table.synthetic)
            assertEquals("https://www.openstreetmap.org/copyright", table.attributionUrl)
            // Both products' terminals: WhenBoat's and the shuttle's two docks.
            listOf("sf-ferry-building", "oakland", "alameda-bohol-circle", "jack-london-water-shuttle").forEach {
                assertTrue(it in table.terminals, it)
            }
            table.terminals.forEach { (slug, t) ->
                assertNotNull(TravelGrid.of(t.walk), "$slug walk")
                assertNotNull(TravelGrid.of(t.drive), "$slug drive")
            }
            // The acceptance spot (37.812345, -122.276543) has a walking band to Oakland.
            val now = parseInstant("2026-12-06T13:15:00-08:00")
            val fix = Fix(37_812_345, -122_276_543, 5.0, null, now)
            assertIs<TravelLookup.Found>(travelBand(table, "oakland", TravelMode.Walk, fix, now, null, null))
        }

    /** A half pair (a bike layer without its boarding minutes) or a bike layer not in minutes refuses the whole table. */
    @Test
    fun aMalformedBikeLayerIsNoTable() {
        fun json(table: TravelTable) = WireJson.encodeToString(TravelTable.serializer(), table)

        fun each(change: (TravelTerminal) -> TravelTerminal) =
            DemoTravel.table.copy(terminals = DemoTravel.table.terminals.mapValues { (_, t) -> change(t) })
        assertNotNull(parseTravelTable(json(DemoTravel.table)), "the well-formed table decodes")
        val noMinutes = each { it.copy(bikeBoardingMinutes = null) }
        assertNull(parseTravelTable(json(noMinutes)), "bike without bikeBoardingMinutes")
        val noLayer = each { it.copy(bike = null) }
        assertNull(parseTravelTable(json(noLayer)), "bikeBoardingMinutes without bike")
        val metres = each { t -> t.copy(bike = t.bike?.copy(unit = 50)) }
        assertNull(parseTravelTable(json(metres)), "a bike layer not in minutes")
        val beforeBike = each { it.copy(bike = null, bikeBoardingMinutes = null) }
        assertNotNull(parseTravelTable(json(beforeBike)), "a table built before bike still decodes")
    }

    @Test
    fun aMissingTableIsNoTable() = runTest { assertNull(RegionTravelTable { null }.table()) }
}
