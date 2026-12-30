package dev.whenboat.app

import dev.whenboat.app.data.Fetch
import dev.whenboat.app.data.PlaceRouter
import dev.whenboat.app.data.TravelReply
import dev.whenboat.app.data.WhenBoatApi
import dev.whenboat.app.trips.PlaceRoutes
import dev.whenboat.app.trips.RouteQuestion
import dev.whenboat.core.engine.PlaceLeg
import dev.whenboat.core.engine.RoutedPath
import dev.whenboat.core.engine.RoutedPaths
import dev.whenboat.core.model.TelemetryBatch
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** The question about a pin (docs/domain/travel-router.md): what it holds, and when it isn't asked. */
@OptIn(ExperimentalCoroutinesApi::class)
class PlaceRouterTest {
    private val asked = mutableListOf<Pair<String, String>>()
    private var reply: TravelReply = TravelReply.Ok(ANSWER)
    private var elapsed = 0L
    private val api =
        object : WhenBoatApi {
            override suspend fun get(
                path: String,
                etag: String?,
            ): Fetch = Fetch.Failed("not here")

            override suspend fun postTelemetry(batch: TelemetryBatch) = false

            override suspend fun travel(
                path: String,
                body: String,
            ): TravelReply {
                asked += path to body
                delay(10)
                return reply
            }
        }
    private val home = RouteQuestion(37_789_612, -122_396_431, "sf-ferry-building", PlaceLeg.To)
    private val back = home.copy(leg = PlaceLeg.After)
    private val walk = RoutedPaths(RoutedPath(60, 80), RoutedPath(90, 120))
    private val routes = PlaceRoutes(walk, null, null)

    private fun TestScope.router() = PlaceRouter(api, "sfbay", this) { elapsed }

    @Test
    fun sendsTheRoundedPointTheTerminalAndTheDirectionInTheBody() =
        runTest {
            assertEquals(routes, router().ask(home))
            router().ask(back)
            assertEquals(
                listOf("to", "from").map {
                    "/v1/regions/sfbay/travel" to
                        """{"terminal":"sf-ferry-building","direction":"$it","point":"37.7895,-122.3965"}"""
                },
                asked,
            )
        }

    @Test
    fun theSameQuestionWhileOneIsOutIsOneRequest() =
        runTest {
            val router = router()
            assertEquals(listOf(routes, routes), List(2) { async { router.ask(home) } }.awaitAll())
            assertEquals(1, asked.size)
        }

    @Test
    fun asksOneAtATimeAndDropsTheNextWhenTheServiceWantsQuiet() =
        runTest {
            reply = TravelReply.Later(300)
            val router = router()
            assertEquals(listOf(null, null), listOf(home, back).map { async { router.ask(it) } }.awaitAll())
            assertEquals(1, asked.size)
        }

    @Test
    fun neverSendsAQuestionTheRiderTakesBackWhileItWaitsItsTurn() =
        runTest {
            val router = router()
            var still = true
            val first = async { router.ask(home) }
            val next = async { router.ask(back) { still } }
            runCurrent()
            still = false
            assertEquals(listOf(routes, null), listOf(first, next).awaitAll())
            assertEquals(1, asked.size)
            assertEquals(routes, router.ask(back))
        }

    @Test
    fun waitsAsLongAsTheServiceWants() =
        runTest {
            for ((says, seconds) in listOf(60L to 60L, 7_200L to 7_200L, 9_999_999L to 86_400L, null to 60L)) {
                elapsed = 0
                asked.clear()
                reply = TravelReply.Later(says)
                val router = router()
                assertNull(router.ask(home))
                elapsed = seconds * 1_000 - 1
                assertNull(router.ask(back))
                assertEquals(1, asked.size)
                reply = TravelReply.Ok(ANSWER)
                elapsed++
                assertEquals(routes, router.ask(home))
            }
        }

    @Test
    fun aPlaceItDoesNotCoverIsNotAskedAboutAgain() =
        runTest {
            val router = router()
            reply = TravelReply.Refused
            assertNull(router.ask(home))
            assertNull(router.ask(home))
            assertEquals(1, asked.size)
            reply = TravelReply.Ok(ANSWER)
            assertEquals(routes, router.ask(back))
        }

    @Test
    fun anAnswerItCannotReadIsNone() {
        assertEquals(routes, PlaceRoutes.read(ANSWER))
        assertNull(PlaceRoutes.read("""{"walk":null,"bike":null}"""))
        assertNull(PlaceRoutes.read("""{"walk":{"quickest":1},"bike":null,"drive":null}"""))
        assertNull(PlaceRoutes.read(ANSWER.replace("90", "-90")))
        assertNull(PlaceRoutes.read("<html>"))
    }

    private companion object {
        const val ANSWER =
            """{"apiVersion":1,"walk":{"quickest":{"seconds":60,"meters":80},"slowest":{"seconds":90,"meters":120}},""" +
                """"bike":null,"drive":null}"""
    }
}
