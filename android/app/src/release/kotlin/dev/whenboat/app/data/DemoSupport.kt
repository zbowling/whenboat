package dev.whenboat.app.data

/** Release builds have no demo mode and ship no fixture data. Rules: docs/platforms/android.md. */
object DemoSupport {
    val factory: DemoTimetableFactory? = null
}
