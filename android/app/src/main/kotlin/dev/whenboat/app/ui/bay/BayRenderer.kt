// What the 3D Bay asks of the code that draws it, and what one frame holds.
// Rules: docs/design/studies/bay/README.md.
package dev.whenboat.app.ui.bay

import android.graphics.Bitmap
import android.view.SurfaceView
import dev.whenboat.core.model.BusyDoc
import java.time.Instant

/** What one frame draws. */
internal class BayFrame(
    val camera: BayCamera,
    /** The land's layers left out at this zoom. */
    val hidden: Set<String>,
    val boats: List<BayScene.Instance>,
    /** A boat glides or the camera moves: another frame follows. */
    val moving: Boolean,
    /** The camera is on its way, which needs every frame. */
    val steering: Boolean,
) {
    companion object {
        fun of(scene: BayScene) = BayFrame(scene.camera, scene.hidden(), scene.instances(), scene.moving, scene.steering)
    }
}

/** Draws the 3D Bay: Filament on phones (src/phone), nothing on Horizon OS. All of it on the main thread. */
internal interface BayRenderer {
    /** Frames go to [view] from now on. [changed] is called when it has a new surface or size to draw. */
    fun attach(
        view: SurfaceView,
        changed: () -> Unit,
    )

    /** [view] has gone. */
    fun detach(view: SurfaceView)

    /** The light the rider picked. */
    var picked: MapLight

    /** Past counts of riders, which the cars in the parking lots follow. */
    var riders: BusyDoc?

    /** The hour's light, or the one [picked]. */
    fun light(at: Instant): BayLight

    /** [ripple]: seconds the water has been moving. False when the GPU is still busy with the frames before. */
    fun draw(
        frame: BayFrame,
        at: Instant,
        ripple: Double,
        density: Double,
    ): Boolean

    /** Whether the view has a finished frame. The first takes a while, as the GPU's driver compiles the shaders. */
    fun shown(): Boolean

    /** One picture away from the screen, of one boat with all of the land; null when it can't be drawn. */
    suspend fun picture(
        shot: BayShot,
        width: Int,
        height: Int,
        at: Instant,
    ): Bitmap?

    fun close()
}
