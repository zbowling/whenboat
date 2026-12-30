package dev.whenboat.app.ui.bay

import dev.whenboat.app.data.ContentStore
import dev.whenboat.app.data.PackFile
import java.io.File

/** A pack with its models read. */
internal class BayModels(
    val pack: BayPack,
    val land: List<BayMesh>,
    val fleet: Map<String, BayMesh>,
) {
    /** How high the land is. */
    val ground = land.firstOrNull { it.name == pack.land }?.let(::BayGround)
}

/** The Bay pack on the device ([ContentStore]), read as models. */
internal class BayStore(
    /** A file of the app's own copy, by name (`bay.json`, `ferry.glb`); null when it isn't there. */
    bundled: (String) -> ByteArray?,
    /** The folder downloads are kept in. */
    saved: File,
) {
    private val store =
        ContentStore(
            index = INDEX,
            address = "bay/${BayPack.FORMAT}.json",
            read = BayPack::read,
            bundled = { bundled(if (it == INDEX) it else "$it.glb") },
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
        val read = pack.files.mapValues { (_, file) -> bytes(file)?.let(BayMesh::read) ?: return null }
        val land = read.getValue(pack.land)
        val fleet = read - pack.land
        val right = land.any { it.name == pack.land } && fleet.all { (name, meshes) -> meshes.map { it.name } == listOf(name) }
        return if (right) BayModels(pack, land, fleet.mapValues { it.value.single() }) else null
    }

    private companion object {
        const val INDEX = "bay.json"
    }
}
