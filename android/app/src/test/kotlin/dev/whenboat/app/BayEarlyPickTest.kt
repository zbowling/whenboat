package dev.whenboat.app

import dev.whenboat.app.data.Vessel
import dev.whenboat.app.ui.bay.BayPack
import dev.whenboat.app.ui.bay.BayScene
import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

/** A pick made before the 3D map is ready, with the cases `BayBerthsTests` (Apple) also checks. */
class BayEarlyPickTest {
    private val pack = BayPack.read(File("src/phone/assets/bay/bay.json").readText())!!
    private val boat =
        Vessel(
            id = "Argo",
            name = "Argo",
            lat = 37.89,
            lon = -122.35,
            bearing = 0.0,
            state = "underway",
            observedAt = "2026-12-20T16:29:00-08:00",
        )

    // A link that starts the app picks its boat before the map has a size and its models.
    @Test
    fun anEarlyPickIsFramedOnceTheMapIsReady() {
        val there = boat.copy(lat = 38.10139, lon = -122.26899, state = "docked", at = "mare-island")
        val steps: List<BayScene.() -> Unit> =
            listOf({ use(this@BayEarlyPickTest.pack) }, { resize { it.copy(width = 440.0, height = 956.0) } })
        for (order in listOf(steps, steps.reversed())) {
            for (time in listOf(null, 1.0)) {
                val s = BayScene()
                s.update(emptyList(), listOf(there), null)
                s.pick("Argo")
                s.focus(time)
                order.forEach { s.it() }
                val (at, length) = s.drawn(s.boats[0])
                assertEquals(110.0, length, 0.01)
                assertEquals(220.0, at.x, 1.0)
                // The middle of the hull is a little above the water.
                assertEquals(478.0, at.y, 4.0)
                // From here the view is the rider's: a new size leaves it alone.
                val framed = s.camera
                s.resize { it.copy(height = 900.0) }
                assertEquals(framed.zoom, s.camera.zoom, 0.0)
                assertEquals(framed.target, s.camera.target)
            }
        }
    }

    @Test
    fun aMoveBeforeTheMapIsReadyDropsAnEarlyPick() {
        val s = BayScene()
        s.update(emptyList(), listOf(boat), null)
        s.pick("Argo")
        s.focus(null)
        s.reset(null)
        s.use(pack)
        s.resize { it.copy(width = 440.0, height = 956.0) }
        assertEquals(s.camera.home(), s.camera)
    }
}
