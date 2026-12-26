// Sends what the rider chose to share: a feature that was used, once a day, and
// a rough distance at On my way (docs/flows/sharing.md). One thing per request
// with no ID, so nothing sent can be tied to anything else. Best effort: never
// queued, never tried again. Off without BuildConfig.SHARING_AVAILABLE.
package dev.whenboat.app.sharing

import androidx.datastore.core.DataStore
import androidx.datastore.core.DataStoreFactory
import androidx.datastore.core.Serializer
import androidx.datastore.core.handlers.ReplaceFileCorruptionHandler
import dev.whenboat.app.data.StoreJson
import dev.whenboat.core.engine.SharedFeature
import dev.whenboat.core.engine.SharedKind
import dev.whenboat.core.engine.sharedMiles
import kotlinx.coroutines.CoroutineScope
import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.File
import java.io.InputStream
import java.io.OutputStream

/** The features already counted on [day], and the last month an open was. Older days are forgotten. */
@Serializable
data class CountedToday(
    val day: String = "",
    val features: Set<String> = emptySet(),
    /** `YYYY-MM`. */
    val month: String = "",
)

/** The contract's SharedCount, for a feature. */
@OptIn(ExperimentalSerializationApi::class)
@Serializable
private data class FeatureCount(
    val feature: String,
    val appVersion: String,
    @EncodeDefault val platform: String = "android",
    @EncodeDefault val kind: String = "feature",
    @EncodeDefault val schema: Int = 1,
)

/** The contract's SharedCount, for a distance: no platform, version or time. */
@OptIn(ExperimentalSerializationApi::class)
@Serializable
private data class DistanceCount(
    val region: String,
    val terminal: String,
    val miles: String,
    @EncodeDefault val kind: String = "distance",
    @EncodeDefault val schema: Int = 1,
)

class SharedCounts(
    private val store: DataStore<CountedToday>,
    /** Posts one body to `/v1/sharing`. */
    private val post: suspend (String) -> Boolean,
    private val appVersion: String,
    /** The kinds that may be sent now: the rider's choice and the age group (:core `sends`). */
    private val sends: suspend () -> List<String>,
) {
    /**
     * [feature] was used on [today], the region's local date. Marked before it is sent, so it counts at most
     * once a day, and [SharedFeature.OpenMonth] once a month.
     * Flow: docs/flows/sharing.md#send-what-was-shared
     */
    suspend fun used(
        feature: SharedFeature,
        today: String,
    ) {
        if (SharedKind.Features.wire !in sends() || !mark(feature, today)) return
        // The rider may have said no while that was written.
        if (SharedKind.Features.wire in sends()) {
            post(Json.encodeToString(FeatureCount.serializer(), FeatureCount(feature.wire, appVersion.substringBefore('-'))))
        }
    }

    /** On my way was tapped for a boat from [terminal], a straight line of [meters] away. */
    suspend fun leftFor(
        region: String,
        terminal: String,
        meters: Long,
    ) {
        if (SharedKind.Distance.wire in sends()) {
            post(Json.encodeToString(DistanceCount.serializer(), DistanceCount(region, terminal, sharedMiles(meters))))
        }
    }

    private suspend fun mark(
        feature: SharedFeature,
        today: String,
    ): Boolean {
        var fresh = false
        val month = today.substringBeforeLast('-')
        store.updateData { s ->
            val counted = if (s.day == today) s.features else emptySet()
            fresh = if (feature == SharedFeature.OpenMonth) s.month != month else feature.wire !in counted
            when {
                !fresh -> s
                feature == SharedFeature.OpenMonth -> s.copy(month = month)
                else -> s.copy(day = today, features = counted + feature.wire)
            }
        }
        return fresh
    }

    suspend fun clear() {
        store.updateData { CountedToday() }
    }

    companion object {
        private object Codec : Serializer<CountedToday> {
            override val defaultValue = CountedToday()

            override suspend fun readFrom(input: InputStream): CountedToday =
                runCatching { StoreJson.decodeFromString(CountedToday.serializer(), input.readBytes().decodeToString()) }
                    .getOrDefault(CountedToday())

            override suspend fun writeTo(
                t: CountedToday,
                output: OutputStream,
            ) = output.write(StoreJson.encodeToString(CountedToday.serializer(), t).encodeToByteArray())
        }

        fun store(
            file: File,
            scope: CoroutineScope,
        ): DataStore<CountedToday> =
            DataStoreFactory.create(
                serializer = Codec,
                corruptionHandler = ReplaceFileCorruptionHandler { CountedToday() },
                scope = scope,
                produceFile = { file },
            )
    }
}
