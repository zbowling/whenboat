package dev.whenboat.app

import dev.whenboat.app.data.NextSailing
import dev.whenboat.app.data.Vessel
import dev.whenboat.app.data.VesselTrip
import dev.whenboat.app.data.WireJson
import dev.whenboat.app.ui.LiveWords
import dev.whenboat.app.ui.byRoute
import dev.whenboat.app.ui.hull
import dev.whenboat.app.ui.tilt
import dev.whenboat.app.ui.vesselLine
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Test

internal fun fleetHulls(): Map<String, List<String>> {
    val fixture = WireJson.parseToJsonElement(TestFixtures.text("fleet/cases.json")).jsonObject
    return WireJson.decodeFromJsonElement(fixture.getValue("hulls"))
}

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
        next: NextSailing? = null,
        at: String? = null,
    ) = Vessel(
        id = name,
        name = name,
        lat = 37.8,
        lon = -122.4,
        state = if (trip != null) "underway" else "docked",
        at = at,
        trip = trip,
        nextSailing = next,
        observedAt = "2026-12-19T21:50:00-08:00",
    )

    private val words =
        LiveWords(
            dockedLeaves = "At %1\$s · leaves %2\$s for %3\$s",
            dockedTo = "At %1\$s · going to %2\$s",
            arrived = "Arrived at %1\$s",
            toVia = "To %1\$s · next %2\$s, due %3\$s",
            toDue = "To %1\$s · due %2\$s",
            to = "To %1\$s",
            idleAt = "Docked at %1\$s",
            idle = "Not on a sailing",
            waiting = "At %1\$s · next sailing from here %2\$s to %3\$s",
        )

    @Test
    fun listsBoatsByRouteThenTheBoatsOnNoRoute() {
        val waiting = NextSailing("r2", "Alameda – San Francisco", to = "sf", scheduledDeparture = "2026-12-19T22:10:00-08:00")
        val (routes, idle) =
            byRoute(
                listOf(
                    boat("Zalophus", trip = VesselTrip(routeId = "r1", routeName = "Richmond – San Francisco", to = "sf")),
                    boat("Pisces", next = waiting, at = "alameda"),
                    boat("Argo"),
                ),
            )
        assertEquals(
            listOf("Alameda – San Francisco" to listOf("Pisces"), "Richmond – San Francisco" to listOf("Zalophus")),
            routes.map { r -> r.name to r.boats.map { it.name } },
        )
        assertEquals(listOf("Argo"), idle.map { it.name })
    }

    @Test
    fun aWaitingBoatNamesItsTerminalsNextSailing() {
        val names = mapOf("alameda" to "Alameda", "sf" to "San Francisco")
        val v = boat("Pisces", next = NextSailing("r2", "x", to = "sf", scheduledDeparture = "2026-12-19T22:10:00-08:00"), at = "alameda")
        assertEquals(
            "At Alameda · next sailing from here 10:10 to San Francisco",
            vesselLine(v, { names[it] }, { "10:10" }, words),
        )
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
