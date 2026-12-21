package dev.whenboat.app

import dev.whenboat.app.reminders.LiveNotification
import dev.whenboat.app.reminders.LiveUpdate
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.LiveContent
import dev.whenboat.core.engine.LiveFollow
import dev.whenboat.core.engine.LiveGlyph
import dev.whenboat.core.engine.LiveSettings
import dev.whenboat.core.engine.LiveStatus
import dev.whenboat.core.engine.LiveTrip
import dev.whenboat.core.engine.LiveVariant
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.liveContent
import dev.whenboat.core.engine.parseInstant
import org.junit.Test
import java.time.Duration
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The engine's live content as Android posts it (docs/domain/live-activity.md,
 * "Android: Live Update"): the notification-part table, and the rule that
 * without exact alarms nothing is posted whose truth ends before `endAt`.
 * Pure: the demo's board, the engine, and the app's mapping.
 */
class LiveNotificationTest {
    private val tz = "America/Los_Angeles"
    private val snap = Demo.snapshot()
    private val s520 = Demo.reminder.sailingId

    private fun at(t: String) = parseInstant("2026-12-07T$t-08:00")

    private fun settings(
        access: Int = 15,
        margin: Int = 5,
        clock: ClockFormat = ClockFormat.H12,
    ) = LiveSettings(access, margin, TravelMode.Walk, "usual", LiveVariant.WhenBoat, LiveUpdate.NOUN, tz, clock)

    private fun content(
        now: Instant,
        follow: LiveFollow = LiveFollow(s520),
        settings: LiveSettings = settings(),
    ): Pair<LiveContent, LiveFollow> {
        val board = LiveUpdate.board(snap, Demo.reminder.fromId, Demo.reminder.toId, follow.sailingId, now)
        val r = liveContent(board, follow, now, settings)
        return assertNotNull(r.content) to r.follow
    }

    @Test
    fun theCountdownIsTheEngineWordsInTheTablesSlots() {
        val (c, _) = content(at("16:48:00"))
        val p = LiveNotification.parts(c.face, at("16:48:00"), final = false)
        assertEquals("Leave by 5:00 · 5:20 ferry", p.title)
        assertEquals("Arrives 5:45 · Then 6:05 ferry · leave by 5:45", p.text)
        assertEquals("Demo timetable · Leave here in", p.subText)
        assertEquals(at("17:00:00"), p.chronometerTo)
        assertNull(p.shortCritical)
        assertEquals(LiveGlyph.Mark, p.glyph)
        assertTrue(p.ongoing)
        assertEquals(at("17:20:00"), p.removeAt)
        // The bar: 16:10 → leave-by 17:00 → boarding 17:10, in minutes; the buoy a point; the boat rides the fill.
        val bar = assertNotNull(p.bar)
        assertEquals(listOf(50, 10), bar.segments)
        assertEquals(listOf(50), bar.points)
        assertEquals(38, bar.progress)
        assertTrue(bar.tracker)
        assertEquals(
            "Leave by 5:00 PM for the 5:20 PM ferry. Arrives at 5:45 PM. Then the 6:05 PM ferry, leave by 5:45 PM. Demo timetable.",
            p.spoken,
        )
    }

    @Test
    fun leaveNowPutsNowInTheChipAndCountsNothing() {
        val (c, _) = content(at("17:00:00"))
        val p = LiveNotification.parts(c.face, at("17:00:00"), final = false)
        assertEquals("Leave now", p.title)
        // Under a headline both lines stay (the second here is the next boat).
        assertEquals("Arrives 5:45 · Leave by 5:00 · 5:20 ferry · Then 6:05 ferry · leave by 5:45", p.text)
        assertEquals("Now", p.shortCritical)
        assertNull(p.chronometerTo)
        assertEquals("Demo timetable", p.subText)
    }

    /** Under a headline nothing the engine says is dropped: the last boat stays named as the last boat. */
    @Test
    fun underAHeadlineBothLinesStay() {
        val board = LiveUpdate.board(snap, Demo.reminder.fromId, Demo.reminder.toId, s520, at("19:00:00"))!!
        val last = board.sailings.last { it.scheduledDeparture.startsWith("2026-12-07") }
        // Between leave-by (20 min before) and last call (16 min before): `Leave now` over `Last boat of the day`.
        val now = parseInstant(last.scheduledDeparture).minus(Duration.ofMinutes(17))
        val (c, _) = content(now, LiveFollow(last.id))
        assertEquals(
            "Leave now",
            c.face.big.headline
                ?.text,
        )
        assertEquals(
            2,
            c.face.lines
                .filterNotNull()
                .size,
        )
        val p = LiveNotification.parts(c.face, now, final = false)
        assertTrue(
            c.face.lines
                .filterNotNull()
                .all { l -> p.text!!.contains((l.plain ?: l).text) },
            p.text,
        )
    }

    /** Digits never stand alone: a face with no words to lead its timer posts no chronometer. */
    @Test
    fun noChronometerWithoutItsLead() {
        val (c, _) = content(at("16:48:00"))
        val bare =
            c.face.copy(
                big = c.face.big.copy(headline = c.face.ferry, lead = null, target = null),
                lines = c.face.lines.map { it?.copy(timer = null, plain = null) },
            )
        assertNotNull(bare.compact?.timer)
        val p = LiveNotification.parts(bare, at("16:48:00"), final = false)
        assertNull(p.chronometerTo)
        assertFalse(p.subText.orEmpty().contains("Leave here in"))
    }

