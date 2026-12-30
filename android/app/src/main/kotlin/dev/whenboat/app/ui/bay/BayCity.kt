@file:Suppress("MagicNumber") // The models' errors and sizes, shared with BayCity.swift.

package dev.whenboat.app.ui.bay

import dev.whenboat.app.data.PackFile
import kotlinx.serialization.Serializable
import kotlin.math.abs
import kotlin.math.sqrt

/**
 * The laser-scanned city over the 3D Bay's own land (docs/domain/content-packs.md): blocks of tiles,
 * each block with a model of its own, one for each of its tiles, and a finer one for tiles near a
 * dock. `BayCity` on Apple has the same rules.
 */
@Serializable
internal data class BayCity(
    val land: List<Part>,
    /** How much of the map's size the Bay Bridge has in each of its models. The land has the one at its full size. */
    val bridge: List<Double>,
    val blocks: List<Block>,
) {
    /** A part of the land's file: one of its layers, or what the layer has [under] a block. */
    @Serializable
    data class Part(
        val layer: String,
        val under: Int? = null,
    ) {
        /** What the part is drawn as. Only a whole layer has lamps. */
        val name get() = under?.let { "$layer $it" } ?: layer
    }

    /** A square of the map. [far] and [near] are the places of its models in the block's file. */
    @Serializable
    data class Tile(
        /** Its middle, x and z in the table's metres. */
        val at: List<Double>,
        val far: Int,
        val near: Int? = null,
        val tall: Double,
        /** How many each model has. */
        val triangles: List<Int>,
    ) {
        val valid
            get() =
                at.size == 2 && far > 0 && (near ?: 1) > 0 && triangles.size == (if (near == null) 1 else 2) && triangles.all { it >= 0 }
    }

    /** Its own model is the first in its file. */
    @Serializable
    data class Block(
        val file: String,
        val triangles: Int,
        val tiles: List<Tile>,
    )

    /** One model of the city, by its file and its place there. */
    data class Piece(
        val file: String,
        val part: Int,
    )

    fun valid(files: Map<String, PackFile>) =
        land.isNotEmpty() &&
            (bridge.isEmpty() || BRIDGE in files) &&
            land.all { it.under == null || it.under in blocks.indices } &&
            blocks.all { b -> b.file in files && b.triangles >= 0 && b.tiles.isNotEmpty() && b.tiles.all { it.valid } }

    /** Whether a [file] has all the models that are looked for in it. */
    fun fits(
        pieces: BayPieces,
        file: String,
    ): Boolean =
        if (file == BRIDGE) {
            pieces.count == bridge.size
        } else {
            blocks.first { it.file == file }.tiles.all { maxOf(it.far, it.near ?: 0) < pieces.count }
        }

    /** What a picture is seen from: the map's camera, or the one behind a shared card. */
    @Suppress("LongParameterList") // A camera, as either of the two gives it.
    class Look(
        private val eye: BayPoint,
        private val right: BayPoint,
        private val up: BayPoint,
        private val back: BayPoint,
        /** The picture's left, right, bottom and top for each metre away. */
        private val edges: List<Double>,
        /** Points a metre, a metre away. */
        val points: Double,
        val away: Double,
        /** Only the land is drawn. */
        val high: Boolean = false,
    ) {
        constructor(c: BayCamera) : this(c.eye, c.right, c.up, c.back, c.edges, c.scale * c.away, c.away, c.zoom < FROM)

        /** [height] in points. */
        constructor(s: BayShot, aspect: Double, height: Double) :
            this(s.eye, s.right, s.up, s.back, s.edges(aspect), height / (2 * BayShot.LENS), s.distance)

        /** The distance to a square of the map, [tall] as it is; null when none of it is in the picture. */
        fun distance(
            x: ClosedFloatingPointRange<Double>,
            z: ClosedFloatingPointRange<Double>,
            tall: Double,
        ): Double? {
            val outside = IntArray(5)
            for (n in 0 until 8) {
                val corner =
                    BayPoint(
                        if (n and 1 == 0) x.start - MARGIN else x.endInclusive + MARGIN,
                        if (n and 2 == 0) 0.0 else tall + MARGIN,
                        if (n and 4 == 0) z.start - MARGIN else z.endInclusive + MARGIN,
                    )
                val d = corner - eye
                val (u, v) = d.dot(right) to d.dot(up)
                val depth = -d.dot(back)
                if (depth <= 0) outside[0]++
                if (u < edges[0] * depth) outside[1]++
                if (u > edges[1] * depth) outside[2]++
                if (v < edges[2] * depth) outside[3]++
                if (v > edges[3] * depth) outside[4]++
            }

            fun near(
                v: Double,
                r: ClosedFloatingPointRange<Double>,
            ) = maxOf(r.start - v, 0.0, v - r.endInclusive)
            val way = BayPoint(near(eye.x, x), near(eye.y, 0.0..tall), near(eye.z, z))
            return sqrt(way.dot(way)).takeIf { outside.all { it < 8 } }
        }
    }

    /** What to draw now, and what to load for it, the most needed first. */
    data class Plan(
        val show: List<Piece> = emptyList(),
        val load: List<Piece> = emptyList(),
        /** Not drawn, but wanted again as soon as the view goes out. */
        val keep: List<Piece> = emptyList(),
        /** The names of the land's parts to leave out. */
        val hide: Set<String> = emptySet(),
    )

    private class Seen(
        val block: Int,
        val distance: Double,
        val tiles: List<Pair<Tile, Double>>,
    ) {
        /** It is close enough for its tiles. */
        var open = false
    }

    private class Lists {
        val show = mutableListOf<Piece>()
        val load = mutableListOf<Piece>()
        val keep = mutableListOf<Piece>()
        val hide = mutableSetOf<String>()
        val far = mutableListOf<Piece>()
        val near = mutableListOf<Piece>()

        fun plan() = Plan(show, load + far + near, keep, hide)
    }

    /**
     * The models for a picture, of no more than [most] triangles; [ready] tells which of them are here. A model
     * stays until every finer one that replaces it is here, so that no hole opens.
     *
     * Flow: docs/flows/live-boats.md#draw-the-city-as-finely-as-it-shows
     */
    fun plan(
        look: Look,
        most: Int,
        ready: (Piece) -> Boolean,
    ): Plan {
        val lists = Lists()
        span(look, lists, ready)
        if (look.high) return lists.plan()
        val seen = blocks.indices.mapNotNull { see(look, it) }.sortedWith(compareBy({ it.distance }, { it.block }))
        val finer = spend(look, seen, most)
        for (s in seen) choose(s, finer, lists, ready)
        return lists.plan()
    }

    private fun see(
        look: Look,
        n: Int,
    ): Seen? {
        val tiles =
            blocks[n].tiles.mapNotNull { t ->
                look.distance(t.at[0] - HALF..t.at[0] + HALF, t.at[1] - HALF..t.at[1] + HALF, t.tall)?.let { t to it }
            }
        val distance = tiles.minOfOrNull { it.second } ?: return null
        return if (shows(look, LAND, distance)) Seen(n, distance, tiles) else null
    }

    private fun shows(
        look: Look,
        error: Double,
        distance: Double,
    ) = error * look.points > SEEN * distance

    /** Opens the nearest blocks, and gives the nearest tiles their finer models, while there are triangles left. */
    private fun spend(
        look: Look,
        seen: List<Seen>,
        most: Int,
    ): Set<Piece> {
        var left = most - seen.sumOf { blocks[it.block].triangles }
        for (s in seen.filter { shows(look, BLOCK, it.distance) }) {
            val more = s.tiles.sumOf { it.first.triangles[0] } - blocks[s.block].triangles
            if (more > left) break
            s.open = true
            left -= more
        }
        val finer = mutableSetOf<Piece>()
        val tiles = seen.filter { it.open }.flatMap { s -> s.tiles.map { (t, d) -> Triple(t, d, blocks[s.block].file) } }
        for ((tile, _, file) in tiles.filter { it.first.near != null && shows(look, FAR, it.second) }.sortedBy { it.second }) {
            val more = tile.triangles[1] - tile.triangles[0]
            if (more > left) break
            tile.near?.let { finer += Piece(file, it) }
            left -= more
        }
        return finer
    }

    private fun choose(
        s: Seen,
        finer: Set<Piece>,
        lists: Lists,
        ready: (Piece) -> Boolean,
    ) {
        val file = blocks[s.block].file
        val whole = Piece(file, 0)
        val tiles =
            s.tiles.mapNotNull { (tile, _) ->
                val far = Piece(file, tile.far)
                val near = tile.near?.let { Piece(file, it) }?.takeIf { it in finer }
                val here = listOfNotNull(near, far).firstOrNull(ready)
                if (here == null && s.open) lists.far += far
                if (near != null && !ready(near)) lists.near += near
                here
            }
        val hasWhole = ready(whole)
        if (hasWhole) lists.keep += whole else lists.load += whole
        when {
            tiles.size == s.tiles.size && (s.open || !hasWhole) -> lists.show += tiles
            hasWhole -> lists.show += whole
            else -> return
        }
        lists.hide += land.filter { it.under == s.block }.map { it.name }
    }

    /** The Bay Bridge, which grows as the view goes out so that it can still be seen. */
    private fun span(
        look: Look,
        lists: Lists,
        ready: (Piece) -> Boolean,
    ) {
        val share = ((look.away / look.points - REAL) / (LARGE - REAL)).coerceIn(0.0, 1.0)

        fun nearest(among: List<Int>) = among.minByOrNull { abs(bridge[it] - share) }
        val right = nearest(bridge.indices.toList())?.takeIf { abs(bridge[it] - share) < 1 - share } ?: return
        Piece(BRIDGE, right).let { if (!ready(it)) lists.load += it }
        // Until it is here, another of its sizes is nearer the right one than the land's.
        nearest(bridge.indices.filter { ready(Piece(BRIDGE, it)) })?.let {
            lists.show += Piece(BRIDGE, it)
            lists.hide += BRIDGE
        }
    }

    companion object {
        const val BRIDGE = "bridge"

        /** Half a tile, in the table's metres. */
        private const val HALF = 0.01

        /** How far out of view a model is still drawn: its shadow may reach in. */
        private const val MARGIN = 0.004
        private const val METRE = 1.0 / 36000

        /** How far the land's own model and each of the city's are from the real thing. */
        private const val LAND = 270 * METRE
        private const val BLOCK = 42 * METRE
        private const val FAR = 15 * METRE

        /** The error that may show, in dp. */
        private const val SEEN = 6.0

        /** Farther out than this zoom there is only the land. */
        private const val FROM = 2.1

        /** The bridge has its real size up to where a dp is this wide, and the map's from the other. */
        private const val REAL = 6 * METRE
        private const val LARGE = 30 * METRE
    }
}

