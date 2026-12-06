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
import dev.whenboat.core.model.Manifest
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
)

/** How a bundle relates to what the cache already has. */
enum class BundleAction {
    /** Nothing cached, or the bundle is a newer schedule version: install it. */
    Install,

    /** Same version: copy over days the cache is missing (a phone that stayed offline rolls forward). */
    TopUp,

    /** The cache holds a newer version from the service: leave it alone. */
    Keep,
}

fun bundleAction(
    cached: Manifest?,
    bundled: Manifest,
): BundleAction {
    if (cached == null || cached.region != bundled.region) return BundleAction.Install
    if (cached.schedule.version == bundled.schedule.version) return BundleAction.TopUp
    val bundledAt = bundled.schedule.publishedAt?.let { runCatching { parseInstant(it) }.getOrNull() }
    val cachedAt = cached.schedule.publishedAt?.let { runCatching { parseInstant(it) }.getOrNull() }
    return if (bundledAt != null && (cachedAt == null || bundledAt > cachedAt)) BundleAction.Install else BundleAction.Keep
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
            runCatching { parse(r, select) }.getOrNull()
        }
    }

    private fun parse(
        r: JsonReader,
        select: (Manifest) -> Set<String>?,
    ): BundleContents? {
        var manifest: Manifest? = null
        var manifestJson: String? = null
        var terminalsJson: String? = null
        var wanted: Set<String> = emptySet()
        val days = linkedMapOf<String, String>()
        r.beginObject()
        while (r.hasNext()) {
            when (r.nextName()) {
                "apiVersion" -> {
                    if (r.nextInt() != BUNDLE_API_VERSION) return null
                }

                "region" -> {
                    if (r.nextString() != region) return null
                }

                "manifest" -> {
                    val raw = copy(r)
                    val m = WireJson.decodeFromString(Manifest.serializer(), raw)
                    if (m.region != region) return null
                    manifest = m
                    manifestJson = raw
                    wanted = select(m) ?: return null
                }

                "terminals" -> {
                    terminalsJson = copy(r)
                }

                "days" -> {
                    r.beginObject()
                    while (r.hasNext()) {
                        val date = r.nextName()
                        if (date in wanted) days[date] = copy(r) else r.skipValue()
                    }
                    r.endObject()
                }

                else -> {
                    r.skipValue()
                }
            }
        }
        r.endObject()
        val m = manifest ?: return null
        return BundleContents(m, manifestJson!!, terminalsJson, days)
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
