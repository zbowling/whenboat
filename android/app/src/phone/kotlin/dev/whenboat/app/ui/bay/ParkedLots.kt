// The parked cars in the 3D Bay's scene (docs/flows/parked-cars.md): which lots are near enough to draw, and when
// their cars are counted again.
package dev.whenboat.app.ui.bay

import dev.whenboat.core.model.BusyDoc
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.Instant

private const val MINUTE = 60

/** Draws the lots as the camera nears them. [T] is a lot as the scene holds it. */
@Suppress("LongParameterList") // What the scene does with a model, one small function each.
internal class ParkedLots<T : Any>(
    private val lots: BayLots?,
    private val scope: CoroutineScope,
    /** Makes a mesh ready for the GPU, away from the main thread. */
    private val shape: (BayMesh) -> BayShape,
    private val draw: (BayShape) -> T,
    private val show: (T, Boolean) -> Unit,
    private val free: (T) -> Unit,
    private val changed: () -> Unit,
) {
    /** A lot on the map: the cars in it, and the minute they were last counted in. */
    private class Parked<T> {
        var minute: Long? = null
        var cars: Pair<Int, Int>? = null
        var drawn: T? = null
        var counting = false
    }

    private val parked = mutableMapOf<BayLots.Lot, Parked<T>>()

    /** Past counts of riders, which the cars follow. */
    var riders: BusyDoc? = null
        set(value) {
            if (field != value) parked.values.forEach { it.minute = null }
            field = value
        }

    fun hide() = parked.values.forEach { lot -> lot.drawn?.let { show(it, false) } }

    /**
     * Shows the lots whose cars are large enough to see, and has their cars counted again each minute.
     *
     * Flow: docs/flows/parked-cars.md#draw-the-lots-up-close
     */
    fun update(
        camera: BayCamera,
        at: Instant,
    ) {
        val lots = lots ?: return
        val minute = at.epochSecond / MINUTE
        for (lot in lots.lots) {
            val near = lots.near(lot, camera)
            val here = (if (near) parked.getOrPut(lot, ::Parked) else parked[lot]) ?: continue
            here.drawn?.let { show(it, near) }
            if (near && !here.counting && here.minute != minute) {
                here.counting = true
                here.minute = minute
                scope.launch { count(lots, lot, here, at) }
            }
        }
    }

    private suspend fun count(
        lots: BayLots,
        lot: BayLots.Lot,
        here: Parked<T>,
        at: Instant,
    ) {
        val doc = riders
        val before = here.cars
        val counted =
            withContext(Dispatchers.Default) {
                val cars = BayLots.day(at) to lots.taken(lot, doc, at)
                if (cars == before) null else cars to shape(lots.mesh(lot, cars.second, cars.first))
            }
        here.counting = false
        if (counted == null) {
            // New counts of riders came in meanwhile: another frame counts the cars by them.
            if (here.minute == null) changed()
            return
        }
        here.drawn?.let(free)
        here.cars = counted.first
        here.drawn = draw(counted.second)
        changed()
    }
}
