package dev.whenboat.app.here

import dev.whenboat.app.data.BundledTimetable
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.LocationGrant
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.TravelTable
import kotlinx.coroutines.runBlocking
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File
import java.io.FileInputStream
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/**
 * The FROM picker's `Near you` rows through [HereState.nearYou] (:core
 * `nearYou`, commute-model.md "Near you: the picker's closest terminals") on the shipped travel
 * table and the shipped catalog. near/cases.json pins these two public points
 * on the table's own cells (`alameda-city-hall`, `bohol-circle-gate`), so the
 * rows are the fixtures'. The rows follow the fix the hold used, kept in
 * memory beside it; they never change a trip. Skipped while either isn't shipped.
 * Robolectric: the bundle's reader is android.util.JsonReader.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class NearYouTest {
    private val assets = File(System.getProperty("user.dir"), "src/main/assets")
    private val t0: Instant = parseInstant("2026-12-07T16:40:00-08:00")

    private fun table(): TravelTable {
        assumeTrue("not shipped yet", File(assets, "travel/sfbay-travel.deflate").isFile)
        val bundled = BundledTravelTable({ name -> File(assets, name).takeIf { it.isFile }?.inputStream() }, "sfbay")
        return assertNotNull(runBlocking { bundled.table() })
    }

    /** Every terminal WhenBoat's picker lists under `All terminals`. */
    private fun catalog(): List<String> {
        val asset = File(assets, "timetable/sfbay-snapshot.deflate")
        assumeTrue("not shipped yet", asset.isFile)
        val snapshot = assertNotNull(BundledTimetable("sfbay") { FileInputStream(asset) }.read { emptySet() }).toSnapshot()
        return snapshot.boardingTerminals.map { it.id }
    }

    private fun fix(
        latE6: Long,
        lonE6: Long,
        at: Instant = t0,
        accuracy: Double = 15.0,
        speed: Double? = null,
    ) = Fix(latE6, lonE6, accuracy, speed, at)

    private fun HereState.at(
        f: Fix,
        table: TravelTable,
        now: Instant = f.observedAt,
    ) = located(f, table, null, now, LocationGrant.Precise)

    @Test
    fun alamedaCityHallListsTheFourAlamedaTerminalsTheHoldsCandidatesFirst() {
        val table = table()
        val s = HereState.Empty.at(fix(CITY_HALL_LAT, CITY_HALL_LON), table)
        assertEquals(listOf(BOHOL, SEAPLANE, MAIN), s.located()?.candidates)
        assertEquals(ALAMEDA, s.nearYou(table, LocationGrant.Precise, catalog()))
    }

    @Test
    fun theRowsFollowTheFixTheHoldUsedAMovingImpreciseOrStaleFixChangesNothing() {
        val table = table()
        val listed = catalog()
        var s = HereState.Empty.at(fix(CITY_HALL_LAT, CITY_HALL_LON), table)
        s = s.at(fix(BOHOL_LAT, BOHOL_LON, t0.plusSeconds(30), speed = 5.0), table)
        assertEquals(ALAMEDA, s.nearYou(table, LocationGrant.Precise, listed))
        s = s.at(fix(BOHOL_LAT, BOHOL_LON, t0.plusSeconds(60), accuracy = 45.0), table)
        assertEquals(ALAMEDA, s.nearYou(table, LocationGrant.Precise, listed))
        // Ten minutes on, a stale reading: still the first fix's rows, read at the time it was taken.
        s = s.at(fix(BOHOL_LAT, BOHOL_LON, t0.plusSeconds(400)), table, now = t0.plusSeconds(600))
        assertEquals(ALAMEDA, s.nearYou(table, LocationGrant.Precise, listed))
    }

    @Test
    fun aFixTheHoldActsOnReplacesThemTheGatesOwnTerminalFirst() {
        val table = table()
        val listed = catalog()
        var s = HereState.Empty.at(fix(BOHOL_LAT, BOHOL_LON), table)
        // A close terminal waits for its second fix: nothing located yet, so no rows.
        assertNull(s.located())
        assertEquals(emptyList(), s.nearYou(table, LocationGrant.Precise, listed))
        s = s.at(fix(BOHOL_LAT, BOHOL_LON, t0.plusSeconds(21)), table)
        assertEquals(BOHOL, s.located()?.terminal)
        assertEquals(listOf(BOHOL, OAKLAND, MAIN, SEAPLANE), s.nearYou(table, LocationGrant.Precise, listed))
        // Woodstock's two docks: both would be rows, so there is no group.
        assertEquals(emptyList(), s.nearYou(table, LocationGrant.Precise, listOf(BOHOL, JACK_LONDON)))
    }

    @Test
    fun noneWithoutThePreciseGrantAndNoneOnceTheHoldIsGone() {
        val table = table()
        val listed = catalog()
        val s = HereState.Empty.at(fix(CITY_HALL_LAT, CITY_HALL_LON), table)
        assertEquals(emptyList(), s.nearYou(table, LocationGrant.Denied, listed))
        assertEquals(emptyList(), s.nearYou(table, LocationGrant.Approximate, listed))
        // Candidates only: showing the screen drops them, and the rows with them.
        assertEquals(emptyList(), s.shownNear(t0.plusSeconds(60)).nearYou(table, LocationGrant.Precise, listed))
    }

    private companion object {
        /** Alameda City Hall, a public landmark in central Alameda. */
        const val CITY_HALL_LAT = 37_765_200L
        const val CITY_HALL_LON = -122_242_800L

        /** The Bohol Circle Dock gate. */
        const val BOHOL_LAT = 37_791_950L
        const val BOHOL_LON = -122_278_450L

        const val BOHOL = "alameda-bohol-circle"
        const val SEAPLANE = "alameda-seaplane"
        const val MAIN = "main-street-alameda"
        const val JACK_LONDON = "jack-london-water-shuttle"
        const val OAKLAND = "oakland"
        val ALAMEDA = listOf(BOHOL, SEAPLANE, MAIN, "harbor-bay")
    }
}