/**
 * Which of the city's models are held, being read or no longer needed, for a renderer that keeps them on
 * the GPU. `BayShelf` on Apple has the same rules.
 */
internal class BayShelf(
    /** The triangles held at most, unless a picture needs more. */
    private val room: Int,
) {
    private class Held(
        val triangles: Int,
        var used: Int,
    )

    private val held = mutableMapOf<BayCity.Piece, Held>()
    private val reading = mutableSetOf<BayCity.Piece>()

    /** Damaged ones aren't asked for again. */
    private val bad = mutableSetOf<BayCity.Piece>()
    private var turn = 0

    fun holds(piece: BayCity.Piece) = piece in held

    /** Something is on its way. */
    val busy get() = reading.isNotEmpty()

    /** Takes note of what a picture uses. Returns what to read now, and what to let go: the longest unused first. */
    fun take(plan: BayCity.Plan): Pair<List<BayCity.Piece>, List<BayCity.Piece>> {
        turn++
        for (piece in plan.show + plan.keep) held[piece]?.used = turn
        val read = plan.load.filter { it !in reading && it !in bad }.take(maxOf(0, AT_ONCE - reading.size))
        reading += read
        var total = held.values.sumOf { it.triangles }
        val drop = mutableListOf<BayCity.Piece>()
        for ((piece, about) in held.entries.sortedBy { it.value.used }.map { it.key to it.value }) {
            if (total <= room || about.used == turn) break
            drop += piece
            held -= piece
            total -= about.triangles
        }
        return read to drop
    }

    /** A model has been read; null for one that can't be. */
    fun put(
        piece: BayCity.Piece,
        triangles: Int?,
    ) {
        reading -= piece
        if (triangles != null) held[piece] = Held(triangles, turn) else bad += piece
    }

    private companion object {
        /** How many are read at once. */
        const val AT_ONCE = 3
    }
}
