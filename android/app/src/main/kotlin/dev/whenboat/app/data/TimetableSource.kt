// What a timetable has to do for the app, and how a sync can end. The live service and the demo
// each have one. Rules: docs/flows/timetable-data.md.
package dev.whenboat.app.data

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

sealed interface SyncOutcome {
    data object Updated : SyncOutcome

    data object Unchanged : SyncOutcome

    data class Failed(
        val reason: String,
        /** The seconds the service asked to be left alone for (`Retry-After`). */
        val retryAfterSeconds: Long? = null,
    ) : SyncOutcome

    data object NotApplicable : SyncOutcome
}

/** The last sync failed, and it was the last of [inARow] failures. */
data class SyncFailure(
    val inARow: Int,
    val retryAfterSeconds: Long? = null,
    /** When it failed, on the monotonic clock: the wait goes on while the app is hidden. */
    val atMillis: Long = 0,
) {
    /** How long until the next try: twice as long after each failure, and at least what the service asked for. */
    val waitSeconds: Long
        get() {
            val backoff = minOf(FIRST_WAIT_SECONDS shl minOf(inARow - 1, MAX_DOUBLINGS), LONGEST_WAIT_SECONDS)
            return maxOf(backoff, minOf(retryAfterSeconds ?: 0, LONGEST_HOLD_SECONDS))
        }

    /** Until when, on the same clock, the service asked not to be asked again: only the rider or a new connection does. */
    val heldUntilMillis: Long get() = atMillis + minOf(retryAfterSeconds ?: 0, LONGEST_HOLD_SECONDS) * MILLIS_PER_SECOND

    private companion object {
        const val MILLIS_PER_SECOND = 1000L
        const val FIRST_WAIT_SECONDS = 30L
        const val MAX_DOUBLINGS = 4
        const val LONGEST_WAIT_SECONDS = 300L
        const val LONGEST_HOLD_SECONDS = 900L
    }
}

/** Where a profile's timetable comes from: the service cache, or the debug demo. */
interface TimetableSource {
    /** Empty until [load] has read what is saved on the device. */
    val snapshot: StateFlow<TimetableSnapshot>

    /** Reads the saved timetable off the main thread, once; later calls return at once. */
    suspend fun load() {}

    suspend fun sync(): SyncOutcome

    /** The failure the last sync ended in; null once one has worked. */
    val failure: StateFlow<SyncFailure?> get() = MutableStateFlow(null)

    /** Milliseconds until a failed sync is due again, 0 once it is; null when the last one worked. */
    fun retryWaitMillis(): Long? = null

    /** Whether the service's `Retry-After` still runs: opening the app doesn't ask it again before then. */
    val held: Boolean get() = false

    /** Fetches realtime once. Callers pace it with [realtimePollSeconds]. */
    suspend fun refreshRealtime(): Boolean

    /** Null when the region has no live data or the source is offline-only. */
    fun realtimePollSeconds(): Long?

    suspend fun clear()
}
