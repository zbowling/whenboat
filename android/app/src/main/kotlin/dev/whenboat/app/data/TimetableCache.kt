// Raw JSON on disk, exactly as the service sent it. Boards are always rebuilt
// locally from these files. Lives in filesDir/timetable/, which backup rules
// exclude (it is re-downloadable and dated).
package dev.whenboat.app.data

import dev.whenboat.core.model.DayFile
import dev.whenboat.core.model.Manifest
import dev.whenboat.core.model.RealtimeDoc
import dev.whenboat.core.model.TerminalCatalog
import kotlinx.serialization.Serializable
import java.io.File
import java.time.Instant

class TimetableCache(
    private val root: File,
) {
    private val days = File(root, "days")

    @Serializable
    private data class Meta(
        val lastSyncAt: Long? = null,
        val lastSyncError: String? = null,
    )

    private fun file(name: String) = File(root, name)

    private fun write(
        f: File,
        text: String,
    ) {
        f.parentFile?.mkdirs()
        val tmp = File(f.parentFile, f.name + ".tmp")
        tmp.writeText(text)
        if (!tmp.renameTo(f)) {
            f.delete()
            tmp.renameTo(f)
        }
    }

    private fun read(f: File): String? = if (f.isFile) f.readText() else null

    fun etag(name: String): String? = read(file("$name.etag"))?.takeIf { it.isNotBlank() }

    fun putManifest(
        body: String,
        etag: String?,
    ) = putDoc("manifest", body, etag)

    fun putTerminals(
        body: String,
        etag: String?,
    ) = putDoc("terminals", body, etag)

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

    fun hasDay(
        version: String,
        date: String,
    ) = File(File(days, safe(version)), "$date.json").isFile

    fun putDay(
        version: String,
        date: String,
        body: String,
    ) = write(File(File(days, safe(version)), "$date.json"), body)

    /** Keeps only [version]'s files from [oldest] onward. */
    fun prune(
        version: String,
        oldest: String,
    ) {
        days.listFiles()?.forEach { dir ->
            if (dir.name != safe(version)) {
                dir.deleteRecursively()
            } else {
                dir.listFiles()?.filter { it.name.removeSuffix(".json") < oldest }?.forEach { it.delete() }
            }
        }
    }

    fun recordSync(
        at: Instant,
        error: String?,
    ) {
        val previous = runCatching { StoreJson.decodeFromString(Meta.serializer(), read(file("meta.json"))!!) }.getOrNull()
        val meta = if (error == null) Meta(at.toEpochMilli(), null) else Meta(previous?.lastSyncAt, error)
        write(file("meta.json"), StoreJson.encodeToString(Meta.serializer(), meta))
    }

    fun clear() {
        root.deleteRecursively()
    }

    fun load(): TimetableSnapshot {
        val manifest = read(file("manifest.json"))?.let { runCatching { WireJson.decodeFromString(Manifest.serializer(), it) }.getOrNull() }
        val catalog =
            read(
                file("terminals.json"),
            )?.let { runCatching { WireJson.decodeFromString(TerminalCatalog.serializer(), it) }.getOrNull() }
        val realtime =
            read(
                file("realtime.json"),
            )?.let { runCatching { WireJson.decodeFromString(RealtimeDoc.serializer(), it) }.getOrNull() }
        val meta = read(file("meta.json"))?.let { runCatching { StoreJson.decodeFromString(Meta.serializer(), it) }.getOrNull() }
        val dayFiles =
            manifest
                ?.let { m ->
                    File(days, safe(m.schedule.version))
                        .listFiles { f -> f.name.endsWith(".json") }
                        .orEmpty()
                        .mapNotNull { f -> runCatching { WireJson.decodeFromString(DayFile.serializer(), f.readText()) }.getOrNull() }
                        .filter { it.region == m.region }
                        .associateBy { it.date }
                }.orEmpty()
        return TimetableSnapshot(
            manifest = manifest,
            catalog = catalog,
            days = dayFiles,
            realtime = realtime?.takeIf { it.region == manifest?.region },
            lastSyncAt = meta?.lastSyncAt?.let(Instant::ofEpochMilli),
            lastSyncError = meta?.lastSyncError,
        )
    }

    private fun safe(version: String) = version.replace(Regex("[^A-Za-z0-9._-]"), "_")
}
