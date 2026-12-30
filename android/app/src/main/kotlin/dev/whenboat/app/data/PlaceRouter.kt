// Asks the service how long the way is between a place the rider pinned and a
// terminal (docs/domain/travel-router.md). A question holds the rounded point,
// the terminal and the direction, and nothing about the rider. While there is
// no answer the travel table's minutes stand.
package dev.whenboat.app.data

import dev.whenboat.app.trips.PlaceRoutes
import dev.whenboat.app.trips.RouteQuestion
import dev.whenboat.core.engine.PlaceLeg
import dev.whenboat.core.engine.routerPoint
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.async
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.Serializable

/** What the service said to a question about a place. */
sealed interface TravelReply {
    data class Ok(
        val body: String,
    ) : TravelReply

    /** A place or a terminal it doesn't cover. */
    data object Refused : TravelReply

    /** No answer now; [seconds] is how long it asked to be left alone. */
    data class Later(
        val seconds: Long? = null,
    ) : TravelReply
}

@Serializable
internal data class TravelQuestion(
    val terminal: String,
    val direction: String,
    val point: String,
) {
    override fun toString(): String = "TravelQuestion(redacted)"
}

/** [elapsed] is a clock that only runs forward, in milliseconds. A question outlives the screen that asked it, in [scope]. */
class PlaceRouter(
    private val api: WhenBoatApi,
    private val region: String,
    private val scope: CoroutineScope,
    private val elapsed: () -> Long,
) {
    private val lock = Mutex()

    /** Questions go one after another: the router is slow with several at once. */
    private val turn = Mutex()
    private val asking = mutableMapOf<TravelQuestion, Deferred<PlaceRoutes?>>()
    private val refused = mutableSetOf<TravelQuestion>()
    private var quietUntil = Long.MIN_VALUE

    /**
     * The answer, or null: not now, or never. The same question while one is out is one request.
     * [still] is read when its turn comes: a question the rider no longer allows isn't sent.
     * Flow: docs/flows/arrive-by.md#ask-the-router
     */
    suspend fun ask(
        question: RouteQuestion,
        still: () -> Boolean = { true },
    ): PlaceRoutes? {
        val q =
            TravelQuestion(
                question.terminal,
                if (question.leg == PlaceLeg.To) "to" else "from",
                routerPoint(question.latE6, question.lonE6),
            )
        val answer =
            lock.withLock {
                asking[q] ?: if (q in refused || elapsed() < quietUntil) {
                    null
                } else {
                    scope.async { turn.withLock { send(q, still) } }.also { asking[q] = it }
                }
            }
        return answer?.await()
    }

    private suspend fun send(
        q: TravelQuestion,
        still: () -> Boolean,
    ): PlaceRoutes? {
        // The question before this one may have been told to wait.
        val drop = lock.withLock { (elapsed() < quietUntil || !still()).also { if (it) asking -= q } }
        if (drop) return null
        val reply = api.travel("/v1/regions/$region/travel", StoreJson.encodeToString(TravelQuestion.serializer(), q))
        val routes = (reply as? TravelReply.Ok)?.let { PlaceRoutes.read(it.body) }
        lock.withLock {
            asking -= q
            if (reply == TravelReply.Refused) {
                refused += q
            } else if (routes == null) {
                val wait = (reply as? TravelReply.Later)?.seconds?.coerceIn(1, MAX_WAIT_SECONDS) ?: RETRY_SECONDS
                quietUntil = maxOf(quietUntil, elapsed() + wait * MILLIS)
            }
        }
        return routes
    }

    private companion object {
        /** Before asking again after no answer, or a refusal that gives no time. */
        const val RETRY_SECONDS = 60L
        const val MAX_WAIT_SECONDS = 86_400L
        const val MILLIS = 1_000L
    }
}
