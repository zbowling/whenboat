package dev.whenboat.app

import dev.whenboat.app.ui.bay.BayLots
import dev.whenboat.app.ui.bay.BayMesh
import dev.whenboat.core.engine.places
import org.junit.Test
import java.io.File
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The cars parked at the ferry terminals on the 3D Bay (docs/flows/parked-cars.md), from the app's own copies of the lots. */
class BayLotsTest {
    private fun text(name: String) = File("src/phone/assets/bay/$name").readText()

    private val lots = BayLots.read(text("lots.json"), text("cars.json"))!!

    @Test
    fun `a lot fills but never quite`() {
        for (lot in lots.lots) {
            val most = places(lot.spaces, lot.most, 1.0)
            assertTrue(most < lot.spaces * 9 / 10, lot.at)
            val empty = lots.mesh(lot, 0, 20_000)
            val full = lots.mesh(lot, most, 20_000)
            assertTrue(full.indices.size > empty.indices.size + most * 300, lot.at)
            assertEquals(0, full.vertices.size % BayMesh.FLOATS_PER_VERTEX)
            assertTrue(full.indices.all { it < full.vertices.size / BayMesh.FLOATS_PER_VERTEX })
            // Everything stands on the lot, no higher than a van.
            val heights = (1 until full.vertices.size step BayMesh.FLOATS_PER_VERTEX).map { full.vertices[it] * 36_000.0 }
            assertTrue(heights.min() > lot.up - 0.5, lot.at)
            assertTrue(heights.max() < lot.up + 11, lot.at)
        }
    }

    @Test
    fun `the asphalt faces up`() {
        val mesh = lots.mesh(lots.lots.first { it.rise != null }, 0, 0)
        for (t in mesh.indices.indices step 3) {
            val (a, b, c) = List(3) { k -> List(3) { mesh.vertices[mesh.indices[t + k] * 9 + it] } }
            assertTrue((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) >= 0)
        }
    }

    @Test
    fun `cars change before dawn`() {
        val night = Instant.parse("2026-12-30T10:00:00Z")
        assertEquals(BayLots.day(night), BayLots.day(night.minusSeconds(12 * 3600)))
        assertEquals(BayLots.day(night) + 1, BayLots.day(night.plusSeconds(12 * 3600)))
    }

    @Test
    fun `a damaged file is no lots`() {
        assertNull(BayLots.read("{}", text("cars.json")))
        assertNull(BayLots.read(text("lots.json"), "{}"))
    }
}
