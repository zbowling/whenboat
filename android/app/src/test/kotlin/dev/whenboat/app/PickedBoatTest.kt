package dev.whenboat.app

import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.PickedBoat
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.heldBoats
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.parseInstant
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/** A boat picked from the rows (docs/domain/leave-time.md "A picked sailing"): the panel shows it, and nothing else changes. */
class PickedBoatTest {
    private val snap = Demo.snapshot()

    private fun inputs(
        picked: PickedBoat? = null,
        now: java.time.Instant = Demo.now,
        settings: AppSettings = Demo.settings,
    ) = UiInputs(snap, settings, emptyList(), now, "America/Los_Angeles", ClockFormat.H12, picked = picked)

    private fun pick(id: String) = PickedBoat("sf-ferry-building", "alameda-seaplane", id)

    private fun MainUiState.shown() = answer?.primary?.sailingId

    private val next = mainUiState(inputs(), null)
    private val later = next.rows[1].sailingId

    @Test
    fun everyBoatThatCanBeCaughtShowsInThePanelTheOneAlreadyThereToo() {
        assertEquals(listOf(true, true, true), next.rows.map { it.shows })
        val picked = mainUiState(inputs(pick(later)), null)
        assertEquals(listOf(true, true, true), picked.rows.map { it.shows })
        assertEquals(listOf(false, true, false), picked.rows.map { it.selected })
        // The rows stay where they are.
        assertEquals(next.rows.map { it.sailingId }, picked.rows.map { it.sailingId })
    }

    @Test
    fun thePanelIsAboutThePickAndTheNextBoatIsKept() {
        val picked = mainUiState(inputs(pick(later)), null)
        assertEquals(later, picked.shown())
        assertTrue(picked.answer!!.picked)
        assertEquals("Leave work by 5:45 · 6:05 ferry", picked.answer.text.detail)
        assertEquals(next.answer, picked.nextAnswer)
        assertFalse(next.answer!!.picked)
    }

    @Test
    fun aPickOnAnotherTripOrOnABoatThatHasLeftIsTheNextBoatAgain() {
        val other = mainUiState(inputs(PickedBoat("alameda-seaplane", "sf-ferry-building", later)), null)
        assertEquals(next.answer, other.answer)
        val late = parseInstant("2026-12-07T18:05:00-08:00")
        val passed = mainUiState(inputs(pick(later), now = late), null)
        assertFalse(passed.answer!!.picked)
        assertEquals(mainUiState(inputs(now = late), null).answer, passed.answer)
    }

    @Test
    fun aPickPastItsLeaveTimeStaysUntilItsBoatLeaves() {
        val late = parseInstant("2026-12-07T17:46:00-08:00")
        val passed = mainUiState(inputs(pick(later), now = late), null)
        assertEquals(later, passed.shown())
        assertEquals("Leave now", passed.answer!!.text.headline)
    }

    /** The boat of a leave alert that has sounded: held in the panel until it leaves, or the rider goes back to the next one. */
    @Test
    fun aSoundedAlertHoldsItsBoat() {
        val sounded =
            Demo.reminder.copy(
                sailingId = later,
                fromId = "sf-ferry-building",
                toId = "alameda-seaplane",
                sounded = true,
            )
        val late = parseInstant("2026-12-07T17:46:00-08:00")

        fun panel(held: List<PickedBoat>) = mainUiState(inputs(now = late).copy(held = held), null)
        assertEquals(later, panel(heldBoats(listOf(sounded), emptySet())).shown())
        assertTrue(heldBoats(listOf(sounded), setOf(sounded.key)).isEmpty(), "back to the next ferry")
        assertTrue(heldBoats(listOf(sounded.copy(sounded = false)), emptySet()).isEmpty(), "not before it sounds")
        // A boat the rider picks comes first.
        val other = panel(emptyList()).shown()!!
        val both = inputs(pick(other), now = late).copy(held = heldBoats(listOf(sounded), emptySet()))
        assertEquals(other, mainUiState(both, null).shown())
        // Gone at 6:05.
        val gone = inputs(now = parseInstant("2026-12-07T18:05:00-08:00")).copy(held = heldBoats(listOf(sounded), emptySet()))
        assertFalse(mainUiState(gone, null).answer!!.picked)
    }

    @Test
    fun theFullTimetableOffersTheSameBoats() {
        fun rows(main: MainUiState?) =
            timetableUiState(inputs(), "sf-ferry-building", "alameda-seaplane", null, main).sections.flatMap { it.rows }
        val shows = rows(next).filter { it.shows }.map { it.sailingId }
        assertTrue(later in shows)
        assertTrue(next.shown() in shows)
        // Another day's boat too.
        val tomorrow = assertNotNull(rows(next).firstOrNull { it.shows && it.date > "2026-12-07" })
        assertEquals(tomorrow.sailingId, mainUiState(inputs(pick(tomorrow.sailingId)), null).shown())
        // Another trip's timetable too: a tap brings its trip to the main screen.
        assertTrue(later in rows(null).filter { it.shows }.map { it.sailingId })
    }

    /**
     * The full timetable highlights the boat in the panel, the picked one too:
     * none on another trip, or once the panel names no boat to leave for.
     */
    @Test
    fun theFullTimetableHighlightsTheBoatInThePanel() {
        fun highlighted(
            main: MainUiState?,
            now: java.time.Instant = Demo.now,
        ) = timetableUiState(inputs(now = now), "sf-ferry-building", "alameda-seaplane", null, main)
            .sections
            .flatMap { it.rows }
            .filter { it.selected }
            .map { it.sailingId }
        assertEquals(listOf(next.shown()), highlighted(next))
        assertEquals(listOf(later), highlighted(mainUiState(inputs(pick(later)), null)))
        assertEquals(emptyList(), highlighted(null))
        val back = mainUiState(inputs(), BrowseRoute("alameda-seaplane", "sf-ferry-building"))
        assertEquals(emptyList(), highlighted(back))
        val night = parseInstant("2026-12-07T23:00:00-08:00")
        val done = mainUiState(inputs(now = night), null)
        assertEquals(AnswerState.NoMoreToday, done.answer?.state)
        assertNotNull(done.shown())
        assertEquals(emptyList(), highlighted(done, night))
    }
}
