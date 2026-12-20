// What the app does while it is on screen: bring stale data up to date first,
// then fetch realtime (cancellations, estimates) at the pace the manifest
// advertises. It follows the manifest, so a first launch on the bundled
// timetable (which advertises no realtime) starts polling as soon as the live
// manifest says realtime is available, and a manifest that withdraws it stops
// the polling. Cancelling the caller (the screen stopping) stops everything.
package dev.whenboat.app.data

import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map

private const val MILLIS_PER_SECOND = 1000L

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
) {
    /** Never returns on its own; cancel it when the app is no longer visible. */
    suspend fun run() {
        if (needsSync()) sync()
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
