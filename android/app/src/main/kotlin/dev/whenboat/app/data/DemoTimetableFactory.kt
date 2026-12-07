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

    /** Gives the demo profile a commute so screenshots show the commuter view. */
    fun seedSettings(settings: AppSettings): AppSettings

    /** The demo's synthetic travel table (`Demo travel times`). Production never ships one. */
    fun travelTable(): TravelTable? = null

    /**
     * The demo's injected fix (`Demo location`) at [location], or the
     * product's default demo spot. Demo mode never calls an OS location API.
     */
    fun locationSource(location: DemoLocation?): LocationSource? = null
}
