package dev.whenboat.app

import dev.whenboat.app.data.Fetch
import dev.whenboat.app.data.FoundPlace
import dev.whenboat.app.data.PlaceSearch
import dev.whenboat.app.data.SearchReply
import dev.whenboat.app.data.TravelReply
import dev.whenboat.app.data.WhenBoatApi
import dev.whenboat.core.engine.DirectionsPoint
import dev.whenboat.core.model.TelemetryBatch
import kotlinx.coroutines.test.runTest
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** The question about a typed address (docs/domain/address-search.md): what it holds, and what is made of the answer. */
class PlaceSearchTest {
    private val asked = mutableListOf<Pair<String, String>>()
    private var reply: TravelReply = TravelReply.Later()
    private val api =
        object : WhenBoatApi {
            override suspend fun get(
                path: String,
                etag: String?,
            ): Fetch = Fetch.Failed("not here")

            override suspend fun postTelemetry(batch: TelemetryBatch) = false

            override suspend fun search(
                path: String,
                body: String,
            ): TravelReply {
                asked += path to body
                return reply
            }
        }
    private val search = PlaceSearch(api, "sfbay")

    @Test
    fun sendsTheTextInTheBodyAndNothingElse() =
        runTest {
            search.ask("1355 \"mark\"")
            assertEquals(listOf("/v1/regions/sfbay/search" to """{"text":"1355 \"mark\""}"""), asked)
            search.ask("a".repeat(500))
            assertEquals("""{"text":"${"a".repeat(120)}"}""", asked.last().second)
            search.ask("a".repeat(119) + "𠮷崎")
            assertEquals("""{"text":"${"a".repeat(119)}𠮷"}""", asked.last().second)
        }

    @Test
    fun readsWhatItFindsAndLeavesOutWhatItCannot() =
        runTest {
            reply =
                TravelReply.Ok(
                    """{"apiVersion":1,"region":"sfbay","attribution":"© them","results":[
                    {"kind":"planet","name":"Mars","detail":"","lat":1,"lon":1},
                    {"kind":"place","name":"","detail":"","lat":1,"lon":1},
                    {"kind":"place","name":"Far","detail":"","lat":1,"lon":900},
                    {"kind":"near","name":"40 Grant Avenue","detail":"San Francisco","lat":37.7873,"lon":-122.4048}]}""",
                )
            val place = FoundPlace(FoundPlace.Kind.Near, "40 Grant Avenue", "San Francisco", DirectionsPoint(37_787_300, -122_404_800))
            assertEquals(SearchReply.Found(listOf(place), "© them"), search.ask("40 grant"))
            assertTrue(place.rough)
        }

    @Test
    fun namesAPlaceByTheWordsThatFitAndNeverByAnotherNumber() {
        fun named(
            name: String,
            kind: FoundPlace.Kind = FoundPlace.Kind.Address,
        ) = FoundPlace(kind, name, "", DirectionsPoint(0, 0)).placeName(24)
        assertEquals("2263 Santa Clara Avenue", named("2263 Santa Clara Avenue"))
        assertEquals("2020 Martin Luther King", named("2020 Martin Luther King Jr Way"))
        assertEquals("a".repeat(24), named("a".repeat(30)))
        // A character of two units stays whole.
        assertEquals("界".repeat(23) + "𠮷", named("界".repeat(23) + "𠮷崎"))
        assertEquals("", named("1323 Market Street", FoundPlace.Kind.Near))
    }

    @Test
    fun tellsNoSearchHereFromNotNow() =
        runTest {
            assertEquals(SearchReply.Down, search.ask("pier"))
            reply = TravelReply.Ok("<html>")
            assertEquals(SearchReply.Down, search.ask("pier"))
            assertTrue(search.offered)
            reply = TravelReply.Refused
            assertEquals(SearchReply.None, search.ask("pier"))
            assertFalse(search.offered)
        }
}
