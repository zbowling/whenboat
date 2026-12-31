package dev.whenboat.app

import dev.whenboat.app.data.PackFile
import dev.whenboat.app.ui.bay.BayCamera
import dev.whenboat.app.ui.bay.BayCity
import dev.whenboat.app.ui.bay.BayCity.Piece
import dev.whenboat.app.ui.bay.BayCity.Plan
import dev.whenboat.app.ui.bay.BayMesh
import dev.whenboat.app.ui.bay.BayPieces
import dev.whenboat.app.ui.bay.BayPoint
import dev.whenboat.app.ui.bay.BayShelf
import dev.whenboat.app.ui.bay.BayWalls
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.nio.ByteBuffer
import java.nio.ByteOrder

/** Which models of the scanned city a view gets, with the cases `BayCityTests` (Apple) also checks. */
class BayCityTest {
    /** Two blocks: `west` of two tiles, the first with a near model, and `east` of one. */
    private val city =
        BayCity(
            land = listOf(BayCity.Part("bay"), BayCity.Part("bay", 0), BayCity.Part("trees", 0), BayCity.Part("bay", 1)),
            bridge = listOf(0.0, 0.5),
            blocks =
                listOf(
                    BayCity.Block(
                        "west",
                        100,
                        listOf(
                            BayCity.Tile(listOf(0.01, 0.01), far = 1, near = 3, tall = 0.002, triangles = listOf(400, 1000)),
                            BayCity.Tile(listOf(0.03, 0.01), far = 2, tall = 0.002, triangles = listOf(300)),
                        ),
                    ),
                    BayCity.Block("east", 50, listOf(BayCity.Tile(listOf(0.36, 0.01), far = 1, tall = 0.002, triangles = listOf(200)))),
                ),
        )
    private val west = (0..3).map { Piece("west", it) }
    private val east = Piece("east", 0)
    private val bridge = (0..1).map { Piece("bridge", it) }

    /** Straight down on the first tile. */
    private fun plan(
        zoom: Double,
        vararg have: Piece,
        most: Int = 1_000_000,
        city: BayCity = this.city,
        has: Set<PackFile> = emptySet(),
    ): Plan {
        val camera = BayCamera(target = BayPoint(0.01, 0.0, 0.01), turn = 0.0, tilt = 0.0, zoom = zoom, width = 700.0, height = 700.0)
        return city.plan(BayCity.Look(camera), most, have::contains, has::contains)
    }

    @Test
    fun farOutThereIsOnlyTheLand() = assertEquals(Plan(), plan(2.0))

    @Test
    fun aBlockComesFirstAndTakesTheLandsPlace() {
        // The whole of both is in view, and the bridge still has the map's size.
        assertEquals(listOf(west[0], east), plan(2.2).load)
        val here = plan(2.2, west[0])
        assertEquals(listOf(west[0]), here.show)
        assertEquals(listOf(east), here.load)
        assertEquals(setOf("bay 0", "trees 0"), here.hide)
    }

    @Test
    fun closerInTheTilesTakeTheBlocksPlaceOnceAllInViewAreHere() {
        assertEquals(listOf(bridge[0]) + west, plan(40.0).load)
        // One tile of two: the block stays.
        assertEquals(listOf(west[0]), plan(40.0, west[0], west[1]).show)
        val both = plan(40.0, west[0], west[1], west[2])
        assertEquals(Plan(listOf(west[1], west[2]), listOf(bridge[0], west[3]), listOf(west[0]), setOf("bay 0", "trees 0")), both)
        // The near model stands in for its far one, which isn't read then.
        val near = plan(40.0, west[0], west[2], west[3])
        assertEquals(listOf(west[3], west[2]), near.show)
        assertEquals(listOf(bridge[0]), near.load)
    }

    @Test
    fun onlyTheTilesInViewAreAskedFor() {
        assertFalse(west[2] in plan(400.0).load)
        assertEquals(listOf(west[1]), plan(400.0, west[0], west[1]).show)
    }

    @Test
    fun theTilesStayOnTheWayOutUntilTheBlockIsHere() {
        assertEquals(listOf(west[1], west[2]), plan(2.2, west[1], west[2]).show)
        assertEquals(listOf(west[0]), plan(2.2, west[0], west[1], west[2]).show)
    }

    @Test
    fun theNearestGetTheDetailWhileItLasts() {
        // Room for the tiles in place of the block, and not for the near one.
        assertEquals(listOf(bridge[0], west[0], west[1], west[2]), plan(40.0, most = 700).load)
        assertEquals(listOf(bridge[0], west[0]), plan(40.0, most = 600).load)
    }

    /** Near models, and a finer one still, of the tile whose near model is in the app. */
    private val files = listOf(PackFile("aa", 1), PackFile("bb", 1))
    private val near = Piece("west", 0, detail = 0)
    private val close = Piece("west", 0, detail = 1)

