package dev.whenboat.core

import dev.whenboat.core.engine.Band
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.FootnoteKind
import dev.whenboat.core.engine.Held
import dev.whenboat.core.engine.Here
import dev.whenboat.core.engine.HoldKey
import dev.whenboat.core.engine.OffReason
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.DepartureBoard
import kotlinx.serialization.json.jsonObject
import org.junit.Test
import kotlin.test.assertEquals

/**
 * `no estimate from here` only for the reasons docs/domain/travel-time.md
 * lists ("The footnote", item 2; "Off and fallbacks"): `denied`,
 * `approximate` and `notEstimated` (bike, transit, other) show nothing, as
 * with location off; and only `near` with no hold in effect. Interim Kotlin
 * guard: no scenario fixture pins a denied, approximate or notEstimated
 * reason, a hold, or a not-near instant with status `off` yet (fixture gap:
 * service/fixtures/build.mjs `here-off-segment` pins outOfArea, near, no hold).
 */
class NoEstimateFootnoteTest {
    private val sc = Fixtures.load("scenarios/here-off-segment.json")
    private val board = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), sc["board"]!!)
    private val plan = Fixtures.plan(sc["plan"]!!.jsonObject)
    private val here = Fixtures.here(sc["here"])!!
    private val now = parseInstant(sc["now"].str!!)

    private fun hereSegments(
        reason: OffReason,
        at: java.time.Instant = now,
        location: Here = here,
    ) = computeAnswer(board, at, plan, "America/Los_Angeles", ClockFormat.H12, here = location.copy(offReason = reason))
        .footnote
        .filter { it.kind == FootnoteKind.Here }
        .map { it.text }

    private val listed =
        setOf(
            OffReason.NoFix,
            OffReason.Stale,
            OffReason.Future,
            OffReason.Moving,
            OffReason.Rough,
            OffReason.OutOfArea,
            OffReason.NoNetwork,
            OffReason.NoRoute,
            OffReason.Barrier,
            OffReason.NoTable,
        )

    @Test
    fun theListedReasonsSayNoEstimateNearDeparture() {
        for (reason in listed) {
            assertEquals(listOf("no estimate from here"), hereSegments(reason), reason.wire)
        }
    }

    @Test
    fun deniedApproximateAndNotEstimatedShowNothing() {
        for (reason in OffReason.entries - listed) {
            assertEquals(emptyList(), hereSegments(reason), reason.wire)
        }
    }

    @Test
    fun onlyNearDeparture() {
        // 14:00: the typed primary (16:35) is beyond the 90-minute horizon.
        assertEquals(emptyList(), hereSegments(OffReason.OutOfArea, at = parseInstant("2026-12-07T14:00:00-08:00")))
    }

    @Test
    fun notWhileAHoldIsInEffect() {
        val band = Band(10, 15, 6, now.minusSeconds(600), confident = true)
        val sameT = Held(HoldKey(board.from.id, TravelMode.Walk, plan.accessMinutes), plan.accessMinutes, band)
        assertEquals(emptyList(), hereSegments(OffReason.OutOfArea, location = here.copy(held = sameT)))
        // A hold for another terminal counts as none.
        val other = sameT.copy(key = sameT.key.copy(terminal = "elsewhere"))
        assertEquals(listOf("no estimate from here"), hereSegments(OffReason.OutOfArea, location = here.copy(held = other)))
    }

    @Test
    fun theFootnoteWithoutAReasonIsTodays() {
        val off = computeAnswer(board, now, plan, "America/Los_Angeles", ClockFormat.H12, here = here.copy(offReason = OffReason.Denied))
        val none = computeAnswer(board, now, plan, "America/Los_Angeles", ClockFormat.H12)
        assertEquals(none.footnote, off.footnote)
        assertEquals(none.spoken, off.spoken)
    }
}
