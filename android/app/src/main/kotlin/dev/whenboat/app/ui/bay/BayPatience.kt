package dev.whenboat.app.ui.bay

/**
 * When to draw a frame of the 3D Bay that the GPU isn't ready for: after half a second of
 * refused frames, and once in each half second after that. The same as `BayPatience` on Apple.
 *
 * Rules: docs/design/studies/bay/README.md.
 */
internal class BayPatience {
    /** When frames began to be refused, or one was last drawn anyway. */
    private var since: Long? = null

    /** Whether the frame at [now], in nanoseconds on a steady clock, is drawn even if it is refused. */
    fun isOver(now: Long) = since?.let { now - it >= LIMIT } ?: false

    /** The GPU took the frame at [now] or refused it, and then it was drawn only if [anyway]. */
    fun asked(
        now: Long,
        taken: Boolean,
        anyway: Boolean,
    ) {
        if (taken) {
            since = null
        } else if (anyway || since == null) {
            since = now
        }
    }

    private companion object {
        const val LIMIT = 500_000_000L
    }
}
