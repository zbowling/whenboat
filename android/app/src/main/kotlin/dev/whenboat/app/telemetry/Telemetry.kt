// At most one anonymous `route` count per terminal pair per day, only when the
// rider has turned on "Share anonymous route counts" (opt-in). The payload
// is exactly the contract's TelemetryBatch; nothing else is ever sent.
// Only a build with BuildConfig.TELEMETRY_AVAILABLE creates a reporter
// (AppGraph.telemetry); v1 has none, so it sends nothing.
// Rules: docs/privacy/telemetry.md.
package dev.whenboat.app.telemetry

import androidx.datastore.core.DataStore
import androidx.datastore.core.DataStoreFactory
import androidx.datastore.core.Serializer
import androidx.datastore.core.handlers.ReplaceFileCorruptionHandler
import dev.whenboat.app.data.StoreJson
import dev.whenboat.core.model.TelemetryBatch
import dev.whenboat.core.model.TelemetryEvent
import dev.whenboat.core.model.TelemetrySource
import kotlinx.coroutines.CoroutineScope
import kotlinx.serialization.Serializable
import java.io.File
import java.io.InputStream
import java.io.OutputStream

@Serializable
data class TelemetryState(
    /** `{date}|{region}|{from}|{to}` for pairs already reported. Only today's are kept. */
    val sent: List<String> = emptyList(),
)

/** TelemetryBatch.appVersion maxLength in the contract. */
private const val MAX_APP_VERSION = 32

fun interface TelemetrySender {
    suspend fun send(batch: TelemetryBatch): Boolean
}

class TelemetryReporter(
    private val store: DataStore<TelemetryState>,
    private val sender: TelemetrySender,
    private val appVersion: String,
    private val enabled: suspend () -> Boolean,
) {
    /**
     * Reports that [from]→[to] was used today ([today] is the region's local
     * date). Returns true when an event was sent. Marked before sending, so a
     * pair is reported at most once a day even if the request fails.
     */
    suspend fun record(
        region: String,
        from: String,
        to: String,
        source: TelemetrySource,
        today: String,
    ): Boolean {
        val key = "$today|$region|$from|$to"
        val fresh = enabled() && markSent(key, today)
        if (fresh) {
            val event = TelemetryEvent(type = "route", region = region, from = from, to = to, source = source)
            sender.send(
                TelemetryBatch(schema = 1, platform = "android", appVersion = appVersion.take(MAX_APP_VERSION), events = listOf(event)),
            )
        }
        return fresh
    }

    /** True when [key] had not been sent today (and is now marked). Older days are forgotten. */
    private suspend fun markSent(
        key: String,
        today: String,
    ): Boolean {
        var fresh = false
        store.updateData { s ->
            if (key in s.sent) {
                s
            } else {
                fresh = true
                TelemetryState(s.sent.filter { it.startsWith("$today|") } + key)
            }
        }
        return fresh
    }

    suspend fun clear() {
        store.updateData { TelemetryState() }
    }

    companion object {
        private object Codec : Serializer<TelemetryState> {
            override val defaultValue = TelemetryState()

            override suspend fun readFrom(input: InputStream): TelemetryState =
                runCatching { StoreJson.decodeFromString(TelemetryState.serializer(), input.readBytes().decodeToString()) }
                    .getOrDefault(TelemetryState())

            override suspend fun writeTo(
                t: TelemetryState,
                output: OutputStream,
            ) = output.write(StoreJson.encodeToString(TelemetryState.serializer(), t).encodeToByteArray())
        }

        fun store(
            file: File,
            scope: CoroutineScope,
        ): DataStore<TelemetryState> =
            DataStoreFactory.create(
                serializer = Codec,
                corruptionHandler = ReplaceFileCorruptionHandler { TelemetryState() },
                scope = scope,
                produceFile = { file },
            )
    }
}
