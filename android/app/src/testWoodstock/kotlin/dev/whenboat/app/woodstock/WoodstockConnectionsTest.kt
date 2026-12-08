package dev.whenboat.app.woodstock

import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.ConnectionTimetable
import dev.whenboat.app.ConnectionTimetable.FRI_MORNING
import dev.whenboat.app.ConnectionTimetable.TUE
import dev.whenboat.app.ConnectionTimetable.TUE_MORNING
import dev.whenboat.app.ConnectionTimetable.ZONE
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.ui.TimetableScreen
import dev.whenboat.app.ui.TimetableUiState
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.app.variant.variantTimetable
import dev.whenboat.core.engine.CONNECTIONS_NOTE
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.parseInstant
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Woodstock's `Full timetable` with WhenBoat's connection lines
 * (docs/domain/connections.md): Towards Oakland only, `ink2`, never yellow,
 * no glyph, the note once above the list, the heard line in the row's one
 * node. Over the connections fixture's real-shape week (ConnectionTimetable)
 * with the study's timing, 8 min to each dock + 2 min margin. Goldens:
 * app/src/testWoodstock/screenshots/timetable_connections_*.png.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class WoodstockConnectionsTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))
    private val snap = ConnectionTimetable.snapshot()

    private fun inputs(
        now: Instant = TUE_MORNING,
        direction: ShuttleDirection = ShuttleDirection.TowardsOakland,
        reminders: List<ArmedReminder> = emptyList(),
    ) = UiInputs(snap, ShuttleFixture.settings(direction), reminders, now, ZONE, ClockFormat.H12)

    private fun timetable(
        now: Instant = TUE_MORNING,
        direction: ShuttleDirection = ShuttleDirection.TowardsOakland,
        reminders: List<ArmedReminder> = emptyList(),
    ): TimetableUiState {
        val i = inputs(now, direction, reminders)
        return variantTimetable(timetableUiState(i, direction.from, direction.to, null), direction.from, direction.to, snap)
    }

    private fun TimetableUiState.row(departs: String) =
        sections
            .single {
                it.date == TUE
            }.rows
            .single { it.spoken.startsWith("$departs ferry") }

    @Test
    fun towardsOaklandHasTheLabelsAndTheNoteUnderTheDockLabels() {
        val t = timetable()
        assertEquals("Alameda Landing → Jack London Square", t.subtitle)
        assertEquals(CONNECTIONS_NOTE, t.connectionsNote)
        assertEquals(
            ConnectionTimetable.expectedLabels(ConnectionTimetable.case("operator-tue-thu"), "h12"),
            t.sections
                .single { it.date == TUE }
                .rows
                .map { it.connection },
        )
        // Place names are the engine's (catalog short names), never the dock labels or `SF`.
        assertEquals("For the 7:35 ferry to San Francisco", t.row("7:20 AM").connection)
    }

    /**
     * Third review 2026-12-06 (major): a rider who has just boarded the 7:42
     * opens the timetable to see which ferry it meets. Woodstock had no
     * departed row at all, so the boat and its line were gone the moment it
     * left. It is listed first under today, with the engine's `departed`, no
     * arrival (Woodstock shows none), never a button, and the same line it had
     * before it sailed. The main screen still has no such row.
     */
    @Test
    fun theBoatYoureOnKeepsItsLineInWoodstocksTimetable() {
        val before = timetable().row("7:42 AM")
        val aboard = parseInstant("2026-12-08T07:43:00-08:00")
        val t = timetable(now = aboard)
        val first =
            t.sections
                .single { it.date == TUE }
                .rows
                .first()
        assertEquals("7:42", first.departs)
        assertEquals("departed", first.middle)
        assertNull(first.arrival)
        assertFalse(first.enabled)
        assertNull(first.reminderAt)
        assertEquals(before.connection, first.connection)
        assertEquals(
            "7:42 AM ferry, departed. For the 8:00 AM ferry to San Francisco and the 8:05 AM to South San Francisco.",
            first.spoken,
        )
        assertFalse(first.spoken.contains("arrives"))
        assertEquals(CONNECTIONS_NOTE, t.connectionsNote)
        // Listed once: not also as an ordinary row.
        assertEquals(1, t.sections.flatMap { it.rows }.count { it.sailingId == first.sailingId })
        assertNull(mainUiState(inputs(aboard), null).departed)
        // After its timetable arrival it is gone, like any departed boat.
        val later = timetable(now = parseInstant("2026-12-08T07:50:00-08:00"))
        assertTrue(later.sections.flatMap { it.rows }.none { it.sailingId == first.sailingId })
    }

    @Test
    fun towardsAlamedaIsOffInV1() {
        val t = timetable(direction = ShuttleDirection.TowardsAlameda)
        assertTrue(
            t.sections
                .single { it.date == TUE }
                .rows
                .isNotEmpty(),
        )
        assertTrue(t.sections.flatMap { it.rows }.all { it.connection == null })
        assertNull(t.connectionsNote)
    }

    /** connections.md, Screen readers: the spec's own example, word for word. */
    @Test
    fun theRowReadsAsTheSpecsExample() {
        val reminder =
            ArmedReminder(
                key = "sfbay|$TUE|S0742|${Docks.ALAMEDA}",
                region = "sfbay",
                serviceDate = TUE,
                tripId = "S0742",
                sailingId = "sfbay:$TUE:S0742:${Docks.ALAMEDA}:${Docks.JACK_LONDON}",
                fromId = Docks.ALAMEDA,
                toId = Docks.JACK_LONDON,
                timeZone = ZONE,
                scheduledDeparture = "2026-12-08T07:42:00-08:00",
                fireAt = parseInstant("2026-12-08T07:32:00-08:00").toEpochMilli(),
                accessMinutes = 8,
                marginMinutes = 2,
                sound = ReminderSound.Horn,
                exact = true,
                title = "Time to leave for the ferry",
                body = "Leave now for the 7:42 AM ferry from Alameda Bohol Circle to Jack London Water Shuttle.",
                createdAt = TUE_MORNING.toEpochMilli(),
            )
        assertEquals(
            "7:42 AM ferry, leave by 7:32 AM. For the 8:00 AM ferry to San Francisco and the 8:05 AM to South San Francisco. " +
                "Reminder set for 7:32 AM.",
            timetable(reminders = listOf(reminder)).row("7:42 AM").spoken,
        )
    }

    /** Never on Woodstock's main screen (answer, rows, footer) or its widget. */
    @Test
    fun theMainScreenAndTheWidgetNeverCarryALabel() {
        for (now in listOf(parseInstant("2026-12-08T07:30:00-08:00"), parseInstant("2026-12-11T08:20:00-08:00"))) {
            val i = inputs(now)
            val main = woodstockUiState(mainUiState(i, null), i.settings, snap, now)
            assertEquals(ShuttleDirection.TowardsOakland, main.direction)
            assertTrue(
                main.main
                    ?.rows
                    .orEmpty()
                    .isNotEmpty(),
            )
            for (text in listOf(main.toString(), woodstockWidgetUiState(i).toString())) {
                assertFalse("ferry to San Francisco" in text)
                assertFalse("ferry to South San Francisco" in text)
                assertFalse(CONNECTIONS_NOTE in text)
            }
        }
    }

    private fun show(
        now: Instant = TUE_MORNING,
        dark: Boolean,
    ) {
        val state = timetable(now)
        compose.setContent { WhenBoatTheme(dark = dark, highContrast = false) { TimetableScreen(state, onBack = {}, onRow = { _, _ -> }) } }
    }

    private fun capture(name: String) =
        compose.onRoot().captureRoboImage("src/testWoodstock/screenshots/$name.png", roborazziOptions = options)

    @Test
    fun theLineIsPartOfTheRowsNodeAndTheNoteIsReadFirst() {
        show(dark = true)
        compose
            .onAllNodesWithContentDescription("7:20 AM ferry, leave by 7:10 AM. For the 7:35 AM ferry to San Francisco.")
            .assertCountEquals(1)
        compose.onAllNodesWithText("For the 7:35 ferry to San Francisco").assertCountEquals(0)
        compose.onAllNodesWithText(CONNECTIONS_NOTE).assertCountEquals(1)
        val note = compose.onNodeWithText(CONNECTIONS_NOTE).getUnclippedBoundsInRoot()
        val header = compose.onNodeWithText("TODAY · TUE DEC 8").getUnclippedBoundsInRoot()
        assertTrue(note.bottom <= header.top)
    }

    /** Harbor night, Tuesday, whole. */
    @Config(qualifiers = "w393dp-h1500dp-xxhdpi")
    @Test
    fun tuesdayDark() {
        show(dark = true)
        capture("timetable_connections_tue_dark")
    }

    @Test
    fun tuesdayLight() {
        show(dark = false)
        capture("timetable_connections_tue")
    }

    @Test
    fun fridayDark() {
        show(now = FRI_MORNING, dark = true)
        capture("timetable_connections_fri_dark")
    }
}
