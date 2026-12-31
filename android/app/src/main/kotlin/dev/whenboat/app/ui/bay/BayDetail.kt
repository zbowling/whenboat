package dev.whenboat.app.ui.bay

import dev.whenboat.app.data.PackFile
import dev.whenboat.app.data.inflate
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException

/**
 * The finer models of the city that the app doesn't come with, in files of one block of about 3 km each
 * (docs/domain/content-packs.md). One is downloaded when the map comes close to it and kept for the next
 * time, the longest unused let go. The request names the file and nothing else. `BayDetail` on Apple has
 * the same rules. For one thread, but for [read].
 */
internal class BayDetail(
    /** Where the files are kept. */
    private val folder: File,
    /** Outlives the map, on its thread. */
    private val scope: CoroutineScope,
    /** A steady clock, in milliseconds. */
    private val clock: () -> Long,
    /** How many bytes are kept. */
    private val limit: Long = LIMIT,
    private val disk: CoroutineDispatcher = Dispatchers.IO,
    /** The body of a 200, or null. */
    private val fetch: suspend (String) -> ByteArray?,
) {
    /** Something has arrived that the last picture could have used. */
    var onArrival: () -> Unit = {}

    private var held = names()
    private var wanted = emptyList<PackFile>()
    private var busy = false
    private var again = Long.MIN_VALUE

    /** Whether a [file] is on the device. */
    fun has(file: PackFile) = file.sha256 in held

    /**
     * The [files] a picture could use, the most needed first. One is downloaded at a time,
     * so a view that moves on doesn't leave a line of them behind.
     *
     * Flow: docs/flows/live-boats.md#download-the-near-models-of-what-is-close
     */
    fun want(files: List<PackFile>) {
        wanted = files.filterNot(::has)
        next()
    }

    /** A [file] couldn't be read after all: the system may have emptied the folder. */
    fun lost(file: PackFile) {
        File(folder, file.sha256).delete()
        held = held - file.sha256
        again = clock() + REST
    }

    private fun next() {
        val file = wanted.firstOrNull()
        if (busy || file == null || clock() < again) return
        busy = true
        scope.launch {
            val kept = withContext(disk) { download(file) }
            busy = false
            if (kept != null) {
                held = kept
                onArrival()
            } else {
                again = clock() + REST
            }
            wanted = wanted.filterNot(::has)
            next()
        }
    }

    /** Keeps a [file] once it is what it should be. Returns the names of all that are kept then, or null. */
    private suspend fun download(file: PackFile): Set<String>? {
        val bytes = fetch("/v1/content/files/${file.sha256}.deflate")?.let { inflate(it, file.bytes) }?.takeIf(file::matches)
        return try {
            bytes?.let {
                folder.mkdirs()
                // Whole or not at all: it is renamed into place once it is written.
                val part = File(folder, "${file.sha256}.part")
                part.writeBytes(it)
                if (!part.renameTo(File(folder, file.sha256))) throw IOException("can't keep ${file.sha256}")
                trim(file.sha256)
                names()
            }
        } catch (_: IOException) {
            null
        }
    }

    /** Lets the longest unused go until the rest fit; [new] stays. */
    private fun trim(new: String) {
        val files = folder.listFiles().orEmpty().sortedBy { it.lastModified() }
        var total = files.sumOf { it.length() }
        for (file in files.filter { it.name != new }) {
            if (total <= limit) break
            total -= file.length()
            file.delete()
        }
    }

    private fun names() = folder.list().orEmpty().toSet()

    /** The bytes of a file, which counts as a use of it; null when it isn't there. */
    fun read(about: PackFile): ByteArray? {
        val file = File(folder, about.sha256)
        return try {
            // The system's clock, which wrote the other files' times: [trim] compares them.
            file.readBytes().takeIf { it.size == about.bytes }?.also { file.setLastModified(System.currentTimeMillis()) }
        } catch (_: IOException) {
            null
        }
    }

    private companion object {
        const val LIMIT = 128L * 1024 * 1024

        /** The wait after a download that failed, in milliseconds. */
        const val REST = 60_000L
    }
}
