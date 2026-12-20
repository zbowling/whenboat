package dev.whenboat.app.quest

import android.app.Application
import android.content.ComponentName
import android.content.Intent
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.MainActivity
import dev.whenboat.app.bay.BayLayout
import dev.whenboat.app.bay.glide
import dev.whenboat.app.bay.pose
import dev.whenboat.app.bay.project
import dev.whenboat.app.data.Vessel
import dev.whenboat.app.data.VesselsDoc
import dev.whenboat.app.ui.hull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class BayTest {
    private val app: Application = ApplicationProvider.getApplicationContext()
    private val now = Instant.parse("2026-12-20T20:00:00Z")
    private val boat = Vessel("w", "Woodstock", 37.79417, -122.27773, state = "docked", observedAt = now.toString())
    private val feed = VesselsDoc("live", now.toString(), vessels = listOf(boat))

    @Test
    fun aFixIsRequired() {
        assertNull(project(null, now))
        assertNull(project(feed.copy(status = "off"), now))
        assertNull(project(feed.copy(status = "unavailable"), now))
        assertNull(project(feed.copy(observedAt = "bad"), now))
        assertNotNull(project(feed, now.plusSeconds(300)))
        assertNull(project(feed, now.plusSeconds(301)))
        val old = boat.copy(observedAt = now.minusSeconds(901).toString())
        val outside = boat.copy(lat = 45.0)
        for (v in listOf(old, outside, boat.copy(observedAt = "bad"))) {
            assertTrue(assertNotNull(project(feed.copy(vessels = listOf(v)), now)).markers.isEmpty())
        }
    }

    @Test
    fun enlargedFerryClearsTheFarShoreAndControls() {
        // Compare sightline slopes, allowing 5 cm of head movement and the
        // full hull depth at any heading. The tallest mast is 41% of length.
        with(BayLayout) {
            val nearHull = DETAIL_Z - .54f * DETAIL_LENGTH
            val farHull = DETAIL_Z + .54f * DETAIL_LENGTH
            val keel = DETAIL_Y - .03f * DETAIL_LENGTH
            val mast = DETAIL_Y + .41f * DETAIL_LENGTH
            for (eyeY in listOf(-.05f, .05f)) {
                for (eyeZ in listOf(-.05f, .05f)) {
                    val farShore = (TABLE_Y + .02f - eyeY) / (TABLE_Z + .8f - eyeZ)
                    val panelBottom = (PANEL_Y - PANEL_HEIGHT / 2 - eyeY) / (PANEL_Z - eyeZ)
                    assertTrue(farShore < (keel - eyeY) / (nearHull - eyeZ))
                    assertTrue((mast - eyeY) / (farHull - eyeZ) < panelBottom)
                }
            }
        }
    }

    @Test
    fun oaklandIsEastOfSanFranciscoAndSouthOfVallejo() {
        val sf = boat.copy(id = "sf", lat = 37.79476, lon = -122.3922)
        val vallejo = boat.copy(id = "v", lat = 38.10012, lon = -122.26263)
        val bay = assertNotNull(project(feed.copy(vessels = listOf(boat, sf, vallejo, boat)), now))
        assertEquals(3, bay.markers.size)
        val byId = bay.markers.associateBy { it.boat.id }
        val shuttle = byId.getValue("w")
        assertEquals(.17634f, shuttle.east, .0001f)
        assertEquals(-.29611f, shuttle.north, .0001f)
        assertTrue(shuttle.east > byId.getValue("sf").east)
        assertTrue(shuttle.north < byId.getValue("v").north)
        assertNull(shuttle.boat.bearing)
        assertEquals("woodstock", shuttle.model)
    }

    @Test
    fun glidesEndAtTheNextReportAndSkipGaps() {
        val marker = assertNotNull(project(feed, now)).markers.single()
        val from = marker.copy(boat = boat.copy(state = "underway", bearing = 350.0))
        val next = from.boat.copy(observedAt = now.plusSeconds(15).toString(), bearing = 10.0)
        val to = from.copy(boat = next, east = from.east + .006f)
        val move = assertNotNull(glide(from, to))
        assertEquals(from.pose(), move(0f))
        assertEquals(from.east + .003f, move(.5f).east, .00001f)
        assertEquals(0f, move(.5f).heading)
        assertEquals(to.pose(), move(1f))
        assertNull(glide(from, from))
        assertNull(glide(from, to.copy(east = from.east + .07f)))
        assertNull(glide(from, to.copy(boat = next.copy(observedAt = now.plusSeconds(61).toString()))))
        assertNull(glide(marker, to.copy(boat = next.copy(state = "stopped"))))
    }

    @Test
    fun thePanelLaunchesAndTheImmersiveActivityIsPrivate() {
        val launcher = app.packageManager.getLaunchIntentForPackage(app.packageName)
        assertEquals(MainActivity::class.java.name, launcher?.component?.className)
        val component = ComponentName(app.packageName, "dev.whenboat.app.bay.BayActivity")
        assertFalse(app.packageManager.getActivityInfo(component, 0).exported)
        val vr = Intent(Intent.ACTION_MAIN).addCategory("com.oculus.intent.category.VR").setPackage(app.packageName)
        assertEquals(
            component.className,
            app.packageManager
                .resolveActivity(vr, 0)
                ?.activityInfo
                ?.name,
        )
    }

    @Test
    fun theFleetAndFallbackHavePackagedMeshes() {
        val classes =
            mapOf(
                "dorado" to listOf("Karl", "Zalophus", "Dorado", "Delphinus"),
                "hydrus" to listOf("Hydrus", "Cetus", "Carina", "Argo"),
                "gemini" to listOf("Gemini", "Pisces", "Scorpio", "Taurus"),
                "pyxis" to listOf("Vela", "Pyxis", "Lyra"),
                "intintoli" to listOf("MV Intintoli", "Mare Island"),
                "breeze" to listOf("Bay Breeze"),
                "peralta" to listOf("Peralta"),
                "woodstock" to listOf("Woodstock"),
                "ferry" to listOf("Unknown"),
            )
        for ((model, names) in classes) names.forEach { assertEquals(model, hull(it)) }
        for (asset in classes.keys + listOf("bay", "selection", "dot")) {
            app.assets.open("bay/$asset.glb").use { assertEquals("glTF", String(it.readBytes().take(4).toByteArray())) }
        }
    }
}
