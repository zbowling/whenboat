package dev.whenboat.app

import dev.whenboat.app.review.StoreReviews
import dev.whenboat.core.engine.ReviewMoment
import kotlinx.coroutines.test.runTest
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The store rating's counts and its waiting moment (review/StoreReviews.kt). The rule itself is in review/cases.json. */
class StoreReviewsTest {
    @get:Rule val folder = TemporaryFolder()

    private class TestClock(
        var now: Instant,
    ) : Clock() {
        override fun instant() = now

        override fun getZone(): ZoneId = ZoneOffset.UTC

        override fun withZone(zone: ZoneId) = this
    }

    private val clock = TestClock(Instant.parse("2026-12-07T16:00:00Z"))
    private val file by lazy { File(folder.root, "no-backup/review.json") }

    private fun reviews(version: String = "1.3.0") = StoreReviews(file, clock, version)

    /** Three weeks of use on six days, with [alerts] leave alerts set. */
    private suspend fun regular(
        r: StoreReviews,
        alerts: Int,
    ) {
        val setUp = clock.now.minus(Duration.ofDays(21))
        (2..7).forEach { r.seen("2026-12-0$it", setUp) }
        repeat(alerts) { r.alertSet(clock.now.plusSeconds(3600)) }
    }

    @Test
    fun asksOnceAndRemembersAcrossProcesses() =
        runTest {
            regular(reviews(), 2)
            val r = reviews()
            assertFalse(r.due())
            r.alertSet(clock.now.plusSeconds(3600))
            assertTrue(r.due())
            assertTrue(r.take())
            assertNull(r.moment.value)
            assertFalse(r.take())
            val later = reviews()
            later.alertSet(clock.now.plusSeconds(3600))
            assertFalse(later.due())
        }

    @Test
    fun aCaughtBoatWaitsForTheRiderToComeBack() =
        runTest {
            val r = reviews()
            regular(r, 0)
            val departure = clock.now.plusSeconds(300)
            r.arrived(departure)
            r.hidden()
            assertFalse(r.due())
            clock.now = departure.plusSeconds(60)
            r.tripEnded()
            assertEquals(ReviewMoment.CaughtBoat(departure), r.moment.value)
            assertTrue(r.due())
        }

    @Test
    fun aTripStoppedBeforeItsBoatLeavesIsNoCatch() {
        val r = reviews()
        r.arrived(clock.now.plusSeconds(300))
        r.tripEnded()
        assertNull(r.moment.value)
    }

    @Test
    fun anAlertsMomentEndsWithTheVisit() =
        runTest {
            val r = reviews()
            regular(r, 3)
            r.hidden()
            assertFalse(r.due())
        }

    @Test
    fun theFileNeverSaysWhichBoat() =
        runTest {
            val r = reviews()
            regular(r, 1)
            r.arrived(clock.now)
            assertEquals(
                setOf("since", "days", "lastDay", "alerts", "askedAt", "askedVersion"),
                Regex("\"(\\w+)\":").findAll(file.readText()).map { it.groupValues[1] }.toSet(),
            )
        }

    @Test
    fun resetForgetsEverything() =
        runTest {
            val r = reviews()
            regular(r, 3)
            r.clear()
            assertFalse(file.exists())
            assertNull(r.moment.value)
            r.alertSet(clock.now.plusSeconds(3600))
            assertFalse(r.due())
        }
}
