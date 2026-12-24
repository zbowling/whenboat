// Route alerts on this device (docs/domain/route-alerts.md "Opt-in"): the
// switch, the picked pairs, the topics Google holds for this phone and the
// alerts already shown. One small file under noBackupFilesDir, so neither a
// backup nor a new phone turns alerts on.
package dev.whenboat.app.push

import dev.whenboat.app.data.StoreJson
import dev.whenboat.core.engine.RoutePair
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import java.io.File
import java.io.IOException

@Serializable
data class StoredPair(
    val a: String,
    val b: String,
)

/** An alert already shown: a push with the same tag and header is a repeat. */
@Serializable
data class ShownAlert(
    val tag: String,
    val headerHash: String,
    /** Epoch millis. */
    val at: Long,
)

@Serializable
data class RouteAlertState(
    val on: Boolean = false,
    val picked: List<StoredPair> = emptyList(),
    /** The topics Google has accepted for this phone. */
    val topics: Set<String> = emptySet(),
    /** Google has been contacted since alerts were last fully off, so turning off has something to undo. */
    val registered: Boolean = false,
    /** When every topic was last confirmed (epoch millis), or null when they need confirming. */
    val syncedAt: Long? = null,
    /** The Firebase installation the topics belong to. */
    val installation: String? = null,
    val shown: List<ShownAlert> = emptyList(),
) {
    val pairs: List<RoutePair> get() = picked.map { RoutePair.of(it.a, it.b) }
}

class RouteAlertStore(
    private val file: File,
) {
    private val lock = Mutex()
    private var loaded = false
    private val value = MutableStateFlow(RouteAlertState())
    val state: StateFlow<RouteAlertState> = value.asStateFlow()

    suspend fun load(): RouteAlertState = lock.withLock { loadLocked() }

    /** A write that fails (a full disk) keeps the change in memory. */
    suspend fun update(change: (RouteAlertState) -> RouteAlertState): RouteAlertState =
        lock.withLock {
            val before = loadLocked()
            val next = change(before)
            if (next != before) {
                value.value = next
                withContext(Dispatchers.IO) { write(next) }
            }
            next
        }

    private suspend fun loadLocked(): RouteAlertState {
        if (!loaded) {
            value.value = withContext(Dispatchers.IO) { read() }
            loaded = true
        }
        return value.value
    }

    private fun read(): RouteAlertState =
        try {
            if (file.exists()) StoreJson.decodeFromString(RouteAlertState.serializer(), file.readText()) else RouteAlertState()
        } catch (_: IOException) {
            RouteAlertState()
        } catch (_: SerializationException) {
            RouteAlertState()
        } catch (_: IllegalArgumentException) {
            RouteAlertState()
        }

    private fun write(next: RouteAlertState) {
        try {
            if (next == RouteAlertState()) {
                file.delete()
                return
            }
            file.parentFile?.mkdirs()
            val tmp = File(file.parentFile, file.name + ".tmp")
            val text = StoreJson.encodeToString(RouteAlertState.serializer(), next)
            tmp.writeText(text)
            if (!tmp.renameTo(file)) {
                file.writeText(text)
                tmp.delete()
            }
        } catch (_: IOException) {
            // A full disk: the choice holds until the process ends.
        }
    }
}
