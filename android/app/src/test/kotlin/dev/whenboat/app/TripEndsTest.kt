package dev.whenboat.app

import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.trips.ArriveTime
import dev.whenboat.app.trips.FromChoice
import dev.whenboat.app.trips.PlaceChoice
import dev.whenboat.app.trips.SavedPlace
import dev.whenboat.app.trips.ToChoice
import dev.whenboat.app.trips.TripEnds
import dev.whenboat.app.trips.TripStore
import dev.whenboat.app.ui.EndsInputs
import dev.whenboat.app.ui.EndsText
import dev.whenboat.app.ui.FromEnd
import dev.whenboat.app.ui.PickedBoat
import dev.whenboat.app.ui.ToEnd
import dev.whenboat.app.ui.fromEnd
import dev.whenboat.app.ui.toEnd
import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.PlaceLeg
import dev.whenboat.core.engine.clockTime
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.tr
import kotlinx.coroutines.test.runTest
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Both ends of the trip: what is stored, what each choice counts, and the
 * main screen's answer with them (docs/design/arrive-by.md). The cases of the
 * Apple `TripEndsTests`.
 */
class TripEndsTest {
    @get:Rule val tmp = TemporaryFolder()

    private val sf = EndsDemo.SF
    private val alameda = EndsDemo.ALAMEDA
    private val home = EndsDemo.home
    private val now = EndsDemo.now
    private val zone = "America/Los_Angeles"

    private fun store() = TripStore(File(tmp.root, "trips.json"), File(tmp.root, "trip-decision.json"))

    private fun place(
        id: String,
        mode: GettingThere = GettingThere.Walk,
        minutes: Int? = null,
    ) = FromChoice.Place(PlaceChoice(id, mode, minutes))

    // Stored

    @Test
    fun aFileFromBeforeReadsAsNothingSetAndIsKept() =
        runTest {
            store().update { it.copy(askedAt = now) }
            val file = File(tmp.root, "trips.json")
            assertTrue("\"ends\":null" in file.readText(), "nothing set writes nothing")
            assertEquals(TripEnds(), store().load().ends)
            file.writeText(file.readText().replace(",\"ends\":null", ""))
            assertEquals(now, store().load().askedAt)
            file.writeText(file.readText().trimEnd().removeSuffix("}") + ""","ends":{"places":"damaged","time":4}}""")
            val damaged = store().load()
            assertEquals(TripEnds(), damaged.ends)
            assertEquals(now, damaged.askedAt)
        }

    @Test
    fun everyChoiceSurvivesTheFileAndForgetButNotClear() =
        runTest {
            val ends =
                TripEnds()
                    .adding(home)
                    .leaving(sf, place("home", GettingThere.Other, 20))
                    .leaving(alameda, FromChoice.None)
                    .going(alameda, ToChoice.Minutes(10))
                    .going(sf, ToChoice.Usual)
                    .copy(time = ArriveTime(now.plusSeconds(7200), now, sf, alameda))
            store().update { it.copy(ends = ends) }
            assertEquals(ends, store().load().ends)
            store().also { it.load() }.forget()
            assertEquals(ends, store().load().ends)
            store().also { it.load() }.clear()
            assertEquals(TripEnds(), store().load().ends)
        }

    @Test
    fun nothingPrintsAPlace() {
        val ends = TripEnds().adding(home).copy(time = ArriveTime(now, now, sf, alameda))
        val inputs = EndsDemo.inputs(EndsDemo.fromHome)
        for (text in listOf(
            "$home",
            "$ends",
            "${ends.time}",
            "${EndsInputs(ends)}",
            "${EndsDemo.state(inputs).ends}",
            "${EndsDemo.sheet(inputs)}",
        )) {
            assertFalse("Home" in text || "37790500" in text, text)
        }
    }

    @Test
    fun twelvePlacesAtMostAndShortNames() {
        val full = (0 until 12).fold(TripEnds()) { e, i -> e.adding(SavedPlace("$i", "P$i", 0, 0)) }
        assertTrue(full.isFull)
        assertEquals(full, full.adding(home))
        assertEquals(SavedPlace.NAME_LENGTH, SavedPlace.of("  " + "a".repeat(60), 0, 0).name.length)
        assertEquals("Pinned spot", SavedPlace.of(" ", 0, 0).label("en"))
    }

    @Test
    fun removingAPlaceEndsItsChoices() {
        val ends =
            TripEnds()
                .adding(home)
                .leaving(sf, place("home", minutes = 9))
                .going(sf, ToChoice.Place(PlaceChoice("home", GettingThere.Walk)))
                .going(alameda, ToChoice.Terminal)
                .removing("home")
        assertTrue(ends.from.isEmpty())
        assertEquals(mapOf<String, ToChoice>(alameda to ToChoice.Terminal), ends.to)
        assertNull(ends.ownMinutes("home", sf, PlaceLeg.To))
    }

    // Above FROM

