// How the small files of rider choices are read and written: whole, on the IO
// dispatcher, under their store's own lock. TimetableCache and ContentStore
// have their own writes, which report a failure.
// Rules: docs/platforms/android.md.
package dev.whenboat.app.data

import kotlinx.serialization.SerializationException
import java.io.File
import java.io.IOException

/**
 * [file] decoded, or null when it is missing or can't be read. Deletes the
 * temporary file a cut-off save left: a Reset would miss what is in it.
 */
internal fun <T> readJson(
    file: File,
    decode: (String) -> T,
): T? =
    try {
        file.temporary().delete()
        if (file.exists()) decode(file.readText()) else null
    } catch (_: IOException) {
        null
    } catch (_: SerializationException) {
        null
    } catch (_: IllegalArgumentException) {
        null
    }

/**
 * Replaces [file] with [text], through a temporary file, so a process that
 * ends meanwhile leaves the old file or the new one, never half of either.
 * On a full disk the old file stays and the app answers from memory, unless
 * [erases]: the old file holds what the rider deleted, so [text] is written
 * over it, which needs no more room, or the file goes.
 */
internal fun writeText(
    file: File,
    text: String,
    erases: Boolean = false,
) {
    val tmp = file.temporary()
    try {
        file.parentFile?.mkdirs()
        tmp.writeText(text)
        if (!tmp.renameTo(file)) {
            file.writeText(text)
            tmp.delete()
        }
    } catch (_: IOException) {
        tmp.delete()
        if (erases) writeOver(file, text)
    }
}

private fun writeOver(
    file: File,
    text: String,
) {
    try {
        file.writeText(text)
    } catch (_: IOException) {
        file.delete()
    }
}

private fun File.temporary() = File(parentFile, "$name.tmp")
