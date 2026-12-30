package dev.whenboat.app.data

import android.content.Context
import android.net.ConnectivityManager
import kotlinx.serialization.Serializable
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.util.zip.Inflater
import java.util.zip.InflaterOutputStream

/** What every content pack has in common (docs/domain/content-packs.md). */
interface ContentPack {
    /** The higher of two replaces the other. */
    val revision: Int

    /** The pack's files by name. */
    val files: Map<String, PackFile>

    /** The files to fetch, by hash: the ones not [held]. */
    fun needed(held: Set<String>): List<PackFile> = files.values.distinctBy { it.sha256 }.filter { it.sha256 !in held }

    companion object {
        /** Whether a pack with this revision replaces the [current] one. */
        fun isNewer(
            offered: Int,
            current: Int,
        ) = offered > current
    }
}

/** One file of a pack, by the hash and size of its bytes. */
@Serializable
data class PackFile(
    val sha256: String,
    val bytes: Int,
) {
    fun matches(data: ByteArray) =
        data.size == bytes && MessageDigest.getInstance("SHA-256").digest(data).joinToString("") { "%02x".format(it) } == sha256

    companion object {
        private const val MAX_BYTES = 32 * 1024 * 1024
        private val HASH = Regex("[0-9a-f]{64}")
        private val NAME = Regex("[a-z0-9][a-z0-9-]*")

        fun valid(files: Map<String, PackFile>) =
            files.all { (name, file) -> NAME.matches(name) && HASH.matches(file.sha256) && file.bytes in 1..MAX_BYTES }
    }
}

/**
 * A pack on the device: the copy in the app, and a newer one downloaded from WhenBoat's API beside it
 * (docs/domain/content-packs.md). Whatever goes wrong with a download, the copy in use stays.
 */
class ContentStore<P : ContentPack>(
    /** The index's name in both folders: `bay.json`. */
    private val index: String,
    /** Where the index is published, under `/v1/content/`. */
    private val address: String,
    /** The pack an index describes, or null when any of it is wrong. */
    private val read: (String) -> P?,
    /** The app's own copy: the index, or a file of the pack, by name; null when it isn't there. */
    private val bundled: (String) -> ByteArray?,
    /** The folder downloads are kept in. */
    private val saved: File,
) {
    /** The newer of the two copies that [open] can use; null when even the app's can't be read. */
    fun <T> load(open: (P, (PackFile) -> ByteArray?) -> T?): T? {
        val shipped = shipped()
        val newer = downloaded()?.takeIf { ContentPack.isNewer(it.revision, shipped?.revision ?: 0) }
        return newer?.let { open(it) { file -> bytes(file, shipped) } } ?: shipped?.let { open(it) { file -> bytes(file, it) } }
    }

    /** The bytes of a pack's files, for as long as it is in use. */
    fun reader(): (PackFile) -> ByteArray? = shipped().let { shipped -> { file -> bytes(file, shipped) } }

    /** A [pack] that [load] gave, opened again. */
    fun <T> reopen(
        pack: P,
        open: (P, (PackFile) -> ByteArray?) -> T?,
    ): T? {
        val shipped = shipped()
        return open(pack) { bytes(it, shipped) }
    }

    /**
     * Downloads the published pack when it is newer than [current] and [usable], for the next [load]. [fetch]
     * gives the body of a 200, or null. Returns whether it did.
     */
    suspend fun update(
        current: P,
        fetch: suspend (String) -> ByteArray?,
        usable: (P, (PackFile) -> ByteArray?) -> Boolean,
    ): Boolean {
        val body = fetch("/v1/content/$address")
        val pack = pack(body)?.takeIf { ContentPack.isNewer(it.revision, maxOf(current.revision, whole()?.revision ?: 0)) }
        if (body == null || pack == null) return false
        val shipped = shipped()
        val held = pack.files.values.filter { bytes(it, shipped) != null }
        return try {
            val whole =
                pack.needed(held.map { it.sha256 }.toSet()).all { file ->
                    val bytes = fetch("/v1/content/files/${file.sha256}.deflate")?.let { inflate(it, file.bytes) }
                    (bytes != null && file.matches(bytes)).also { if (it) write(file.sha256, bytes!!) }
                }
            // The index goes last, once every file is what it should be.
            // Another download may have kept a newer pack meanwhile.
            synchronized(COMMIT) {
                (whole && usable(pack) { bytes(it, shipped) } && (downloaded()?.revision ?: 0) <= pack.revision).also {
                    if (it) {
                        write(index, body)
                        prune(listOf(pack, current))
                    }
                }
            }
        } catch (_: IOException) {
            false
        }
    }

    private fun shipped() = pack(bundled(index))

    private fun downloaded() = pack(file(index))

    /** The downloaded pack, with all its files. */
    private fun whole(): P? {
        val shipped = shipped()
        return downloaded()?.takeIf { pack -> pack.files.values.all { bytes(it, shipped) != null } }
    }

    private fun pack(index: ByteArray?) = index?.let { read(it.decodeToString()) }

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
        file: PackFile,
        shipped: P?,
    ): ByteArray? {
        val name =
            shipped
                ?.files
                ?.entries
                ?.firstOrNull { it.value == file }
                ?.key
        return if (name != null) bundled(name) else file(file.sha256)?.takeIf(file::matches)
    }

    /** The copy in use keeps its files until it is replaced: the app may read them again before it starts anew. */
    private fun prune(packs: List<P>) {
        val keep = packs.flatMap { pack -> pack.files.values.map { it.sha256 } } + index
        saved
            .listFiles()
            .orEmpty()
            .filter { it.name !in keep }
            .forEach { it.delete() }
    }
}

/** One download at a time replaces an index and removes the files it no longer needs. */
private val COMMIT = Any()

/** Raw DEFLATE; null when it isn't, or gives more than [size] bytes. */
fun inflate(
    bytes: ByteArray,
    size: Int = Int.MAX_VALUE,
): ByteArray? {
    val inflater = Inflater(true)
    val out =
        object : ByteArrayOutputStream() {
            override fun write(
                b: ByteArray,
                off: Int,
                len: Int,
            ) {
                if (len > size - count) throw IOException("longer than it should be")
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

/** A file of the app's assets, or null when it isn't there. */
fun Context.asset(path: String): ByteArray? =
    try {
        assets.open(path).use { it.readBytes() }
    } catch (_: IOException) {
        null
    }

/** Data Saver is on and the network counts every byte: no pack is downloaded. */
fun Context.savingData(): Boolean {
    val network = getSystemService(ConnectivityManager::class.java) ?: return false
    return network.isActiveNetworkMetered && network.restrictBackgroundStatus == ConnectivityManager.RESTRICT_BACKGROUND_STATUS_ENABLED
}