    private fun from(
        ends: TripEnds,
        settings: AppSettings = EndsDemo.typed,
        on: Boolean = false,
    ): FromEnd {
        val inputs = EndsDemo.inputs(ends, settings.copy(useLocation = on), TripDemo.downtown.takeIf { on })
        return inputs.fromEnd(checkNotNull(inputs.ends), sf)
    }

    @Test
    fun aboveFrom() {
        assertEquals(FromEnd.Unset, from(TripEnds(), EndsDemo.untimed))
        assertEquals(FromEnd.Own(15), from(TripEnds()))
        assertEquals(FromEnd.Here, from(TripEnds(), EndsDemo.untimed, on = true))
        assertEquals(FromEnd.Own(15), from(TripEnds(), on = true), "Custom time")
        // Custom time with nothing typed counts the default.
        val custom = EndsDemo.untimed.copy(terminals = mapOf(sf to TerminalTime(ownTime = true)))
        assertEquals(FromEnd.Own(10), from(TripEnds(), custom, on = true))
        // The × stops using the typed time and keeps it.
        val off = TripEnds().leaving(sf, FromChoice.None)
        assertEquals(FromEnd.Unset, from(off))
        assertEquals(FromEnd.Unset, from(off, on = true))
        assertEquals(FromEnd.Own(15), from(off.leaving(sf, null)))
    }

    @Test
    fun aPlaceCountsTheTablesMinutesElseTheRiders() {
        val walk = assertIs<FromEnd.Place>(from(EndsDemo.fromHome))
        assertEquals(home, walk.place)
        assertTrue(walk.minutes!! in 5..60)
        // Without a table: none, until the rider picks their own, which is remembered for that place and terminal.
        val inputs = EndsDemo.inputs()

        fun bare(ends: TripEnds) = inputs.fromEnd(EndsInputs(ends, null), sf)
        assertEquals(FromEnd.Place(home, GettingThere.Walk, null), bare(EndsDemo.fromHome))
        val own = EndsDemo.fromHome.leaving(sf, place("home", GettingThere.Other, 25))
        assertEquals(FromEnd.Place(home, GettingThere.Other, 25), bare(own))
        val again = own.leaving(sf, place("home"))
        assertEquals(FromEnd.Place(home, GettingThere.Other, 25), bare(again))
        assertEquals(walk, from(again))
    }

    @Test
    fun aLengthIsHeardInFull() {
        assertEquals("Work, 12 minutes walk from the ferry", EndsText.heard("Work · 12 min walk from the ferry", "en"))
        assertEquals("1 minute to the ferry", EndsText.heard("1 min to the ferry", "en"))
        assertEquals("15 minutes earlier", EndsText.heard("15 minutes earlier", "en"))
        for (lang in listOf("en", "es", "tl", "vi", "zh-Hans", "zh-Hant")) {
            for (mode in listOf(GettingThere.Walk, GettingThere.Bike, GettingThere.Drive, GettingThere.Other)) {
                for (leg in PlaceLeg.entries) {
                    val heard = EndsText.heard(EndsText.minutes(15, mode, leg, lang), lang)
                    assertTrue(tr(lang, "arrive.spoken.min", "n" to 15) in heard, "$lang $heard")
                }
            }
        }
    }

    // Below TO

    @Test
    fun theFirstPlaceBelowTo() {
        assertEquals(ToChoice.Terminal, TripEnds().goingTo(sf, null))
        assertEquals(ToChoice.Usual, TripEnds().goingTo(sf, 12))
        val leaves = EndsDemo.fromHome
        assertEquals(ToChoice.Place(PlaceChoice("home", GettingThere.Walk)), leaves.goingTo(sf, 12))
        assertEquals(ToChoice.Terminal, leaves.going(sf, ToChoice.Terminal).goingTo(sf, 12))
    }

    @Test
    fun minutesAfterTheFerry() {
        val set = EndsInputs(EndsDemo.places, DemoTravel.table)
        assertEquals(20, set.toEnd(ToChoice.Minutes(20), alameda, "normal", null).minutes)
        assertEquals(ToEnd.Usual(14), set.toEnd(ToChoice.Usual, alameda, "normal", 14))
        assertEquals(ToEnd.Terminal, set.toEnd(ToChoice.Usual, alameda, "normal", null))
        assertEquals(ToEnd.Terminal, set.toEnd(ToChoice.Place(PlaceChoice("gone", GettingThere.Walk)), alameda, "normal", null))
    }

    // The time

    @Test
    fun aTimeBelongsToOneTripUntilItPasses() {
        val ends = TripEnds(time = ArriveTime(now.plusSeconds(3600), now, sf, alameda))
        assertNotNull(ends.time(sf, alameda, now))
        assertNull(ends.time(alameda, sf, now))
        assertNull(ends.time(sf, alameda, now.plusSeconds(3600)))
        assertEquals(ends, ends.only(sf, alameda))
        assertNull(ends.only(alameda, sf).time)
    }

