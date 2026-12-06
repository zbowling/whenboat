package dev.whenboat.app.data

import kotlinx.coroutines.flow.StateFlow

sealed interface SyncOutcome {
    data object Updated : SyncOutcome

    data object Unchanged : SyncOutcome

    data class Failed(
        val reason: String,
    ) : SyncOutcome

    data object NotApplicable : SyncOutcome
}

/** Where a profile's timetable comes from: the service cache, or the debug demo. */
interface TimetableSource {
    val snapshot: StateFlow<TimetableSnapshot>

    suspend fun sync(): SyncOutcome

    /** Fetches realtime once. Callers pace it with [realtimePollSeconds]. */
    suspend fun refreshRealtime(): Boolean

    /** Null when the region has no live data or the source is offline-only. */
    fun realtimePollSeconds(): Long?

    fun clear()
}
