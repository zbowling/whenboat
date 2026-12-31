// Where the Live boats sheet rests over the map on a phone, and where a tap on its handle takes it.
// Rules: docs/surfaces.md.
package dev.whenboat.app.ui

import kotlin.math.abs

private const val LOW = 0.2f
private const val PART = 0.42f

/** Part open over one boat, which needs less room than a list. */
private const val PART_SHORT = 0.3f
private const val OPEN = 0.8f

/**
 * Where the Live boats sheet rests over the map on a phone, as a [share] of
 * the screen's height (Apple's `SheetStop` and the web board's `live-sheet.ts`).
 */
internal enum class SheetStop(
    val share: Float,
) {
    Low(LOW),
    Part(PART),
    Open(OPEN),
    ;

    /** The stop's [share], or its share when the sheet holds [one] boat. */
    fun share(one: Boolean): Float = if (one && this == Part) PART_SHORT else share

    /** A tap on the handle: all the way up, or back to part open. */
    val tapped: SheetStop get() = if (this == Part) Open else Part

    companion object {
        /** The stop nearest a share, such as the one a drag was heading for. */
        fun nearest(
            share: Float,
            one: Boolean = false,
        ): SheetStop = entries.minBy { abs(it.share(one) - share) }
    }
}