    /** `west`'s first tile has its near model in the app, and its second and `east`'s have theirs to download. */
    private val wide =
        city.copy(
            blocks =
                city.blocks.mapIndexed { n, block ->
                    val more = listOf(BayCity.More(0, 0, 5.0, if (n == 0) 900 else 800))
                    val finer = block.tiles.dropLast(1).map { it.copy(more = listOf(BayCity.More(1, 0, 1.0, 5000))) }
                    block.copy(
                        tiles = finer + block.tiles.last().copy(more = more),
                        detail = if (n == 0) files else listOf(PackFile("cc", 1)),
                    )
                },
        )

    private fun wide(
        zoom: Double,
        vararg have: Piece,
        most: Int = 1_000_000,
        has: List<PackFile> = emptyList(),
    ) = plan(zoom, have = have, most = most, city = wide, has = has.toSet())

    @Test
    fun theNearModelsTheAppLacksAreFetchedWhenTheViewIsClose() {
        assertEquals(emptyList<PackFile>(), wide(2.2).fetch)
        // The ones here are read, and only the block in view is asked for.
        assertTrue(files[0] in wide(40.0).fetch)
        assertEquals(listOf(bridge[0]) + west, wide(40.0).load)
        val held = wide(40.0, has = files.take(1))
        assertFalse(files[0] in held.fetch)
        assertEquals(near, held.load.last())
        // Triangles that a download would need are left for the ones here, and it isn't asked for without room.
        assertEquals(emptyList<PackFile>(), wide(40.0, most = 1500).fetch)
        assertEquals(west[3], wide(40.0, most = 1500).load.last())
        assertEquals(files.take(1), wide(40.0, most = 1950).fetch)
    }

    @Test
    fun eachFinerModelComesInOnceTheOneBeforeItIsTooCoarse() {
        // Close enough for the near one, and then for the one after it.
        val steps = listOf(10, 14, 20, 28, 40, 56, 80, 112, 160).map { wide(it.toDouble()).fetch }
        assertTrue(files.take(1) in steps)
        assertEquals(files.drop(1), steps.last())
        // The finest that is on the device is read, and the one before it stays until it is here.
        val load = wide(160.0, has = files).load
        assertTrue(close in load && west[3] !in load)
        assertTrue(west[3] in wide(160.0, *west.toTypedArray(), has = files).show)
        assertTrue(close in wide(160.0, *west.toTypedArray(), close, has = files).show)
        // A device with less room has the coarser one.
        val less = wide(160.0, most = 3000, has = files).load
        assertTrue(west[3] in less && close !in less)
    }

    @Test
    fun aModelWithPlainWallsStaysUntilTheOneWithItsWallsIsHere() {
        val (first, second) = wide.blocks[0].tiles
        val tiles = listOf(first.copy(fronts = 4), second.copy(more = listOf(second.more[0].copy(fronts = BayCity.Fronts(1, 0)))))
        val city = wide.copy(blocks = listOf(wide.blocks[0].copy(tiles = tiles), wide.blocks[1]))
        val far = west.take(3)

        fun plan(
            has: Set<PackFile>,
            vararg ready: Piece,
        ) = plan(40.0, *far.toTypedArray(), *ready, city = city, has = has)
        // The app comes with the first tile's walls. Those of the second are fetched before its model.
        val own = Piece("west", 3, walled = true)
        val walled = near.copy(walled = true)
        assertEquals(listOf(files[1], files[0]), plan(emptySet()).fetch)
        assertTrue(own in plan(emptySet()).load)
        assertEquals(near, plan(setOf(files[0])).load.last())
        assertEquals(listOf(files[1]), plan(setOf(files[0])).fetch)
        val both = plan(files.toSet(), near)
        assertTrue(near in both.show)
        assertEquals(walled, both.load.last())
        assertTrue(walled in plan(files.toSet(), near, walled).show)
        assertEquals(null to 4, city.fronts(own))
        assertEquals(files[1] to 0, city.fronts(walled))
        assertNull(city.fronts(near))
    }

    /** The numbers are the same in `BayCityTests` on Apple and web/test/bay-finer.test.ts. */
    @Test
    fun aModelLearnsWhatItsWallsAre() {
        // A wall that faces south, and a roof that shares two of its corners.
        val south = floatArrayOf(0f, 0f, 1f, 0.5f, 0.5f, 0.5f)
        val up = floatArrayOf(0f, 1f, 0f, 0.5f, 0.5f, 0.5f)
        val vertices =
            floatArrayOf(0f, 0f, 0f) + south + floatArrayOf(0.001f, 0f, 0f) + south +
                floatArrayOf(0f, 0.0005f, 0f) + south + floatArrayOf(0.001f, 0.0005f, -0.001f) + up
        val mesh = BayMesh("a", vertices, intArrayOf(0, 1, 2, 2, 1, 3))
        val file = byteArrayOf(2, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 2, 0, 0, 40, 39, 0, 0, 12, 0, 1, 0, 2, 2, 4, 0, 3, 9, 7, 7)
        val walled = BayWalls.on(mesh, file)!!
        assertArrayEquals(IntArray(6) { it }, walled.indices)
        val moved = vertices.copyOfRange(18, 27) + vertices.copyOfRange(9, 18) + vertices.copyOfRange(27, 36)
        assertArrayEquals(vertices.copyOf(27) + moved, walled.vertices, 0f)
        val spots =
            listOf(
                1800,
                -50,
                1800,
                670,
                0,
                -50,
                1800,
                670,
                1800,
                670,
                1800,
                670,
                -18_000,
                -16_200,
                0,
                0,
                -16_200,
                -16_200,
                0,
                0,
                -16_200,
                -18_000,
                0,
                0,
            )
        assertEquals(spots, walled.walls!!.spots.map { it.toInt() })
        assertEquals(
            listOf(2, 4, 3, 7, 2, 4, 3, 7, 2, 4, 3, 7, 2, 0, 9, 7, 2, 0, 9, 7, 2, 0, 9, 7),
            walled.walls!!.facts.map { it.toInt() },
        )
        // Another model's, or a damaged one.
        assertNull(BayWalls.on(mesh, file.copyOf(file.size - 1)))
        assertNull(BayWalls.on(BayMesh("a", vertices, intArrayOf(0, 1, 2)), file))
    }

