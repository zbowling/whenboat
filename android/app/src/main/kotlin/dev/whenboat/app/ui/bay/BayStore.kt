package dev.whenboat.app.ui.bay

import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.util.zip.Inflater
import java.util.zip.InflaterOutputStream

/** A pack with its models read. */
internal class BayModels(
    val pack: BayPack,
    val land: List<BayMesh>,
    val fleet: Map<String, BayMesh>,
)

/**
 * The Bay pack on the device: the copy in the app, and a newer one downloaded from WhenBoat's API
 * beside it (docs/domain/content-packs.md). Whatever goes wrong with a download, the copy in use stays.
 */
internal class BayStore(
    /** A file of the app's own copy, by name (`bay.json`, `ferry.glb`); null when it isn't there. */
    private val bundled: (String) -> ByteArray?,
    /** The folder downloads are kept in. */
    private val saved: File,
) {
    /**
     * The newer of the two copies that is whole; null when even the app's can't be read.
     *
     * Flow: docs/flows/live-boats.md#use-the-newest-3d-models
     */
    fun load(): BayModels? {
        val shipped = shipped()
        val newer = pack(file(INDEX))?.takeIf { BayPack.isNewer(it.revision, shipped?.revision ?: 0) }
        return newer?.let { models(it, shipped) } ?: shipped?.let { models(it, it) }
    }

    /**
     * Downloads the published pack when it is newer than [current], for the next [load]. [fetch] gives the
     * body of a 200, or null. Returns whether it did.
     *
     * Flow: docs/flows/live-boats.md#check-for-newer-3d-models
     */
    suspend fun update(
        current: BayPack,
        fetch: suspend (String) -> ByteArray?,
    ): Boolean {
        val index = fetch("/v1/content/bay/${BayPack.FORMAT}.json")
        val pack = pack(index)?.takeIf { BayPack.isNewer(it.revision, current.revision) }
        if (index == null || pack == null) return false
        val shipped = shipped()
        val held = pack.files.values.filter { bytes(it, shipped) != null }
        return try {
            val whole =
                pack.needed(held.map { it.sha256 }.toSet()).all { file ->
                    val bytes = fetch("/v1/content/files/${file.sha256}.deflate")?.let { inflate(it, file.bytes) }
                    (bytes != null && matches(bytes, file)).also { if (it) write("${file.sha256}.glb", bytes!!) }
                }
            // The index goes last, once every file reads as the model it should be.
            // Another download may have kept a newer pack meanwhile.
            (whole && models(pack, shipped) != null && (pack(file(INDEX))?.revision ?: 0) <= pack.revision).also {
                if (it) {
                    write(INDEX, index)
                    prune(pack)
                }
            }
        } catch (_: IOException) {
            false
        }
    }

    private fun shipped() = pack(bundled(INDEX))

    private fun pack(index: ByteArray?) = index?.let { BayPack.read(it.decodeToString()) }

    private fun file(name: String): ByteArray? =
        try {
            File(saved, name).takeIf { it.isFile }?.readBytes()
        } catch (_: IOException) {
            null
        }

    /** Whole or not at all: a file is renamed into place once it is written. */
    private fun write(
        name: String,
        bytes: ByteArray,
    ) {
        saved.mkdirs()
        val part = File(saved, "$name.part")
        part.writeBytes(bytes)
        if (!part.renameTo(File(saved, name))) throw IOException("can't keep $name")
    }

    /** A file's bytes: the app's own when it has them, else a download that is still whole. */
    private fun bytes(
        file: BayPack.ModelFile,
        shipped: BayPack?,
    ): ByteArray? {
        val name =
            shipped
                ?.files
                ?.entries
                ?.firstOrNull { it.value == file }
                ?.key
        return if (name != null) bundled("$name.glb") else file("${file.sha256}.glb")?.takeIf { matches(it, file) }
    }

    private fun matches(
        bytes: ByteArray,
        file: BayPack.ModelFile,
    ) = bytes.size == file.bytes &&
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) } == file.sha256

    /** Every model of a pack, or null when one is missing or isn't what its name says. */
    private fun models(
        pack: BayPack,
        shipped: BayPack?,
    ): BayModels? {
        val read = pack.files.mapValues { (_, file) -> bytes(file, shipped)?.let(BayMesh::read) ?: return null }
        val land = read.getValue(pack.land)
        val fleet = read - pack.land
        val right = land.any { it.name == pack.land } && fleet.all { (name, meshes) -> meshes.map { it.name } == listOf(name) }
        return if (right) BayModels(pack, land, fleet.mapValues { it.value.single() }) else null
    }

    private fun prune(pack: BayPack) {
        val keep = pack.files.values.map { "${it.sha256}.glb" } + INDEX
        saved
            .listFiles()
            .orEmpty()
            .filter { it.name !in keep }
            .forEach { it.delete() }
    }

    companion object {
        const val INDEX = "bay.json"

        /** Raw DEFLATE; null when it isn't, or gives more than [size] bytes. */
        private fun inflate(
            bytes: ByteArray,
            size: Int,
        ): ByteArray? {
            val inflater = Inflater(true)
            val out =
                object : ByteArrayOutputStream(size) {
                    override fun write(
                        b: ByteArray,
                        off: Int,
                        len: Int,
                    ) {
                        if (count + len > size) throw IOException("longer than it should be")
                        super.write(b, off, len)
                    }
                }
            return try {
                InflaterOutputStream(out, inflater).use { it.write(bytes) }
                out.toByteArray()
            } catch (_: IOException) {
                null
            } finally {
                inflater.end()
            }
        }
    }
}