    /** Android has no OS stale switch: a posted face that goes stale before its end carries its fallback and that instant. */
    @Test
    fun aPostCarriesItsStaleSwitch() {
        val (c, _) = content(at("16:48:00"))
        val exact = LiveNotification.decide(c, exactAllowed = true, final = false)
        val switch = assertNotNull(LiveNotification.staleSwitch(c, exact))
        assertEquals(c.face.staleAt, switch.first)
        assertEquals(c.fallback, switch.second)
        // Already the fallback (no exact alarms): nothing to switch to.
        assertNull(LiveNotification.staleSwitch(c, LiveNotification.decide(c, exactAllowed = false, final = false)))
    }

    /** After last call the old boat keeps its line, in its plain form: Android draws one chronometer. */
    @Test
    fun theNextBoatSwitchShowsTheOldBoatsPlainLine() {
        val (c, follow) = content(at("17:04:00"))
        assertEquals("6:05 ferry", c.face.ferry.text)
        val p = LiveNotification.parts(c.face, at("17:04:00"), final = false)
        assertEquals("Leave by 5:45 · 6:05 ferry", p.title)
        assertEquals("Arrives 6:30 · Past your leave time for the 5:20 ferry", p.text)
        assertEquals(at("17:45:00"), p.chronometerTo)
        // Latched: the same follow passed back gives the same content.
        val (again, _) = content(at("17:05:00"), follow)
        assertEquals("Leave by 5:45 · 6:05 ferry", LiveNotification.parts(again.face, at("17:05:00"), false).title)
    }

    /** On my way without location: `You have` to be-there-by; the boat is parked at the dock (no tracker). */
    @Test
    fun aTripCountsToBeThereByWithNoTracker() {
        val (c, _) = content(at("17:01:00"), LiveFollow(s520, trip = LiveTrip(at("17:00:00"), located = false)))
        val p = LiveNotification.parts(c.face, at("17:01:00"), final = false)
        assertEquals("Be there by 5:15 · 5:20 ferry", p.title)
        assertEquals("Arrives 5:45 · If you miss it: 6:05 ferry · arrives 6:30", p.text)
        assertEquals("Demo timetable · You have", p.subText)
        assertEquals(at("17:15:00"), p.chronometerTo)
        assertEquals(LiveGlyph.Buoy, p.glyph)
        val bar = assertNotNull(p.bar)
        assertEquals(listOf(15, 5), bar.segments)
        assertFalse(bar.tracker)
    }

    @Test
    fun finalContentIsNotOngoingAndGoesAtItsDismissal() {
        val board = LiveUpdate.board(snap, Demo.reminder.fromId, Demo.reminder.toId, s520, at("17:20:00"))
        val r = liveContent(board, LiveFollow(s520, trip = LiveTrip(at("17:00:00"), located = false)), at("17:20:00"), settings())
        assertEquals(LiveStatus.End, r.status)
        val face = assertNotNull(r.content).face
        val p = LiveNotification.parts(face, at("17:20:00"), final = true)
        assertEquals("5:20 ferry", p.title)
        assertFalse(p.ongoing)
        assertNull(p.bar)
        assertEquals(face.dismissAt, p.removeAt)
        assertNull(LiveNotification.decide(r.content!!, exactAllowed = false, final = true).alarmAt)
    }

    @Test
    fun withoutExactAlarmsTheFallbackIsPostedNeverLeaveIn() {
        val (c, _) = content(at("16:48:00"))
        val exact = LiveNotification.decide(c, exactAllowed = true, final = false)
        assertFalse(exact.fallback)
        assertEquals(at("17:00:00"), exact.alarmAt)
        assertTrue(exact.exact)
        val inexact = LiveNotification.decide(c, exactAllowed = false, final = false)
        assertTrue(inexact.fallback)
        assertEquals(
            "Departs in",
            inexact.face.big.lead
                ?.text,
        )
        assertFalse(inexact.exact)
        assertEquals(c.face.nextChangeAt, inexact.alarmAt)
    }

    /**
     * Every post the app makes, walked along the demo's evening every 30 s for
     * several plans, a countdown and a trip without location, with and without
     * exact alarms: its truth lasts until `endAt`, or an exact look is
     * scheduled at (or before) its `staleAt`. And the follow passed back is
     * what the next look reads, as the app does.
     */
    @Test
    @Suppress("CyclomaticComplexMethod", "NestedBlockDepth") // Every plan, layer and alarm permission, along the evening.
    fun everyPostLastsUntilEndAtOrHasAnExactLookAtItsStaleAt() {
        var posts = 0
        for ((access, margin) in listOf(15 to 5, 3 to 2, 15 to 0, 30 to 10)) {
            for (trip in listOf(false, true)) {
                for (exactAllowed in listOf(true, false)) {
                    var follow = LiveFollow(s520, trip = if (trip) LiveTrip(at("16:30:00"), located = false) else null)
                    var now = at("16:30:00")
                    while (now < at("20:40:00")) {
                        val board = LiveUpdate.board(snap, Demo.reminder.fromId, Demo.reminder.toId, follow.sailingId, now)
                        val r = liveContent(board, follow, now, settings(access, margin))
                        follow = r.follow
                        val c = r.content
                        if (c != null) {
                            val final = r.status == LiveStatus.End
                            val post = LiveNotification.decide(c, exactAllowed, final)
                            val face = post.face
                            val stale = face.staleAt
                            val lasts = final || stale == null || stale >= face.endAt
                            val looked = post.exact && post.alarmAt != null && post.alarmAt!! <= stale
                            assertTrue(lasts || looked, "$access+$margin trip=$trip exact=$exactAllowed at $now: ${face.phase}")
                            if (!exactAllowed) assertFalse(post.exact)
                            posts++
                        }
                        if (r.status == LiveStatus.End) break
                        now = now.plus(Duration.ofSeconds(30))
                    }
                }
            }
        }
        assertTrue(posts > 1000, "walked $posts posts")
    }
}
