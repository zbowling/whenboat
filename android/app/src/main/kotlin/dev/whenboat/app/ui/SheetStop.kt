package dev.whenboat.app.ui

import kotlin.math.abs

private const val LOW = 0.2f
private const val PART = 0.42f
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

    /** A tap on the handle: all the way up, or back to part open. */
    val tapped: SheetStop get() = if (this == Part) Open else Part

    companion object {
        /** The stop nearest a share, such as the one a drag was heading for. */
        fun nearest(share: Float): SheetStop = entries.minBy { abs(it.share - share) }
    }
}
