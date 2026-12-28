package dev.whenboat.app

import dev.whenboat.app.ui.bay.BayPatience
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** When a refused frame is drawn anyway, with the cases `BayPatienceTests` (Apple) also checks. */
class BayPatienceTest {
    /** The frames drawn anyway, out of 60 a second for [seconds] that the GPU refuses unless [takes]. */
    private fun drawn(
        seconds: Int,
        takes: (Int) -> Boolean = { false },
    ): List<Int> {
        val patience = BayPatience()
        return (0 until seconds * 60).filter { i ->
            val now = 100_000_000_000 + i * 1_000_000_000L / 60
            val anyway = patience.isOver(now)
            val taken = takes(i)
            patience.asked(now, taken, anyway)
            anyway && !taken
        }
    }

    @Test
    fun aStuckGpuGetsOneFrameEachHalfSecond() {
        val frames = drawn(3)
        assertTrue(frames.size in 5..6 && frames[0] in 30..31)
        assertTrue(frames.zipWithNext().all { (a, b) -> b - a >= 30 })
    }

    @Test
    fun aBusyGpuIsLeftAlone() {
        assertEquals(emptyList<Int>(), drawn(3) { it % 20 == 0 })
        assertEquals(emptyList<Int>(), drawn(3) { true })
    }

    @Test
    fun aFrameTakenStartsTheWaitAgain() {
        assertTrue(drawn(1) { it == 20 }.first() in 50..51)
    }
}