    @Test
    fun theFirstTimeIsAFullHourAtLeastAnHourAway() {
        fun clock(t: String) = clockTime(TripEnds.firstTime(parseInstant("2026-12-07T$t-08:00")), zone, ClockFormat.H24)
        assertEquals("18:00", clock("16:48:00"))
        assertEquals("18:00", clock("17:00:00"))
        assertEquals("19:00", clock("17:00:01"))
    }

    @Test
    fun stepsWrapToTheNextTimeTheClockReadsIt() {
        val at = parseInstant("2026-12-07T17:00:00-08:00")
        assertEquals(parseInstant("2026-12-08T16:45:00-08:00"), TripEnds.step(at, -15, now, zone))
        assertEquals(parseInstant("2026-12-07T17:15:00-08:00"), TripEnds.step(at, 15, now, zone))
    }

    // The answer

    @Test
    fun leavingFromAPlaceNamesIt() {
        val named = EndsDemo.places.leaving(sf, place("home", GettingThere.Other, 20))
        assertEquals(
            "Leave Home in 7 min",
            EndsDemo
                .state(EndsDemo.inputs(named))
                .answer
                ?.text
                ?.headline,
        )
        val spot = TripEnds().adding(SavedPlace("x", "", 0, 0)).leaving(sf, place("x", GettingThere.Other, 20))
        assertEquals(
            "Leave in 7 min",
            EndsDemo
                .state(EndsDemo.inputs(spot))
                .answer
                ?.text
                ?.headline,
        )
    }

    @Test
    fun withNoMinutesTheAnswerIsUntimed() {
        val nowhere = TripEnds().adding(SavedPlace("x", "Far", 0, 0)).leaving(sf, place("x"))
        for (ends in listOf(TripEnds().leaving(sf, FromChoice.None), nowhere)) {
            assertEquals(AnswerState.Untimed, EndsDemo.state(EndsDemo.inputs(ends)).answer?.state)
        }
        val typed = EndsDemo.inputs()
        assertEquals(
            "Leave here in 12 min",
            EndsDemo
                .state(typed)
                .answer
                ?.text
                ?.headline,
        )
        assertEquals(EndsDemo.state(typed.copy(ends = null)).answer, EndsDemo.state(typed).answer, "nothing set changes nothing")
    }

    @Test
    fun aTimeChoosesTheBoatAndListsItsRows() {
        val s = EndsDemo.state(EndsDemo.inputs(EndsDemo.by("19:00")))
        assertEquals("6:05", s.answer?.primary?.let { clockTime(parseInstant(it.sailing.scheduledDeparture), zone, ClockFormat.H12) })
        val arrive = assertNotNull(s.ends?.arrive)
        assertNotNull(arrive.there)
        assertNull(arrive.problem)
        assertTrue(s.there)
        assertEquals(4, s.rows.size)
        assertEquals(s.answer, s.ends?.untapped)
        // The time passes: the next boat again.
        val after = EndsDemo.state(EndsDemo.inputs(EndsDemo.by("19:00"), at = parseInstant("2026-12-07T19:00:00-08:00")))
        assertNull(after.ends?.time)
        assertFalse(after.there)
    }

    @Test
    fun aTimeThatCannotBeMetSaysSoAndTheSoonest() {
        val s = EndsDemo.state(EndsDemo.inputs(EndsDemo.by("17:30")))
        val problem = assertNotNull(s.ends?.arrive?.problem)
        assertEquals("It's too late to be there by 5:30", problem.title.text)
        assertNotNull(problem.soonest)
        assertTrue(problem.title.spoken in s.panelSpoken)
    }

    @Test
    fun aTimeWithNoMinutesAfterTheFerryKeepsTheNextBoat() {
        val far = TripEnds().adding(SavedPlace("x", "Far", 0, 0)).going(alameda, ToChoice.Place(PlaceChoice("x", GettingThere.Walk)))
        val s = EndsDemo.state(EndsDemo.inputs(EndsDemo.by("19:00", far)))
        assertNotNull(s.ends?.time)
        assertNull(s.ends?.arrive)
        assertEquals("Leave here in 12 min", s.answer?.text?.headline)
        assertEquals("Far · Set the minutes", EndsText.going(s.ends!!.to, "en"))
    }

    @Test
    fun aTappedBoatKeepsTheTimesOwnAnswerBesideIt() {
        val inputs = EndsDemo.inputs(EndsDemo.by("19:00"))
        val s = EndsDemo.state(inputs)
        val other = s.rows.first { it.sailingId != s.answer?.primary?.sailingId }.sailingId
        val tapped = EndsDemo.state(inputs.copy(picked = PickedBoat(sf, alameda, other)))
        assertEquals(other, tapped.answer?.primary?.sailingId)
        assertEquals(s.answer, tapped.ends?.untapped)
        assertTrue(tapped.ends!!.picked)
    }
}
