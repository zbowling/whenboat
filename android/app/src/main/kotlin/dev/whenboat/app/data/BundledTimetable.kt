// The timetable snapshot bundled in the APK, so the app answers before it has
// ever reached the service. Built by service/tools/bundle-snapshot.ts into
// assets/timetable/{region}-snapshot.deflate (raw DEFLATE, RFC 1951, no zlib or
// gzip header) of UTF-8 JSON {apiVersion, region, generatedAt, manifest,
// terminals, days}, where `days` maps each date onto the API's DayFile. The
// manifest and catalog are exactly what /v1 serves for that version, so the
// cache treats them like downloaded files.
//
// The document is ~7 MB inflated, so it is streamed: only the manifest, the
// catalog and the few day files the cache keeps are ever held in memory, and
// reading stops right after the manifest when nothing is needed.
package dev.whenboat.app.data

import android.content.Context
import android.util.JsonReader
import android.util.JsonToken
import android.util.JsonWriter
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.DayFile
import dev.whenboat.core.model.Manifest
import dev.whenboat.core.model.TerminalCatalog
import java.io.ByteArrayInputStream
import java.io.InputStream
import java.io.InputStreamReader
import java.io.SequenceInputStream
import java.io.StringWriter
import java.util.zip.Inflater
import java.util.zip.InflaterInputStream

const val BUNDLE_API_VERSION = 1

/** What a bundle holds that the cache needs, as raw JSON. */
class BundleContents(
    val manifest: Manifest,
    val manifestJson: String,
    /** Null when the reader stopped before the catalog. */
    val terminalsJson: String?,
    /** Date → raw DayFile JSON, only for the dates that were asked for. */
    val days: Map<String, String>,
) {
    /** The same data held in memory, for when the cache can't be written (a full disk). */
    fun toSnapshot(): TimetableSnapshot =
        TimetableSnapshot(
            manifest = manifest,
            catalog = terminalsJson?.let { runCatching { WireJson.decodeFromString(TerminalCatalog.serializer(), it) }.getOrNull() },
            days =
                days.values
                    .mapNotNull { runCatching { WireJson.decodeFromString(DayFile.serializer(), it) }.getOrNull() }
                    .filter { it.region == manifest.region }
                    .associateBy { it.date },
        )
}

/** How a bundle relates to what the cache already has. */
enum class BundleAction {
    /** Nothing cached, or the bundle is a newer schedule version the service hasn't already replaced: install it. */
    Install,

    /** Same version: copy over days the cache is missing (a phone that stayed offline rolls forward). */
    TopUp,

    /** The cache holds a newer version from the service, or the service already replaced this bundle once: leave it alone. */
    Keep,
}

/**
 * [installedBundle] is the bundle version this install copied in earlier. When
 * the cache now holds another version, a sync replaced it: the service is
 * authoritative (a rollback, or ingest that lags the APK), so the same bundle
 * is never installed over it again. Only a different bundle (an app update)
 * that is newer than the cache is.
 * Flow: docs/flows/timetable-data.md#start-from-the-bundled-copy
 */
fun bundleAction(
    cached: Manifest?,
    bundled: Manifest,
    installedBundle: String? = null,
): BundleAction {
    fun Manifest.published() = schedule.publishedAt?.let { runCatching { parseInstant(it) }.getOrNull() }
    val bundledAt = bundled.published()
    val cachedAt = cached?.published()
    return when {
        cached == null || cached.region != bundled.region -> BundleAction.Install
        cached.schedule.version == bundled.schedule.version -> BundleAction.TopUp
        installedBundle == bundled.schedule.version -> BundleAction.Keep
        bundledAt != null && (cachedAt == null || bundledAt > cachedAt) -> BundleAction.Install
        else -> BundleAction.Keep
    }
}

