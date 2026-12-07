package dev.whenboat.app.here

import dev.whenboat.app.data.DemoTravel
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.TravelGrid
import dev.whenboat.core.engine.TravelLookup
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.travelBand
import dev.whenboat.core.model.TRAVEL_TABLE_API_VERSION
import kotlinx.coroutines.test.runTest
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.zip.Deflater
import java.util.zip.DeflaterOutputStream
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The shipped travel table (assets/travel, written by the pipeline's ship
 * step; docs/domain/travel-time.md "Format"): it loads through the app's own
 * reader and its sidecar, and every layer decodes. A table that isn't the one
 * its sidecar describes, or is synthetic, is no table (`noTable`). Skipped
 * while the table isn't shipped.
 */
class BundledTravelTableTest {
    private val dir = File(System.getProperty("user.dir"), "src/main/assets/travel")
    private val deflate = File(dir, "sfbay-travel.deflate")
    private val sidecar = File(dir, "sfbay-travel.json")

    private fun shipped() = BundledTravelTable({ name -> File(dir.parentFile, name).takeIf { it.isFile }?.inputStream() }, "sfbay")

    @Test
    fun theShippedTableLoadsAndEveryLayerDecodes() =
        runTest {
            assumeTrue("not shipped yet", deflate.isFile && sidecar.isFile)
            val table = assertNotNull(shipped().table())
            assertEquals(TRAVEL_TABLE_API_VERSION, table.apiVersion)
            assertEquals(false, table.synthetic)
            assertEquals("https://www.openstreetmap.org/copyright", table.attributionUrl)
            // Both products' terminals: WhenBoat's and the shuttle's two docks.
            listOf("sf-ferry-building", "oakland", "alameda-bohol-circle", "jack-london-water-shuttle").forEach {
                assertTrue(it in table.terminals, it)
            }
            table.terminals.forEach { (slug, t) ->
                assertNotNull(TravelGrid.of(t.walk), "$slug walk")
                assertNotNull(TravelGrid.of(t.drive), "$slug drive")
            }
            // The acceptance spot (37.812345, -122.276543) has a walking band to Oakland.
            val now = parseInstant("2026-12-06T13:15:00-08:00")
            val fix = Fix(37_812_345, -122_276_543, 5.0, null, now)
            assertIs<TravelLookup.Found>(travelBand(table, "oakland", TravelMode.Walk, fix, now, null, null))
        }

    @Test
    fun aTableItsSidecarDoesntDescribeIsNoTable() {
        assumeTrue("not shipped yet", deflate.isFile && sidecar.isFile)
        val bytes = deflate.readBytes()
        val json = sidecar.readText()
        assertNotNull(checkedTravelTable(bytes, json))
        assertNull(checkedTravelTable(bytes, null), "no sidecar")
        assertNull(checkedTravelTable(bytes.copyOf(bytes.size - 1), json), "size and hash")
        assertNull(checkedTravelTable(bytes, json.replace(Regex(""""version":\s*"[^"]+""""), "\"version\": \"tt-other\"")), "version")
    }

    /** Production never shows synthetic travel times: a synthetic table is refused even with a matching sidecar. */
    @Test
    fun aSyntheticTableIsNoTable() {
        val json =
            dev.whenboat.app.data.WireJson
                .encodeToString(
                    dev.whenboat.core.model.TravelTable
                        .serializer(),
                    DemoTravel.table,
                )
        val out = ByteArrayOutputStream()
        DeflaterOutputStream(out, Deflater(Deflater.BEST_COMPRESSION, true)).use { it.write(json.toByteArray()) }
        val bytes = out.toByteArray()
        val sha =
            java.security.MessageDigest
                .getInstance("SHA-256")
                .digest(bytes)
                .joinToString("") { "%02x".format(it) }
        val side = """{"version":"${DemoTravel.table.version}","files":{"deflate":{"sha256":"$sha","bytes":${bytes.size}}}}"""
        assertNotNull(decodeTravelTable(bytes.inputStream()), "it decodes")
        assertNull(checkedTravelTable(bytes, side))
    }

    @Test
    fun aMissingTableIsNoTable() =
        runTest {
            assertNull(BundledTravelTable({ null }, "sfbay").table())
            assertNull(BundledTravelTable({ throw java.io.FileNotFoundException(it) }, "sfbay").table())
        }
}
