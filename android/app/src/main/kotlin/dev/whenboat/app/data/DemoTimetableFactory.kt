package dev.whenboat.app.data

import android.content.Context
import dev.whenboat.app.settings.AppSettings

/** Implemented only in the debug source set; see DemoSupport in src/debug and src/release. */
interface DemoTimetableFactory {
    fun create(
        context: Context,
        config: DemoConfig,
    ): TimetableSource

    /** Gives the demo profile a commute so screenshots show the commuter view. */
    fun seedSettings(settings: AppSettings): AppSettings
}
