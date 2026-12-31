package dev.whenboat.app

import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.trips.ArriveTime
import dev.whenboat.app.trips.FromChoice
import dev.whenboat.app.trips.PlaceChoice
import dev.whenboat.app.trips.PlaceRoutes
import dev.whenboat.app.trips.RouteQuestion
import dev.whenboat.app.trips.SavedPlace
import dev.whenboat.app.trips.ToChoice
import dev.whenboat.app.trips.TripEnds
import dev.whenboat.app.trips.TripStore
import dev.whenboat.app.trips.answered
import dev.whenboat.app.ui.EndsInputs
import dev.whenboat.app.ui.EndsText
import dev.whenboat.app.ui.FromEnd
import dev.whenboat.app.ui.PickedBoat
import dev.whenboat.app.ui.PlaceTable
import dev.whenboat.app.ui.ThereRows
import dev.whenboat.app.ui.ToEnd
import dev.whenboat.app.ui.fromEnd
import dev.whenboat.app.ui.likelyMode
import dev.whenboat.app.ui.placeTime
import dev.whenboat.app.ui.slowest
import dev.whenboat.app.ui.toEnd
import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.PlaceLeg
import dev.whenboat.core.engine.RoutedPath
import dev.whenboat.core.engine.RoutedPaths
import dev.whenboat.core.engine.clockTime
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.tr
import dev.whenboat.core.model.TravelTable
import kotlinx.coroutines.test.runTest
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNotEquals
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
    fun aNameIsOneLineWithNoCharacterCutInHalf() {
        val letters = "a".repeat(23)
        for (last in listOf("⛵", "\uD83D\uDEA2", "e\u0301", "\uD83C\uDDFA\uD83C\uDDF8")) {
            assertEquals(letters + last, SavedPlace.of("$letters${last}b", 0, 0).name)
            assertEquals(letters + last, SavedPlace.cut("$letters${last}b"))
        }
        assertEquals("My house", SavedPlace.of(" My \n  house ", 0, 0).name)
        assertEquals(letters, SavedPlace.of("$letters bc", 0, 0).name)
        // What is typed so far keeps its last space.
        assertEquals("My ", SavedPlace.cut("My "))
    }

    /** A rider who moved house: Home is the new spot wherever it is used, and the old spot's minutes go. */
    @Test
    fun aPinWithTheNameOfASavedPlaceMovesIt() {
        val before =
            EndsDemo.places
                .leaving(sf, place("home", GettingThere.Other, 20))
                .leaving(alameda, place("work", GettingThere.Other, 7))
                .going(sf, ToChoice.Place(PlaceChoice("home", GettingThere.Bike, 9)))
        val pin = SavedPlace.of("Home", EndsDemo.work.latE6, EndsDemo.work.lonE6).copy(asks = true)
        val stored = before.stored(pin)
        assertEquals(pin.copy(id = "home"), stored)
        for (moved in listOf(before.adding(pin), before.adding(stored))) {
            assertEquals(listOf(stored, EndsDemo.work), moved.places)
            assertEquals(place("home", GettingThere.Other), moved.from[sf])
            assertEquals(ToChoice.Place(PlaceChoice("home", GettingThere.Bike)), moved.to[sf])
            assertEquals(mapOf("work|to|$alameda" to 7), moved.minutes)
            assertEquals(before.from[alameda], moved.from[alameda])
        }
        // The minutes went, so the place has its likely way in place of a question.
        val from = assertIs<FromEnd.Place>(EndsDemo.inputs().fromEnd(EndsInputs(before.adding(pin), DemoTravel.table), sf))
        assertEquals(GettingThere.Drive, from.mode)
        assertNotNull(from.minutes)
    }

    @Test
    fun aMovedPlaceIsNotOneMoreAndAPinWithNoNameIs() {
        val full = (0 until 12).fold(TripEnds()) { e, i -> e.adding(SavedPlace("$i", "P$i", 0, 0)) }
        assertEquals(
            listOf(5),
            full
                .adding(SavedPlace("new", "P3", 5, 0))
                .places
                .map { it.latE6 }
                .filter { it != 0 },
        )
        val spots = TripEnds().adding(SavedPlace("a", "", 0, 0)).adding(SavedPlace("b", "", 1, 0))
        assertEquals(listOf("a", "b"), spots.places.map { it.id })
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

    /** The minutes to the ferry are not the way back from it: the place's likely way is. */
    @Test
    fun theWayBackDoesNotAskForTheMinutesToTheFerry() {
        fun back(ends: TripEnds) = EndsInputs(ends, DemoTravel.table).goingTo(sf, "normal", null)
        val own = EndsDemo.places.leaving(sf, place("home", GettingThere.Other, 20))
        assertEquals(ToChoice.Place(PlaceChoice("home", GettingThere.Walk)), back(own))
        val work = EndsDemo.places.leaving(sf, place("work", GettingThere.Other, 20))
        assertEquals(ToChoice.Place(PlaceChoice("work", GettingThere.Drive)), back(work))
        val end = assertIs<ToEnd.Place>(EndsInputs(own, DemoTravel.table).toEnd(own.goingTo(sf, null), sf, "normal", null))
        assertEquals(GettingThere.Walk, end.mode)
        assertNotNull(end.minutes)
        // Minutes they gave it this way too, and a choice of their own, stay.
        val both = own.going(sf, ToChoice.Place(PlaceChoice("home", GettingThere.Other, 9)))
        val kept = ToChoice.Place(PlaceChoice("home", GettingThere.Other, 9))
        assertEquals(kept, back(both))
        assertEquals(kept, back(both.copy(to = emptyMap())))
        // No way has a time: a walk, and the sheet asks for the minutes.
        val far = TripEnds().adding(SavedPlace("x", "Far", 0, 0)).leaving(sf, place("x", GettingThere.Other, 20))
        assertEquals(ToChoice.Place(PlaceChoice("x", GettingThere.Walk)), back(far))
    }

    /** Too far to walk, and the only road crosses a toll bridge. */
    @Test
    fun aPlaceOnlyABikeReachesStartsOnBike() {
        val ride = RoutedPath(9_000, 12_000).let { PlaceRoutes(null, RoutedPaths(it, it), null) }
        val hill = SavedPlace("x", "Hill", 0, 0, asks = true, routes = mapOf("to|$sf" to ride))
        assertEquals(GettingThere.Bike, likelyMode(hill, sf, PlaceLeg.To, PlaceTable(DemoTravel.table), "normal"))
        assertEquals(GettingThere.Other, likelyMode(hill, sf, PlaceLeg.After, PlaceTable(DemoTravel.table), "normal"))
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
        assertNotNull(ends.time(alameda, now))
        assertNull(ends.time(sf, now))
        assertNull(ends.time(alameda, now.plusSeconds(3600)))
        assertEquals(ends, ends.only(alameda))
        assertNull(ends.only(sf).time)
    }

    @Test
    fun aRenamedTerminalKeepsWhatWasSetUnderTodaysId() {
        val ends =
            TripEnds()
                .leaving("old-a", place("x", minutes = 5))
                .leaving("old-b", FromChoice.None)
                .going("new", ToChoice.Terminal)
                .going("old-a", ToChoice.Usual)
                .following { if (it.startsWith("old")) "new" else it }
        assertEquals(mapOf<String, FromChoice>("new" to place("x", minutes = 5)), ends.from)
        assertEquals(mapOf<String, ToChoice>("new" to ToChoice.Terminal), ends.to)
        assertEquals(5, ends.ownMinutes("x", "new", PlaceLeg.To))
    }

    // The answer

    /** Located too far away, then a start with no minutes: a reminder begins at the usual ones. */
    @Test
    fun withNoMinutesAReminderTakesNothingFromWhereTheyAre() {
        val far = TripEnds().adding(SavedPlace("x", "Far", 0, 0)).leaving(sf, place("x"))
        val on = EndsDemo.typed.copy(useLocation = true, terminals = mapOf(sf to TerminalTime(typedMinutes = 15)))
        for (ends in listOf(TripEnds().leaving(sf, FromChoice.None), far)) {
            for (spot in listOf(TripDemo.downtown, TripDemo.outOfTown)) {
                val inputs = EndsDemo.inputs(ends, on, spot)
                val here = EndsDemo.state(inputs.copy(ends = EndsInputs(TripEnds(), DemoTravel.table)))
                val plan = assertNotNull(EndsDemo.state(inputs).planShown(sf, alameda))
                assertEquals(15, plan.accessMinutes)
                assertNull(plan.tooFar)
                assertFalse(plan.unplaced)
                assertNotEquals(here.leavePlan, plan)
                assertTrue(EndsDemo.state(inputs).startsElsewhere(sf, alameda))
            }
        }
    }

    @Test
    fun fromAPlaceTheNextBoatAndTheDirectionsAreThePlaces() {
        val home = EndsDemo.places.leaving(sf, place("home", GettingThere.Other, 40))
        val s = EndsDemo.state(EndsDemo.inputs(home))
        assertEquals(s.answer?.primary?.sailingId, s.nextAnswer?.primary?.sailingId)
        val drive = EndsDemo.places.leaving(sf, place("home", GettingThere.Drive))
        val map = assertNotNull(EndsDemo.state(EndsDemo.inputs(drive)).directions).googleMaps
        assertTrue("travelmode=driving" in map, map)
    }

    @Test
    fun theLongestWayFromAPlaceCoversEveryWayAndTheMinutesInUse() {
        fun slowest(
            inUse: Int?,
            table: TravelTable?,
            own: Int? = null,
        ) = FromEnd.Place(home, GettingThere.Walk, inUse).slowest(sf, PlaceTable(table), "normal", own)
        val most = assertNotNull(slowest(null, DemoTravel.table))
        assertEquals(most, slowest(1, DemoTravel.table))
        assertEquals(most + 30, slowest(most + 30, DemoTravel.table))
        assertEquals(20, slowest(20, null))
        assertNull(slowest(null, null))
        // The rider's own minutes count while another way is in use.
        assertEquals(most + 40, slowest(1, DemoTravel.table, own = most + 40))
        assertEquals(45, slowest(null, null, own = 45))
    }

    /** One operator's gates are in the table: where the pair's boats use another's, only the rider's own minutes count. */
    @Test
    fun aTerminalTwoOperatorsShareHasNoTableMinutesForTheOther() {
        val route = assertNotNull(EndsDemo.state(EndsDemo.inputs()).route)
        val shared =
            route.copy(
                from = route.from.copy(operator = "a", operators = listOf("a", "b")),
                to = route.to.copy(operator = "b", operators = listOf("b")),
            )
        val set = EndsInputs(EndsDemo.fromHome, DemoTravel.table).on(shared)
        assertFalse(set.tableAt(sf).covers)
        assertTrue(set.tableAt(alameda).covers)
        assertNull(assertIs<FromEnd.Place>(EndsDemo.inputs().fromEnd(set, sf)).minutes)
        assertNull(set.toEnd(ToChoice.Place(PlaceChoice("home", GettingThere.Walk)), sf, "normal", null).minutes)
        assertEquals(9, set.toEnd(ToChoice.Place(PlaceChoice("home", GettingThere.Other, 9)), sf, "normal", null).minutes)
    }

    /** 1,000 m is 16 minutes at most, plus the terminal's crossing. */
    private val routes = RoutedPath(700, 1_000).let { PlaceRoutes(RoutedPaths(it, it), null, null) }
    private val question = RouteQuestion(home.latE6, home.lonE6, sf, PlaceLeg.To)
    private val pinned = EndsDemo.fromHome.copy(places = listOf(home.copy(asks = true), EndsDemo.work))

    @Test
    fun aPinIsAskedAboutUntilTheRouterAnswersAndAnOlderPlaceNever() {
        fun questions(ends: TripEnds) = assertNotNull(EndsDemo.state(EndsDemo.inputs(ends)).ends).questions(sf, alameda)
        assertEquals(listOf(question), questions(pinned))
        assertEquals(emptyList(), questions(pinned.answered(question, routes)))
        assertEquals(emptyList(), questions(EndsDemo.fromHome))
        assertEquals(EndsDemo.fromHome, EndsDemo.fromHome.answered(question, routes))
    }

    @Test
    fun theRoutersMinutesComeBeforeTheTablesAlsoAtOtherGates() {
        val place = pinned.answered(question, routes).places.first()
        val crossing = assertNotNull(DemoTravel.table.terminals[sf]).crossingDelayMinutes
        for (covers in listOf(true, false)) {
            val walk = PlaceChoice("home", GettingThere.Walk)
            assertEquals(
                16 + crossing,
                placeTime(walk, place, sf, PlaceLeg.To, PlaceTable(DemoTravel.table, covers), "normal").minutes,
            )
        }
    }

    @Test
    fun theRoutersAnswerSurvivesTheFileAndARenamedTerminal() =
        runTest {
            val ends = pinned.answered(question, routes)
            store().update { it.copy(ends = ends) }
            assertEquals(ends, store().load().ends)
            val renamed = ends.following { if (it == sf) "new" else it }
            assertEquals(mapOf("to|new" to routes), renamed.places.first().routes)
        }

    @Test
    fun aBoatWithNoArrivalStaysInTheTableWithoutOne() {
        val inputs = EndsDemo.inputs(EndsDemo.by("19:00"))
        val s = EndsDemo.state(inputs)
        val arrive = assertNotNull(s.ends?.arrive)
        val answer = assertNotNull(s.answer)
        val without = arrive.copy(rows = arrive.rows.filter { it.sailingId != s.rows[2].sailingId })
        val rows = ThereRows(without).around(answer.rows, s.rows[1].sailingId)
        assertEquals(s.rows.map { it.sailingId }, rows.map { it.sailingId })
        assertNull(rows[2].arrival)
        assertNull(rows[2].arrivalSpoken)
        assertNotNull(rows[1].arrival)
        // Not one arrival is known: the boats still show.
        val none = assertNotNull(ThereRows.of(arrive.copy(rows = emptyList()), answer))
        assertTrue(none.around(answer.rows, s.rows[1].sailingId).all { it.arrival == null })
        assertNull(ThereRows.of(arrive.copy(rows = emptyList(), listed = emptyList()), answer))
    }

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
        assertEquals("It's too late to be there by 5:30 PM", problem.title.text)
        assertNotNull(problem.soonest)
        assertTrue(problem.title.spoken in s.panelSpoken)
        assertEquals("Can't make 5:30 PM", problem.row.text)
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
        assertNull(s.back)
        assertEquals("Show 6:05 ferry", tapped.back?.text, "the time's boat, not the next one")
    }
}
