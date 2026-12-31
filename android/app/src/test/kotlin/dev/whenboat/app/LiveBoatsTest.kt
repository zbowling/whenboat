package dev.whenboat.app

import androidx.compose.ui.geometry.Offset
import dev.whenboat.app.data.LiveBoatsScope
import dev.whenboat.app.data.LiveTerminal
import dev.whenboat.app.data.Vessel
import dev.whenboat.app.data.VesselTrip
import dev.whenboat.app.data.VesselsDoc
import dev.whenboat.app.data.WireJson
import dev.whenboat.app.ui.hull
import dev.whenboat.app.ui.nearestBoat
import dev.whenboat.app.ui.onItsWay
import dev.whenboat.app.ui.tilt
import dev.whenboat.app.ui.untilNextPoll
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

internal fun fleetHulls(): Map<String, List<String>> {
    val fixture = WireJson.parseToJsonElement(TestFixtures.text("fleet/cases.json")).jsonObject
    return WireJson.decodeFromJsonElement(fixture.getValue("hulls"))
}

/** Live boats on the map and in the list; the rows' words and groups: [LiveRowsTest]. */
class LiveBoatsTest {
    @Test
    fun fleetPortraits() {
        for ((model, names) in fleetHulls()) {
            for (name in names) assertEquals(name, model, hull(name))
        }
    }

    private fun boat(
        name: String,
        trip: VesselTrip? = null,
    ) = Vessel(
        id = name,
        name = name,
        lat = 37.8,
        lon = -122.4,
        state = if (trip != null) "underway" else "docked",
        trip = trip,
        observedAt = "2026-12-19T21:50:00-08:00",
    )

    @Test
    fun aScopeKeepsItsDocksItsBoatAndBoatsOnItsRoute() {
        fun boat(
            name: String,
            at: String? = null,
            trip: VesselTrip? = null,
        ) = Vessel(name, name, 0.0, 0.0, state = if (at != null) "docked" else "underway", at = at, trip = trip, observedAt = "")
        val doc =
            VesselsDoc(
                status = "live",
                terminals = listOf(LiveTerminal("a", "A", 0.0, 0.0), LiveTerminal("sf", "SF", 0.0, 0.0), LiveTerminal("b", "B", 0.0, 0.0)),
                vessels =
                    listOf(
                        boat("MV Woodstock"),
                        boat("Stand-in", trip = VesselTrip(from = "a", to = "b")),
                        boat("At the dock", at = "b"),
                        boat("Zalophus", trip = VesselTrip(from = "a", to = "sf")),
                        boat("Pisces", at = "sf"),
                    ),
            )
        val got = LiveBoatsScope(mapOf("a" to "Landing", "b" to "Square"), boatName = "Woodstock").of(doc)
        assertEquals(listOf("Landing", "Square"), got.terminals.map { it.shortName })
        assertEquals(listOf("MV Woodstock", "Stand-in", "At the dock"), got.vessels.map { it.name })
    }

    @Test
    fun theStatusCountsDownToTheNextPoll() {
        assertEquals(15, untilNextPoll(16_000, 1_000))
        assertEquals(1, untilNextPoll(16_000, 15_200))
        assertEquals(null, untilNextPoll(16_000, 16_000))
        assertEquals(null, untilNextPoll(null, 1_000))
    }

    /** As on iPhone and the web: 26 points around the boat, and the nearest of two. */
    @Test
    fun aTapBesideABoatPicksTheNearest() {
        val boats = listOf("Argo" to Offset(100f, 100f), "Vela" to Offset(130f, 100f))

        fun tap(
            x: Float,
            y: Float,
        ) = nearestBoat(Offset(x, y), boats, reach = 26f)
        assertEquals("Argo", tap(100f, 126f))
        assertEquals(null, tap(100f, 126.5f))
        assertEquals("Argo", tap(114f, 100f))
        assertEquals("Vela", tap(116f, 100f))
        // The corner of a square that wide is out of reach.
        assertEquals(null, tap(80f, 80f))
        assertEquals(null, nearestBoat(Offset.Zero, emptyList(), reach = 26f))
    }

    @Test
    fun theMapNamesOnlyBoatsUnderWayOnASailing() {
        val argo = boat("Argo", trip = VesselTrip(routeId = "r", routeName = "x"))
        assertTrue(onItsWay(argo))
        for (state in listOf("docked", "stopped")) assertFalse(onItsWay(argo.copy(state = state)))
        assertFalse(onItsWay(argo.copy(trip = null)))
    }

    @Test
    fun aMovingBoatIsTurnedToItsHeadingUprightEitherWay() {
        fun moving(b: Double?) = boat("A", trip = VesselTrip(routeId = "r", routeName = "x")).copy(bearing = b)
        assertEquals(0.0, tilt(moving(90.0)), 0.0)
        assertEquals(-45.0, tilt(moving(45.0)), 0.0)
        assertEquals(45.0, tilt(moving(315.0)), 0.0)
        assertEquals(0.0, tilt(moving(null)), 0.0)
        assertEquals(0.0, tilt(boat("B").copy(bearing = 45.0)), 0.0)
    }
}
