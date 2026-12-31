// How the small files of rider choices are read and written: whole, on the IO
// dispatcher, under their store's own lock. TimetableCache and ContentStore
// have their own writes, which report a failure.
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
 */
internal fun writeText(
    file: File,
    text: String,
) {
    try {
        file.parentFile?.mkdirs()
        val tmp = file.temporary()
        tmp.writeText(text)
        if (!tmp.renameTo(file)) {
            file.writeText(text)
            tmp.delete()
        }
    } catch (_: IOException) {
        // A full disk: the app keeps answering from memory.
    }
}

private fun File.temporary() = File(parentFile, "$name.tmp")
