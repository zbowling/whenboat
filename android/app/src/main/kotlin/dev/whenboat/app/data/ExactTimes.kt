// `More exact times` (docs/domain/travel-time.md "More exact times"): the
// rider's yes or no, and the router's answers for the rounded points it was
// asked about. One small file under noBackupFilesDir, so neither a backup nor a
// new phone turns it on. The answers go when it, or location, is turned off.
package dev.whenboat.app.data

import dev.whenboat.app.here.HereQuestion
import dev.whenboat.app.here.KeptAnswer
import dev.whenboat.app.trips.PlaceRoutes
import dev.whenboat.core.engine.PointE6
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
import java.time.Duration
import java.time.Instant

/** [on] is null until the rider has answered the question. */
data class ExactState(
    val on: Boolean? = null,
    val answers: List<KeptAnswer> = emptyList(),
)

@Serializable
private data class StoredAnswer(
    val terminal: String,
    val latE6: Long,
    val lonE6: Long,
    val routes: PlaceRoutes,
    /** Epoch millis. */
    val at: Long,
)

@Serializable
private data class StoredExact(
    val on: Boolean? = null,
    val answers: List<StoredAnswer> = emptyList(),
)

class ExactTimes(
    private val file: File,
    private val now: () -> Instant,
) {
    private val lock = Mutex()
    private val value = MutableStateFlow<ExactState?>(null)

    /** Null until the file has been read. */
    val state: StateFlow<ExactState?> = value.asStateFlow()

    /** Goes up whenever the kept answers are deleted, so one still on its way then is dropped. */
    @Volatile private var deletions = 0

    suspend fun load(): ExactState = lock.withLock { loaded() }

    /** The rider's answer, or the switch. Off deletes every kept answer. */
    suspend fun choose(on: Boolean) = change(deletes = !on) { ExactState(on, if (on) it.answers else emptyList()) }

    /**
     * Asks and keeps the answer, unless it was turned off or the answers were deleted meanwhile.
     * It replaces the one for the same point, then the oldest. [router] is handed the same check,
     * for a question that has to wait its turn.
     */
    suspend fun ask(
        q: HereQuestion,
        router: suspend (still: () -> Boolean) -> PlaceRoutes?,
    ) {
        val asked = lock.withLock { deletions }
        val still = { asked == deletions && value.value?.on == true }
        val routes = router(still) ?: return
        change { s ->
            val others = s.answers.filterNot { it.terminal == q.terminal && it.point == q.point }
            if (still()) {
                s.copy(answers = (others + KeptAnswer(q.terminal, q.point, routes, now())).current())
            } else {
                s
            }
        }
    }

    /** Location was turned off, or the trips were forgotten: the answers go, the choice stays. */
    suspend fun forget() = change(deletes = true) { it.copy(answers = emptyList()) }

    /** Reset: the question comes back. */
    suspend fun clear() = change(deletes = true) { ExactState() }

    private suspend fun change(
        deletes: Boolean = false,
        change: (ExactState) -> ExactState,
    ) {
        lock.withLock {
            if (deletes) deletions++
            val before = loaded()
            val next = change(before)
            if (next == before) return
            value.value = next
            withContext(Dispatchers.IO) { write(next) }
        }
    }

    /** From memory once read; an answer that got too old meanwhile goes from there and from the file. */
    private suspend fun loaded(): ExactState {
        val known = value.value ?: return withContext(Dispatchers.IO) { read() }.also { value.value = it }
        val current = known.copy(answers = known.answers.current())
        if (current != known) {
            value.value = current
            withContext(Dispatchers.IO) { write(current) }
        }
        return current
    }

    private fun List<KeptAnswer>.current(): List<KeptAnswer> {
        val t = now()
        return filter { !it.at.isAfter(t) && Duration.between(it.at, t) < KEPT_FOR }.takeLast(MOST)
    }

    private fun read(): ExactState {
        val stored =
            try {
                if (file.exists()) StoreJson.decodeFromString(StoredExact.serializer(), file.readText()) else StoredExact()
            } catch (_: IOException) {
                StoredExact()
            } catch (_: SerializationException) {
                StoredExact()
            } catch (_: IllegalArgumentException) {
                StoredExact()
            }
        val answers = stored.answers.map { KeptAnswer(it.terminal, PointE6(it.latE6, it.lonE6), it.routes, Instant.ofEpochMilli(it.at)) }
        val state = ExactState(stored.on, if (stored.on == true) answers.current() else emptyList())
        if (state.answers.size < answers.size) write(state)
        return state
    }

    /** A write that fails (a full disk) keeps the change in memory. */
    private fun write(s: ExactState) {
        try {
            if (s == ExactState()) {
                file.delete()
                return
            }
            file.parentFile?.mkdirs()
            val answers = s.answers.map { StoredAnswer(it.terminal, it.point.latE6, it.point.lonE6, it.routes, it.at.toEpochMilli()) }
            file.writeText(StoreJson.encodeToString(StoredExact.serializer(), StoredExact(s.on, answers)))
        } catch (_: IOException) {
            // The next write tries again.
        }
    }

    companion object {
        const val MOST = 40
        val KEPT_FOR: Duration = Duration.ofDays(30)
    }
}
