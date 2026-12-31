package dev.whenboat.app.ui.bay

import dev.whenboat.app.data.ContentStore
import dev.whenboat.app.data.PackFile
import java.io.File

/** A pack with its models read. They take tens of megabytes, so only [kept] outlasts their way to the GPU. */
internal class BayModels(
    val land: List<BayMesh>,
    val fleet: Map<String, BayMesh>,
    val kept: BayKept,
) {
    val pack get() = kept.pack
}

/** What the map holds on to of a pack: none of its models, and the ways to read them. */
internal class BayKept(
    val pack: BayPack,
    /** How high the land is. */
    val ground: BayGround,
    /** Reads one model of the city. */
    val piece: (BayCity.Piece) -> BayMesh? = { null },
    /** Reads the land again, a part at a time. */
    val land: () -> Sequence<BayMesh> = { emptySequence() },
    /** Downloads the near models that the app doesn't come with. */
    val detail: BayDetail? = null,
)

/** The Bay pack on the device ([ContentStore]), read as models. */
internal class BayStore(
    /** A file of the app's own copy, by name (`bay.json`, `ferry.glb`, `bay.bin`); null when it isn't there. */
    bundled: (String) -> ByteArray?,
    /** The folder downloads are kept in. */
    saved: File,
    private val detail: BayDetail? = null,
) {
    private val store =
        ContentStore(
            index = INDEX,
            address = "bay/${BayPack.FORMAT}.json",
            read = BayPack::read,
            // A boat's model is a glTF file, and the land and the city are packed.
            bundled = { name -> if (name == INDEX) bundled(name) else bundled("$name.glb") ?: bundled("$name.bin") },
            saved = saved,
        )

    /**
     * The newer of the two copies that is whole; null when even the app's can't be read.
     *
     * Flow: docs/flows/live-boats.md#use-the-newest-3d-models
     */
    fun load(): BayModels? = store.load(::models)

    /**
     * Downloads the published pack when it is newer than [current], for the next [load]. [fetch] gives the
     * body of a 200, or null. Returns whether it did.
     *
     * Flow: docs/flows/live-boats.md#check-for-newer-3d-models
     */
    suspend fun update(
        current: BayPack,
        fetch: suspend (String) -> ByteArray?,
    ): Boolean = store.update(current, fetch) { pack, bytes -> models(pack, bytes) != null }

    /** Every model of a pack, or null when one is missing or isn't what its name says. */
    private fun models(
        pack: BayPack,
        bytes: (PackFile) -> ByteArray?,
    ): BayModels? {
        val blocks = pack.city?.let { city -> city.blocks.map { it.file }.toSet() + BayCity.BRIDGE }.orEmpty()
        val (city, whole) = pack.files.entries.partition { it.key in blocks }
        val right = city.all { (name, file) -> bytes(file)?.let(BayPieces::read)?.let { pack.city?.fits(it, name) } == true }
        val read = whole.associate { (name, file) -> name to (bytes(file)?.let { meshes(pack, name, it) } ?: return null) }
        val land = read.getValue(pack.land)
        val fleet = read - pack.land
        val named = land.any { it.name == pack.land } && fleet.all { (name, meshes) -> meshes.map { it.name } == listOf(name) }
        return if (right && named) BayModels(land, fleet.mapValues { it.value.single() }, kept(pack, land)) else null
    }

    private fun kept(
        pack: BayPack,
        land: List<BayMesh>,
    ) = BayKept(
        pack,
        BayGround(land.filter { it.name == pack.land || it.name.startsWith("${pack.land} ") }),
        piece(pack),
        again(pack),
        detail,
    )

    private fun meshes(
        pack: BayPack,
        name: String,
        bytes: ByteArray,
    ): List<BayMesh>? {
        val parts = pack.city?.land?.takeIf { name == pack.land } ?: return BayMesh.read(bytes)
        return parts(parts, bytes)?.toList()?.takeIf { it.size == parts.size }
    }

    /** The land's parts, each read as it is asked for. A damaged one is left out. */
    private fun parts(
        parts: List<BayCity.Part>,
        bytes: ByteArray,
    ): Sequence<BayMesh>? =
        BayPieces.read(bytes)?.takeIf { it.count == parts.size }?.let { file ->
            parts.asSequence().mapIndexedNotNull { n, part -> file.mesh(n, part.name) }
        }

    private fun again(pack: BayPack): () -> Sequence<BayMesh> =
        {
            val bytes = store.reader()(pack.files.getValue(pack.land))
            val parts = pack.city?.land
            bytes?.let { if (parts == null) BayMesh.read(it)?.asSequence() else parts(parts, it) }.orEmpty()
        }

    /** Reads the city's models, which stay in their files until they are needed. */
    private fun piece(pack: BayPack): (BayCity.Piece) -> BayMesh? {
        val bytes by lazy { store.reader() }
        // The next tile is often in the same block.
        val last = LinkedHashMap<Pair<String, Int?>, BayPieces>()

        fun open(
            file: String,
            detail: Int?,
            more: PackFile?,
        ): BayPieces? {
            val key = file to detail
            return synchronized(last) { last[key] }
                ?: (if (more == null) pack.files[file]?.let(bytes) else this.detail?.read(more))?.let(BayPieces::read)?.also {
                    synchronized(last) {
                        if (last.size == OPEN) last -= last.keys.first()
                        last[key] = it
                    }
                }
        }
        return { piece ->
            val mesh = open(piece.file, piece.detail, pack.city?.detail(piece))?.mesh(piece.part, "${piece.file}-${piece.part}")
            val fronts = mesh?.let { pack.city?.fronts(piece) }
            // Read apart from the kept ones: a file of them is small. Without them the walls are plain.
            val walls =
                fronts?.let { (file, part) ->
                    (
                        if (file ==
                            null
                        ) {
                            open(piece.file, null, null)
                        } else {
                            detail?.read(file)?.let(BayPieces::read)
                        }
                    )?.part(part)
                }
            walls?.let { BayWalls.on(mesh, it) } ?: mesh
        }
    }

    private companion object {
        const val INDEX = "bay.json"

        /** Files of the city kept open. */
        const val OPEN = 4
    }
}
