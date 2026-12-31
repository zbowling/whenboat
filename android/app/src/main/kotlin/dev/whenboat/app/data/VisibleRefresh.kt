// What the app does while it is on screen: bring stale data up to date first,
// then try a sync that failed again until one works, and fetch realtime
// (cancellations, estimates) at the pace the manifest advertises. It follows
// the manifest, so a first launch on the bundled timetable (which advertises no
// realtime) starts polling as soon as the live manifest says realtime is
// available, and a manifest that withdraws it stops the polling. Cancelling the
// caller (the screen stopping) stops everything.
package dev.whenboat.app.data

import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import java.time.Duration
import java.time.Instant

private const val MILLIS_PER_SECOND = 1000L

/** Opening the app brings a timetable up to date once its last good sync is older than this. */
private const val STALE_AFTER_HOURS = 3L

/** Whether opening the app at [now] starts a sync. */
internal fun TimetableSnapshot.isStale(now: Instant): Boolean {
    val last = lastSyncAt ?: return true
    return !hasData || Duration.between(last, now) > Duration.ofHours(STALE_AFTER_HOURS)
}

class VisibleRefresh(
    private val source: TimetableSource,
    /** True when the data should be synced before anything else (stale or missing). */
    private val needsSync: () -> Boolean,
    /** Runs a sync to completion (the caller reconciles reminders and surfaces). */
    private val sync: suspend () -> Unit,
    /** After new realtime data: reconcile reminders, redraw widgets. */
    private val afterRealtime: suspend () -> Unit,
    private val pause: suspend (millis: Long) -> Unit = { delay(it) },
    /** Whether the answer is on screen (not behind Live boats): realtime is polled only then. */
    private val answerShown: Flow<Boolean> = flowOf(true),
    /** Whether the phone has a connection: as it is, then at each change. */
    private val connected: Flow<Boolean> = flowOf(true),
) {
    /** Never returns on its own; cancel it when the app is no longer visible. */
    suspend fun run() {
        if (needsSync() && !source.held) sync()
        coroutineScope {
            launch { retryWhenDue() }
            launch { retryWhenConnected() }
            pollRealtime()
        }
    }

    /**
     * A failed sync, whoever asked for it, is tried again after its wait, or at once when that ended while the
     * app was hidden. Each failure starts the next wait.
     * Flow: docs/flows/timetable-data.md#sync-the-timetable
     */
    private suspend fun retryWhenDue() {
        source.failure.collectLatest { failed ->
            val wait = source.retryWaitMillis()
            if (failed != null && wait != null) {
                if (wait > 0) pause(wait)
                sync()
            }
        }
    }

    /** It is also tried at once when the connection comes back. */
    private suspend fun retryWhenConnected() {
        var before = true
        connected.collect { now ->
            if (now && !before && source.failure.value != null) sync()
            before = now
        }
    }

    private suspend fun pollRealtime() {
        source.snapshot
            .map { source.realtimePollSeconds() }
            .combine(answerShown) { seconds, shown -> seconds.takeIf { shown } }
            .distinctUntilChanged()
            .collectLatest { seconds ->
                if (seconds != null) {
                    while (true) {
                        if (source.refreshRealtime()) afterRealtime()
                        pause(seconds * MILLIS_PER_SECOND)
                    }
                }
            }
    }
}
