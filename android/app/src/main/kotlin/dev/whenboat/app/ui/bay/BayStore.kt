package dev.whenboat.app.ui.bay

import dev.whenboat.app.data.ContentStore
import dev.whenboat.app.data.PackFile
import java.io.File

/** A pack with its models read. */
internal class BayModels(
    val pack: BayPack,
    val land: List<BayMesh>,
    val fleet: Map<String, BayMesh>,
    /** Reads one model of the city. */
    val piece: (BayCity.Piece) -> BayMesh? = { null },
) {
    /** How high the land is. */
    val ground = BayGround(land.filter { it.name == pack.land || it.name.startsWith("${pack.land} ") })
}

/** The Bay pack on the device ([ContentStore]), read as models. */
internal class BayStore(
    /** A file of the app's own copy, by name (`bay.json`, `ferry.glb`, `bay.bin`); null when it isn't there. */
    bundled: (String) -> ByteArray?,
    /** The folder downloads are kept in. */
    saved: File,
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
        return if (right && named) BayModels(pack, land, fleet.mapValues { it.value.single() }, piece(pack)) else null
    }

    private fun meshes(
        pack: BayPack,
        name: String,
        bytes: ByteArray,
    ): List<BayMesh>? {
        val parts = pack.city?.land?.takeIf { name == pack.land } ?: return BayMesh.read(bytes)
        val pieces = BayPieces.read(bytes)?.takeIf { it.count == parts.size }
        return pieces?.let { parts.mapIndexedNotNull { n, part -> it.mesh(n, part.name) } }?.takeIf { it.size == parts.size }
    }

    /** Reads the city's models, which stay in their files until they are needed. */
    private fun piece(pack: BayPack): (BayCity.Piece) -> BayMesh? {
        val bytes by lazy { store.reader() }
        // The next tile is often in the same block.
        val last = LinkedHashMap<String, BayPieces>()
        return { (file, part) ->
            val pieces =
                synchronized(last) { last[file] }
                    ?: pack.files[file]?.let(bytes)?.let(BayPieces::read)?.also {
                        synchronized(last) {
                            if (last.size == OPEN) last -= last.keys.first()
                            last[file] = it
                        }
                    }
            pieces?.mesh(part, "$file-$part")
        }
    }

    private companion object {
        const val INDEX = "bay.json"

        /** Files of the city kept open. */
        const val OPEN = 4
    }
}
