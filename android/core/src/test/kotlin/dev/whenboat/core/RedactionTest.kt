package dev.whenboat.core

import dev.whenboat.core.engine.Band
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.Held
import dev.whenboat.core.engine.Here
import dev.whenboat.core.engine.HereStatus
import dev.whenboat.core.engine.HoldKey
import dev.whenboat.core.engine.TravelDemo
import dev.whenboat.core.engine.TravelLookup
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.nearDeparture
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.DepartureBoard
import kotlinx.serialization.json.jsonObject
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue

/**
 * The location types are in memory only (docs/domain/travel-time.md, "In
 * memory only"): their string forms are redacted, so string interpolation, a
 * log line, an exception or a `require` message never carries a position or
 * a band, and equality still works for tests.
 */
class RedactionTest {
    private val observed = parseInstant("2026-12-07T16:40:00-08:00")

    // Distinctive digits, as in the acceptance search (37.812345, -122.276543).
    private val fix = Fix(37_812_345, -122_276_543, 12.5, 1.25, observed)
    private val band = Band(11, 21, 6, observed, confident = true)
    private val held = Held(HoldKey("sf-ferry-building", TravelMode.Walk, 10), 21, band)
    private val here = Here(TravelMode.Walk, HereStatus.Band, band = band, other = band, held = held, demo = TravelDemo(true, true))

    private val digits = listOf("37812345", "122276543", "37.812345", "122.276543", "12.5", "1.25", "16:40", "00:40", "observedAt")

    private fun assertRedacted(
        expected: String,
        value: Any,
    ) {
        val forms = listOf(value.toString(), "$value", "${listOf(value)}", "${mapOf("k" to value)}", "${Result.success(value)}")
        forms.forEach { s ->
            assertTrue(s.contains(expected), s)
            digits.forEach { d -> assertFalse(s.contains(d), "$s contains $d") }
        }
    }

    @Test
    fun fixBandHoldAndHerePrintRedacted() {
        assertRedacted("Fix(redacted)", fix)
        assertRedacted("Band(redacted)", band)
        assertRedacted("Hold(redacted)", held)
        assertRedacted("Here(redacted)", here)
        // A lookup's result carries its band.
        assertRedacted("Band(redacted)", TravelLookup.Found(band, TravelDemo()))
    }

    @Test
    fun aRequireOrErrorMessageBuiltFromThemCarriesNoPosition() {
        val messages =
            listOf(
                runCatching { require(false) { "bad $fix" } },
                runCatching { error("bad $band $held") },
            ).map { it.exceptionOrNull()!!.message!! }
        messages.forEach { m -> digits.forEach { d -> assertFalse(m.contains(d), "$m contains $d") } }
    }

    @Test
    fun equalityAndHashingStillWork() {
        assertEquals(fix, fix.copy())
        assertEquals(fix.hashCode(), fix.copy().hashCode())
        assertNotEquals(fix, fix.copy(latE6 = 37_812_346))
        assertEquals(band, band.copy())
        assertNotEquals(band, band.copy(hiMinutes = 22))
        assertEquals(held, held.copy())
        assertEquals(here, here.copy())
    }

    /** `near` for holdBasis is the answer's own test: the typed primary departs today within 90 minutes. */
    @Test
    fun nearDepartureFollowsTheTypedPrimary() {
        fun near(id: String): Boolean {
            val s = Fixtures.load("scenarios/$id.json")
            val board = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), s["board"]!!)
            return nearDeparture(board, parseInstant(s["now"].str!!), Fixtures.plan(s["plan"]!!.jsonObject))
        }
        assertTrue(near("here-browse-farther"))
        assertTrue(near("here-tight"))
        // 15:04:30: the 4:35 departs after now + 90 min.
        assertFalse(near("here-beyond-horizon"))
        // 20:30: the next boat is tomorrow's.
        assertFalse(near("here-tomorrow-typed"))
    }
}
