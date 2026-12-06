package dev.whenboat.core.engine

import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId

/**
 * A [Clock] that only moves when told to. Nothing in WhenBoat reads the system
 * clock directly; tests and the demo mode inject one of these.
 */
class MutableClock(
    @Volatile private var current: Instant,
    private val zone: ZoneId = ZoneId.of("UTC"),
) : Clock() {
    override fun getZone(): ZoneId = zone

    override fun withZone(zone: ZoneId): Clock = MutableClock(current, zone)

    override fun instant(): Instant = current

    fun set(at: Instant) {
        current = at
    }

    fun advance(by: Duration) {
        current = current.plus(by)
    }
}