    @Test
    fun theBridgeGrowsOnTheWayOut() {
        // A dp is 3, 18 and 37 m wide.
        assertEquals(bridge[0], plan(30.0).load.first())
        assertEquals(bridge[1], plan(4.6).load.first())
        assertEquals(emptyList<Piece>(), plan(2.2, *bridge.toTypedArray()).show)
        // Until the right one is here, the other.
        val other = plan(4.6, bridge[0])
        assertEquals(listOf(bridge[0]), other.show)
        assertEquals(bridge[1], other.load.first())
        assertEquals(setOf("bridge"), other.hide)
    }

    @Test
    fun theShelfReadsAFewAtOnceAndLetsTheOldestGo() {
        val shelf = BayShelf(1000)
        assertEquals(west.take(3) to emptyList<Piece>(), shelf.take(Plan(load = west)))
        assertTrue(shelf.busy)
        // The rest once one has been read, and none twice.
        shelf.put(west[0], 600)
        assertEquals(listOf(west[3]), shelf.take(Plan(listOf(west[0]), west.drop(1) + east)).first)
        shelf.put(west[1], 300)
        shelf.put(west[2], null)
        shelf.put(west[3], 300)
        assertFalse(shelf.busy || shelf.holds(west[2]))
        assertTrue(shelf.holds(west[1]))
        assertEquals(emptyList<Piece>() to listOf(west[0]), shelf.take(Plan(listOf(west[1]), listOf(west[2]), listOf(west[3]))))
        assertFalse(shelf.holds(west[0]))
        // What a picture uses stays, however much it is.
        shelf.put(east, 5000)
        assertEquals(emptyList<Piece>(), shelf.take(Plan(listOf(west[1], west[3], east))).second)
    }

    @Test
    fun aPackedMeshReads() {
        // Two triangles with a shared edge, 1/8 apart.
        val bytes = packed()
        val mesh = BayPieces.unpack(bytes, "a")!!
        assertArrayEquals(intArrayOf(0, 1, 2, 2, 1, 3), mesh.indices)
        val at = (0..3).map { mesh.vertices.slice(it * 9 until it * 9 + 3) }
        val expect = listOf(listOf(-1f, 0f, 2f), listOf(-0.875f, 0f, 2f), listOf(-1f, 0.125f, 2.125f), listOf(-0.875f, 0.125f, 2.125f))
        assertEquals(expect, at)
        assertEquals(listOf(0f, 1f, 0f, 1f, 0f, 0.2f), mesh.vertices.slice(3..8))
        assertEquals(listOf(0f, -1f, 0f, 0f, 1f, 0f), mesh.vertices.slice(30..35))
        assertNull(BayPieces.unpack(bytes.copyOf(bytes.size - 1), "a"))
        assertNull(BayPieces.unpack(bytes.copyOf().also { it[bytes.size - 18] = 9 }, "a"))
        assertNull(BayPieces.read(byteArrayOf(1, 0, 0, 0, 12, 0, 0, 0, 11, 0, 0, 0)))
    }

    private fun packed(): ByteArray {
        val head = ByteBuffer.allocate(40).order(ByteOrder.LITTLE_ENDIAN)
        listOf(4, 6, 2, 0.125f.toRawBits(), -8, 0, 16).forEach(head::putInt)
        listOf(65535, 0, 13107, 0, 65535, 0).forEach { head.putShort(it.toShort()) }
        // x, y and z of each corner, as twice the difference, less one for a negative one.
        val places = listOf(listOf(0, 2, 1, 2), listOf(0, 0, 2, 0), listOf(0, 0, 2, 0)).flatMap { it + List(8) { 0 } }
        // The normals: 127 up, then 127 down for the last.
        val normals = List(4) { 0 } + listOf(254, 0, 0, 4) + List(4) { 0 }
        val colors = listOf(0, 0, 0, 1, 0, 0, 0, 0)
        val triangles = listOf(0, 0, 0, 1, 2, 0) + List(12) { 0 }
        return head.array() + (places + normals + colors + triangles).map { it.toByte() }.toByteArray()
    }
}