class BundledTimetable(
    private val region: String,
    private val open: () -> InputStream?,
) {
    /**
     * Streams the bundle. After the manifest, [select] picks the dates to keep;
     * returning null stops reading there and makes [read] return null. Also null
     * when there is no bundle or it is for another region or format version.
     */
    fun read(select: (Manifest) -> Set<String>?): BundleContents? {
        val source = runCatching { open() }.getOrNull() ?: return null
        // Inflater(nowrap = true) may need one extra byte after the stream ends (see its javadoc).
        val padded = SequenceInputStream(source, ByteArrayInputStream(byteArrayOf(0)))
        return JsonReader(InputStreamReader(InflaterInputStream(padded, Inflater(true)), Charsets.UTF_8)).use { r ->
            // Any mismatch or a null from [select] throws, and the bundle is then not used.
            runCatching { Parse(r, select).run() }.getOrNull()
        }
    }

    /** One pass over the document's top-level fields. */
    private inner class Parse(
        private val r: JsonReader,
        private val select: (Manifest) -> Set<String>?,
    ) {
        private var manifest: Manifest? = null
        private var manifestJson: String? = null
        private var terminalsJson: String? = null
        private var wanted: Set<String> = emptySet()
        private val days = linkedMapOf<String, String>()

        /** Every wanted day is in hand; the rest of the document (later days) is never inflated. */
        private var done = false

        fun run(): BundleContents {
            r.beginObject()
            while (!done && r.hasNext()) field(r.nextName())
            if (!done) r.endObject()
            return BundleContents(checkNotNull(manifest), checkNotNull(manifestJson), terminalsJson, days)
        }

        private fun field(name: String) {
            when (name) {
                "apiVersion" -> require(r.nextInt() == BUNDLE_API_VERSION) { "bundle format" }
                "region" -> require(r.nextString() == region) { "bundle region" }
                "manifest" -> manifest(copy(r))
                "terminals" -> terminalsJson = copy(r)
                "days" -> readDays()
                else -> r.skipValue()
            }
        }

        private fun manifest(raw: String) {
            val m = WireJson.decodeFromString(Manifest.serializer(), raw)
            require(m.region == region) { "manifest region" }
            manifest = m
            manifestJson = raw
            wanted = checkNotNull(select(m)) { "nothing to install" }
        }

        /** Days are in date order, so reading stops after the last wanted one once the catalog is in hand. */
        private fun readDays() {
            val last = wanted.maxOrNull()
            r.beginObject()
            while (!done && r.hasNext()) {
                val date = r.nextName()
                if (date in wanted) days[date] = copy(r) else r.skipValue()
                done = terminalsJson != null && (last == null || date >= last)
            }
            if (!done) r.endObject()
        }
    }

    /** Re-emits the next JSON value as compact text. */
    private fun copy(r: JsonReader): String {
        val out = StringWriter()
        JsonWriter(out).use { w -> copyValue(r, w) }
        return out.toString()
    }

    private fun copyValue(
        r: JsonReader,
        w: JsonWriter,
    ) {
        when (r.peek()) {
            JsonToken.BEGIN_OBJECT -> {
                r.beginObject()
                w.beginObject()
                while (r.hasNext()) {
                    w.name(r.nextName())
                    copyValue(r, w)
                }
                r.endObject()
                w.endObject()
            }

            JsonToken.BEGIN_ARRAY -> {
                r.beginArray()
                w.beginArray()
                while (r.hasNext()) copyValue(r, w)
                r.endArray()
                w.endArray()
            }

            JsonToken.STRING -> {
                w.value(r.nextString())
            }

            JsonToken.NUMBER -> {
                val n = r.nextString()
                w.value(n.toLongOrNull() ?: n.toDouble())
            }

            JsonToken.BOOLEAN -> {
                w.value(r.nextBoolean())
            }

            JsonToken.NULL -> {
                r.nextNull()
                w.nullValue()
            }

            else -> {
                error("unexpected ${r.peek()}")
            }
        }
    }

    companion object {
        fun assetPath(region: String) = "timetable/$region-snapshot.deflate"

        fun fromAssets(
            context: Context,
            region: String,
        ) = BundledTimetable(region) { context.assets.open(assetPath(region)) }
    }
}
