package dev.whenboat.app

import dev.whenboat.app.data.LiveTerminal
import dev.whenboat.app.data.Vessel
import dev.whenboat.app.ui.bay.BayMesh
import dev.whenboat.app.ui.bay.BayPack
import dev.whenboat.app.ui.bay.BayPoint
import dev.whenboat.app.ui.bay.BayScene
import dev.whenboat.app.ui.bay.BayShot
import dev.whenboat.app.ui.bay.BayStore
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import kotlin.math.abs

/** The camera behind a shared card (docs/design/boat-card.md), with the cases `BayShotTests` (Apple) also checks. */
class BayShotTest {
    private val models = File("src/phone/assets/bay")
    private val land by lazy { BayStore({ File(models, it).takeIf(File::exists)?.readBytes() }, File("none")).load()!!.land }
    private val pack = BayPack.read(File(models, "bay.json").readText())!!
    private val stands = BayShot.stands(37.8066, -122.3874, 155.0)
    private val clear = BayShot.Trouble(0.0, 0.0)

    private fun shot(
        lat: Double,
        lon: Double,
        bearing: Double?,
        dock: String? = null,
    ): BayShot? {
        val scene = BayScene(pack = pack)
        val terminals =
            listOf(
                LiveTerminal(id = "sf-ferry-building", shortName = "", lat = 37.79476, lon = -122.3922),
                LiveTerminal(id = "vallejo", shortName = "", lat = 38.10005, lon = -122.26286),
            )
        val boat =
            Vessel(
                id = "1",
                name = "Lyra",
                lat = lat,
                lon = lon,
                bearing = bearing,
                state = if (dock == null) "underway" else "docked",
                at = dock,
                observedAt = "2026-12-26T11:20:00-08:00",
            )
        scene.update(terminals, listOf(boat), null)
        return scene.shot("1")?.invoke(land.asSequence())
    }

    @Test
    fun theCameraStandsLowFacingTheSkyline() {
        val best = BayShot.best(stands) { clear }
        assertEquals(19.0, best.tilt, 0.0)
        assertEquals(stands.minOf { it.cost }, best.cost, 0.0)
    }

    @Test
    fun itMovesWhenTheBoatIsHiddenOrTheWordsAreOnLand() {
        val first = BayShot.best(stands) { clear }
        for (bad in listOf(BayShot.Trouble(1.0, 0.0), BayShot.Trouble(0.0, 1.0))) {
            assertNotEquals(first.look, BayShot.best(stands) { if (it.look == first.look) bad else clear }.look)
        }
        assertTrue(BayShot.best(stands) { BayShot.Trouble(1.0, 1.0) } in stands)
    }

    @Test
    fun aBoatOnTheBayIsLargeAndAboveTheWords() {
        val shot = shot(37.80665, -122.38737, 155.0)!!
        assertTrue(shot.boat.scale > BayShot.UNDER_WAY)
        val p = shot.project(shot.boat.position, 0.8)
        assertTrue(abs(p.x) < 0.01 && p.y > 0 && p.y < 0.2)
        assertTrue(abs(p.depth - shot.distance) < shot.boat.scale)
        // The skyline is behind the boat.
        val city = shot.project(BayPoint.at(37.7935, -122.4), 0.8)
        assertTrue(city.depth > shot.distance && city.y > p.y)
    }

    /** Low from most sides, Vallejo's dock hides a boat there. */
    @Test
    fun aBoatAtVallejoIsSeenFromTheWater() {
        val shot = shot(38.10005, -122.26286, null, "vallejo")!!
        assertEquals(pack.hull("Lyra").length / 1000, shot.boat.scale, 0.0)
        assertTrue(shot.back.y < 0.6)
    }

    @Test
    fun aBoatOffTheTableHasNoPicture() = assertNull(shot(37.0, -122.38737, 0.0))
}
