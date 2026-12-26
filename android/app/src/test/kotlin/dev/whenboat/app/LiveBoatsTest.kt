package dev.whenboat.app

import dev.whenboat.app.data.EventService
import dev.whenboat.app.data.LiveBoatsScope
import dev.whenboat.app.data.LiveOperator
import dev.whenboat.app.data.LiveTerminal
import dev.whenboat.app.data.NextSailing
import dev.whenboat.app.data.Vessel
import dev.whenboat.app.data.VesselTrip
import dev.whenboat.app.data.VesselsDoc
import dev.whenboat.app.data.WireJson
import dev.whenboat.app.ui.LiveWords
import dev.whenboat.app.ui.byRoute
import dev.whenboat.app.ui.hull
import dev.whenboat.app.ui.reportAge
import dev.whenboat.app.ui.tilt
import dev.whenboat.app.ui.untilNextPoll
import dev.whenboat.app.ui.vesselLine
import dev.whenboat.app.ui.withAge
import dev.whenboat.core.engine.parseInstant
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
            eventAt = "At %1\$s · special event service",
            eventFrom = "From %1\$s · special event service",
            idle = "Not on a timetable sailing",
            waiting = "At %1\$s · next sailing from here %2\$s to %3\$s",
            seen = "seen %1\$d min ago",
        )

    @Test
    fun anOldReportSaysItsAge() {
        val seen = parseInstant("2026-12-19T21:50:00-08:00").toEpochMilli()

        fun after(seconds: Int) = withAge("To SF", "2026-12-19T21:50:00-08:00", seen + seconds * 1000L, words)
        assertEquals("To SF", after(119))
        assertEquals("To SF · seen 2 min ago", after(120))
        assertEquals("To SF · seen 4 min ago", after(299))
        assertEquals("To SF", after(-5))
    }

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
    fun specialEventServiceSaysSoUnderItsOwnHeading() {
        val pier = EventService("pier-48", "Pier 48", docked = true)
        val carina = boat("Carina").copy(state = "stopped", event = pier)
        val home = carina.copy(state = "underway", event = pier.copy(docked = false))

        fun line(v: Vessel) = vesselLine(v, { if (it == "alameda") "Alameda" else null }, { null }, words)
        assertEquals("At Pier 48 · special event service", line(carina))
        assertEquals("From Pier 48 · special event service", line(home))
        assertEquals("Docked at Alameda", line(home.copy(state = "docked", at = "alameda")))
        assertEquals("Not on a timetable sailing", line(home.copy(event = null)))
        val (routes, events, idle) = byRoute(listOf(boat("Argo"), carina))
        assertEquals(emptyList<Any>(), routes)
        assertEquals(listOf(listOf("Carina")), events.map { g -> g.boats.map { it.name } })
        assertEquals(listOf(listOf("Argo")), idle.map { g -> g.boats.map { it.name } })
    }

    @Test
    fun listsBoatsByRouteThenTheBoatsOnNoRoute() {
        val waiting = NextSailing("r2", "Alameda – San Francisco", to = "sf", scheduledDeparture = "2026-12-19T22:10:00-08:00")
        val (routes, _, idle) =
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
        assertEquals(listOf(listOf("Argo")), idle.map { g -> g.boats.map { it.name } })
    }

    @Test
    fun namesEachGroupsOperatorOnlyWhenThereAreSeveral() {
        val bay = LiveOperator("bay", "San Francisco Bay Ferry")
        val gate = LiveOperator("gate", "Golden Gate Ferry")
        val boats =
            listOf(
                boat("Sonoma").copy(operator = "gate"),
                boat(
                    "Marin",
                    trip = VesselTrip(routeId = "r1", routeName = "Sausalito – San Francisco", to = "sf"),
                ).copy(operator = "gate"),
                boat("Argo").copy(operator = "bay"),
            )
        val (routes, _, idle) = byRoute(boats, listOf(bay, gate))
        assertEquals(listOf(gate.name), routes.map { it.operator })
        assertEquals(
            listOf(bay.name to listOf("Argo"), gate.name to listOf("Sonoma")),
            idle.map { g ->
                g.operator to
                    g.boats.map { it.name }
            },
        )
        val (alone, _, rest) = byRoute(boats, listOf(gate))
        assertEquals(listOf(null), alone.map { it.operator })
        assertEquals(listOf(null to listOf("Sonoma", "Argo")), rest.map { g -> g.operator to g.boats.map { it.name } })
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
    fun aLineAboutReachingATerminalEndsWithItsGate() {
        val names = mapOf("vallejo" to "Vallejo", "sf" to "San Francisco")

        fun line(
            trip: VesselTrip,
            at: String? = null,
        ) = vesselLine(boat("Zalophus", trip = trip, at = at).copy(state = if (at == null) "underway" else "docked"), { names[it] }, {
            it?.let { "5:33" }
        }, words)
        val home =
            VesselTrip(from = "vallejo", to = "sf", scheduledDeparture = "x", nextStop = "sf", nextStopScheduled = "x", nextStopGate = "F")
        assertEquals("To San Francisco · due 5:33 · Gate\u00A0F", line(home))
        assertEquals("To Vallejo · next San Francisco, due 5:33 · Gate\u00A0F", line(home.copy(to = "vallejo")))
        assertEquals("Arrived at San Francisco · Gate\u00A0F", line(home, at = "sf"))
        assertEquals("At Vallejo · leaves 5:33 for San Francisco", line(home, at = "vallejo"))
        assertEquals("To San Francisco · due 5:33", line(home.copy(nextStopGate = null)))
    }

    @Test
    fun theStatusCountsUpFromTheReportAndDownToTheNextPoll() {
        assertEquals(11, reportAge(1_000, 12_900))
        assertEquals(0, reportAge(5_000, 1_000))
        assertEquals(15, untilNextPoll(16_000, 1_000))
        assertEquals(1, untilNextPoll(16_000, 15_200))
        assertEquals(null, untilNextPoll(16_000, 16_000))
        assertEquals(null, untilNextPoll(null, 1_000))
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
