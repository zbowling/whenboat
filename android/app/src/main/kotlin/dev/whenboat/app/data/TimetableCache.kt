// Raw JSON on disk, exactly as the service sent it. Boards are always rebuilt
// locally from these files. Lives in filesDir/timetable/, which backup rules
// exclude (it is re-downloadable and dated).
//
// Day files and terminal catalogs are kept per schedule version
// (days/{version}/, catalogs/{version}.json), and load() reads only the
// manifest's version: a newer catalog downloaded by a sync that then failed
// is never paired with the older manifest and days.
//
// Writes go to a temporary file that is synced and then renamed, so a power
// loss leaves either the old file or the new one. A full or failing disk
// surfaces as an IOException from the put* calls; callers decide what that
// means (TimetableRepository keeps the previous data and reports it).
// Rules: docs/flows/timetable-data.md.
package dev.whenboat.app.data

import dev.whenboat.core.engine.instantOrNull
import dev.whenboat.core.model.DayFile
import dev.whenboat.core.model.Manifest
import dev.whenboat.core.model.RealtimeDoc
import dev.whenboat.core.model.TerminalCatalog
import kotlinx.serialization.Serializable
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.time.Instant

// One small function per kind of file (manifest, catalog, day, realtime, meta), so it outgrows detekt's count.
@Suppress("TooManyFunctions")
class TimetableCache(
    private val root: File,
) {
    private val days = File(root, "days")
    private val catalogs = File(root, "catalogs")

    /** Before catalogs were versioned: one unversioned file, read only when it matches the manifest. */
    private val legacyCatalog = File(root, "terminals.json")

    /** Bookkeeping next to the data. Never needed to answer. */
    @Serializable
    data class Meta(
        val lastSyncAt: Long? = null,
        val lastSyncError: String? = null,
        /** The bundled snapshot version this install last copied in (so a sync that replaced it isn't undone on the next start). */
        val bundleVersion: String? = null,
    )

    private fun file(name: String) = File(root, name)

    /** Writes [text] to [f] through a synced temporary file. Throws IOException (disk full, read-only, I/O error). */
    private fun write(
        f: File,
        text: String,
    ) {
        val dir = f.parentFile?.takeIf { it.isDirectory || it.mkdirs() } ?: throw IOException("can't create the directory for $f")
        val tmp = File(dir, f.name + ".tmp")
        try {
            FileOutputStream(tmp).use { out ->
                out.write(text.toByteArray(Charsets.UTF_8))
                out.fd.sync()
            }
            replace(tmp, f)
        } catch (e: IOException) {
            tmp.delete()
            throw e
        }
    }

    private fun replace(
        tmp: File,
        f: File,
    ) {
        if (!tmp.renameTo(f) && !(f.delete() && tmp.renameTo(f))) throw IOException("can't replace $f")
    }

    private fun read(f: File): String? = if (f.isFile) runCatching { f.readText() }.getOrNull() else null

    fun etag(name: String): String? = read(file("$name.etag"))?.takeIf { it.isNotBlank() }

    fun putManifest(
        body: String,
        etag: String?,
    ) = putDoc("manifest", body, etag)

    /** The terminal catalog for schedule [version], used only once the manifest of that version is committed. */
    fun putTerminals(
        version: String,
        body: String,
    ) = write(catalogFile(version), body)

    private fun catalogFile(version: String) = File(catalogs, "${safe(version)}.json")

    /** Whether [version]'s catalog is on disk (an unversioned one counts only when it is that version's). */
    fun hasTerminals(version: String): Boolean =
        catalogFile(version).isFile ||
            read(legacyCatalog)
                ?.let { runCatching { WireJson.decodeFromString(TerminalCatalog.serializer(), it) }.getOrNull() }
                ?.scheduleVersion == version

    fun putRealtime(
        body: String,
        etag: String?,
    ) = putDoc("realtime", body, etag)

    private fun putDoc(
        name: String,
        body: String,
        etag: String?,
    ) {
        write(file("$name.json"), body)
        if (etag != null) write(file("$name.etag"), etag) else file("$name.etag").delete()
    }

    /** Whether [manifest]'s file for [date] is on disk. One that can't be used is deleted, so it is downloaded again. */
    fun hasDay(
        manifest: Manifest,
        date: String,
    ) = decodeOrDrop(dayFile(manifest.schedule.version, date)) { usableDay(it, date, manifest) } != null

    fun putDay(
        version: String,
        date: String,
        body: String,
    ) = write(dayFile(version, date), body)

    private fun dayFile(
        version: String,
        date: String,
    ) = File(File(days, safe(version)), "$date.json")

    /** Keeps only [version]'s files (its catalog, and its days from [oldest] onward plus any dates in [keep]). */
    fun prune(
        version: String,
        oldest: String,
        keep: Set<String> = emptySet(),
    ) {
        catalogs.listFiles()?.filter { it.name != catalogFile(version).name }?.forEach { it.delete() }
        if (catalogFile(version).isFile) {
            legacyCatalog.delete()
            File(root, "terminals.etag").delete()
        }
        days.listFiles()?.forEach { dir ->
            if (dir.name != safe(version)) {
                dir.deleteRecursively()
            } else {
                dir.listFiles()?.filter { it.name.removeSuffix(".json").let { d -> d < oldest && d !in keep } }?.forEach { it.delete() }
            }
        }
    }

    fun meta(): Meta =
        read(file("meta.json"))?.let { runCatching { StoreJson.decodeFromString(Meta.serializer(), it) }.getOrNull() } ?: Meta()

    private fun putMeta(meta: Meta) = write(file("meta.json"), StoreJson.encodeToString(Meta.serializer(), meta))

    /** Records a sync attempt. Best effort: a status file never fails a sync or crashes the app. */
    fun recordSync(
        at: Instant,
        error: String?,
    ): Boolean {
        val previous = meta()
        val next =
            if (error ==
                null
            ) {
                previous.copy(lastSyncAt = at.toEpochMilli(), lastSyncError = null)
            } else {
                previous.copy(lastSyncError = error)
            }
        return runCatching { putMeta(next) }.isSuccess
    }

    /**
     * Records that the bundled [version] was copied in. [replacedService] means
     * it replaced the service's timetable (an app update with a newer bundle),
     * so the next visible start syncs again instead of trusting the old sync time.
     */
    fun recordBundle(
        version: String,
        replacedService: Boolean,
    ) {
        val previous = meta()
        putMeta(previous.copy(bundleVersion = version, lastSyncAt = if (replacedService) null else previous.lastSyncAt))
    }

    fun clear() {
        root.deleteRecursively()
    }

    /**
     * Everything on disk as one snapshot. Files that can't be read or used (a
     * torn write, a corrupt disk, a time that isn't one) are deleted, so the bundled snapshot or the next
     * sync puts them back instead of the app answering from a hole. A lost
     * day also clears the time of the last sync, so the app syncs when it
     * next opens.
     */
    fun load(): TimetableSnapshot {
        val manifest = decodeOrDrop(file("manifest.json")) { WireJson.decodeFromString(Manifest.serializer(), it) }
        val catalog = manifest?.let(::catalogFor)
        val realtime = decodeOrDrop(file("realtime.json")) { WireJson.decodeFromString(RealtimeDoc.serializer(), it) }
        val saved =
            manifest
                ?.let { m -> File(days, safe(m.schedule.version)).listFiles { f -> f.name.endsWith(".json") } }
                .orEmpty()
        val dayFiles =
            manifest
                ?.let { m ->
                    saved
                        .mapNotNull { f -> decodeOrDrop(f) { usableDay(it, f.name.removeSuffix(".json"), m) } }
                        .associateBy { it.date }
                }.orEmpty()
        if (dayFiles.size < saved.size) runCatching { putMeta(meta().copy(lastSyncAt = null)) }
        val meta = meta()
        return TimetableSnapshot(
            manifest = manifest,
            catalog = catalog,
            days = dayFiles,
            realtime = realtime?.takeIf { it.region == manifest?.region },
            lastSyncAt = meta.lastSyncAt?.let(Instant::ofEpochMilli),
            lastSyncError = meta.lastSyncError,
        )
    }

    /** The manifest's own catalog: its version's file, else an unversioned one of the same version; never another version's. */
    private fun catalogFor(manifest: Manifest): TerminalCatalog? {
        val version = manifest.schedule.version

        fun decode(f: File) =
            decodeOrDrop(f) { WireJson.decodeFromString(TerminalCatalog.serializer(), it) }
                ?.takeIf { it.scheduleVersion == version && it.region == manifest.region }
        return decode(catalogFile(version)) ?: decode(legacyCatalog)
    }

    private fun <T> decodeOrDrop(
        f: File,
        decode: (String) -> T,
    ): T? {
        val text = read(f) ?: return null
        return runCatching { decode(text) }.getOrNull() ?: run {
            f.delete()
            File(f.parentFile, f.name.removeSuffix(".json") + ".etag").delete()
            null
        }
    }

    private fun safe(version: String) = version.replace(Regex("[^A-Za-z0-9._-]"), "_")
}

/**
 * [body] as [manifest]'s file for [date], with every stop's times readable: the board relies on both. Null for any other
 * file. Checked when a file comes, before a sync keeps one it finds, and when it is read back.
 * Flow: docs/flows/timetable-data.md#sync-the-timetable
 */
internal fun usableDay(
    body: String,
    date: String,
    manifest: Manifest,
): DayFile? =
    runCatching { WireJson.decodeFromString(DayFile.serializer(), body) }
        .getOrNull()
        ?.takeIf { it.region == manifest.region && it.date == date && it.schedule.version == manifest.schedule.version }
        ?.takeIf { day -> day.trips.all { trip -> trip.stops.all { readable(it.arrival) && readable(it.departure) } } }

private fun readable(time: String?) = time == null || instantOrNull(time) != null
