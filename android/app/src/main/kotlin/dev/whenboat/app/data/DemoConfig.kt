package dev.whenboat.app.data

import java.time.Instant

/**
 * Debug-only demo/fixture mode. A synthetic timetable built from the golden
 * fixtures, with the clock pinned to [fixedNow]. Every surface shows a
 * "Demo timetable" marker while it is on. Release builds ignore it.
 */
data class DemoConfig(
    val fixedNow: Instant = DEFAULT_FIXED_NOW,
    /** Trip ids the synthetic realtime document marks cancelled (for reminder tests). */
    val cancelledTrips: Set<String> = emptySet(),
) {
    companion object {
        val DEFAULT_FIXED_NOW: Instant = Instant.parse("2026-12-08T00:48:00Z") // 2026-12-07 16:48 PT
        const val EXTRA_DEMO = "whenboat.demo"
        const val EXTRA_FIXED_NOW = "whenboat.fixedNow"
        const val EXTRA_CANCEL = "whenboat.demo.cancel"
    }
}
