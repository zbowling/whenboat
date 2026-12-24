package dev.whenboat.app

import dev.whenboat.app.ui.MapMoves
import dev.whenboat.core.engine.LiveOpening
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** When the 2D Live boats map opens on the rider and their dock, and when it stays the rider's. */
class MapMovesTest {
    private val oakland = LiveOpening(listOf("oakland"), 37.7949, -122.2797, 2.0)

    @Test
    fun itOpensOnceForEachOpening() {
        val m = MapMoves()
        m.open(null)
        assertEquals(0, m.opened)
        m.open(oakland)
        m.open(oakland.copy())
        assertEquals(1, m.opened)
        assertTrue(m.nearMe)
        m.open(oakland.copy(reachKm = 4.0))
        assertEquals(2, m.opened)
        m.open(null)
        assertEquals(3, m.opened)
        assertFalse(m.nearMe)
    }

    @Test
    fun aMoveOfTheRidersOwnStays() {
        for (own in listOf(MapMoves::moved, MapMoves::toBoat, MapMoves::toRider, MapMoves::wholeBay)) {
            val m = MapMoves()
            m.open(oakland)
            own(m)
            assertNull(m.opening)
            m.open(oakland.copy(reachKm = 4.0))
            assertNull(m.opening)
        }
    }

    @Test
    fun onlyAViewNearTheRiderIsKeptOutOfTheSavedOne() {
        val m = MapMoves()
        m.open(oakland)
        m.moved()
        // Moved by hand from there, it is still near them.
        assertTrue(m.nearMe)
        m.toBoat()
        assertFalse(m.nearMe)
    }

    @Test
    fun withLocationOffAViewNearTheRiderGoes() {
        val m = MapMoves()
        m.leave()
        assertEquals(0, m.home)
        m.open(oakland)
        m.leave()
        assertEquals(1, m.home)
        assertNull(m.opening)
        m.open(oakland)
        assertEquals(oakland, m.opening)
        // The whole bay they asked for stays.
        m.wholeBay()
        m.leave()
        m.open(oakland)
        assertNull(m.opening)
    }

    @Test
    fun aBoatPickedOnTheMapKeepsTheView() {
        val m = MapMoves()
        m.open(null)
        m.picked()
        m.open(oakland)
        assertNull(m.opening)
        assertEquals(0, m.opened)
    }
}
