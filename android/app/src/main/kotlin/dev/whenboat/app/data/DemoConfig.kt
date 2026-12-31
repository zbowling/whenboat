// What a debug demo starts with, from its clock and cancelled trips to where its rider stands.
// Rules: docs/platforms/android.md.
package dev.whenboat.app.data

import java.time.Instant

/**
 * Debug-only demo/fixture mode. A synthetic timetable built from the golden
 * fixtures, with the clock pinned to [fixedNow], or started there and left
 * running ([running]) so a departure can be watched. Every surface shows a
 * "Demo timetable" marker while it is on. Release builds ignore it.
 */
data class DemoConfig(
    val fixedNow: Instant = DEFAULT_FIXED_NOW,
    /**
     * `whenboat.startNow`: the demo's clock starts at [fixedNow] when the
     * profile is made and runs on from there, as Apple's `-WBStartNow` does.
     */
    val running: Boolean = false,
    /** Trip ids the synthetic realtime document marks cancelled (for reminder tests). */
    val cancelledTrips: Set<String> = emptySet(),
) {
    companion object {
        val DEFAULT_FIXED_NOW: Instant = Instant.parse("2026-12-08T00:48:00Z") // 2026-12-07 16:48 PT
        const val EXTRA_DEMO = "whenboat.demo"
        const val EXTRA_FIXED_NOW = "whenboat.fixedNow"

        /** `--es whenboat.startNow 2026-12-07T17:19:50-08:00`: the clock starts there and runs (wins over fixedNow). */
        const val EXTRA_START_NOW = "whenboat.startNow"
        const val EXTRA_CANCEL = "whenboat.demo.cancel"

        /** `<latE6>,<lonE6>,<accuracy m>`: the demo's injected fix (`Demo location`). */
        const val EXTRA_LOCATION = "whenboat.demo.location"

        /** `--ez whenboat.demo.boats true`: a likely boat on each of the demo day's sailings. */
        const val EXTRA_BOATS = "whenboat.demo.boats"

        /** `--ez whenboat.demo.busy true`: invented passenger counts for the demo's departures. */
        const val EXTRA_BUSY = "whenboat.demo.busy"
    }
}

/**
 * Debug only: where the demo's injected fix is (`Demo location`), in integer
 * microdegrees, from `--es whenboat.demo.location 37795500,-122410000,10`. Kept
 * in memory only, like any location; demo mode never asks the OS for one.
 */
data class DemoLocation(
    val latE6: Long,
    val lonE6: Long,
    val accuracyMeters: Double,
) {
    override fun toString(): String = "DemoLocation(redacted)"

    companion object {
        private const val PARTS = 3

        /** Null unless all three numbers are there and the accuracy is positive. */
        fun parse(text: String?): DemoLocation? {
            val parts = text?.split(',')?.map { it.trim() }?.takeIf { it.size == PARTS } ?: return null
            val lat = parts[0].toLongOrNull()
            val lon = parts[1].toLongOrNull()
            val accuracy = parts[2].toDoubleOrNull()?.takeIf { it > 0 }
            return if (lat != null && lon != null && accuracy != null) DemoLocation(lat, lon, accuracy) else null
        }
    }
}
