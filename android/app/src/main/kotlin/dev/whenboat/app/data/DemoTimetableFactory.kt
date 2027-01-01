// What a debug build supplies for the demo, from its timetable and settings to its travel times and
// location. A release build has none of it. Rules: docs/platforms/android.md.
package dev.whenboat.app.data

import android.content.Context
import dev.whenboat.app.here.LocationSource
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.core.model.TravelTable

/** Implemented only in the debug source set; see DemoSupport in src/debug and src/release. */
interface DemoTimetableFactory {
    fun create(
        context: Context,
        config: DemoConfig,
    ): TimetableSource

    /** Gives the demo profile a trip and times of its own, once: its screens are a settled rider's, not a first launch's. */
    fun seedSettings(settings: AppSettings): AppSettings

    /** The demo's synthetic travel table (`Demo travel times`). Production never ships one. */
    fun travelTable(): TravelTable? = null

    /**
     * The demo's injected fix (`Demo location`) at [location], or the
     * product's default demo spot. Demo mode never calls an OS location API.
     */
    fun locationSource(location: DemoLocation?): LocationSource? = null
}
