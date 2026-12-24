// The boat likely to run each sailing: the API's `/v1/regions/{region}/boats`
// (docs/flows/likely-boat.md). For the timetable's Likely boat column and the
// panel's line; never an input to an answer, a row's words or a reminder.
package dev.whenboat.app.data

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import java.time.Instant

@Serializable
data class LikelyBoat(
    val serviceDate: String,
    val tripId: String,
    val name: String,
    /** The most people and bikes the boat carries. */
    val people: Int? = null,
    val bikes: Int? = null,
)

@Serializable
data class LikelyBoatsDoc(
    val sailings: List<LikelyBoat>,
)

/** How a sailing is found in [LikelyBoats.sailings]. */
fun likelyBoatKey(
    serviceDate: String,
    tripId: String,
): String = "$serviceDate|$tripId"

/** One request; null when the API can't be reached or answers anything but a document. */
suspend fun fetchLikelyBoats(
    api: WhenBoatApi,
    region: String,
): LikelyBoatsDoc? =
    when (val r = api.get("/v1/regions/$region/boats")) {
        is Fetch.Ok -> runCatching { StoreJson.decodeFromString(LikelyBoatsDoc.serializer(), r.body) }.getOrNull()
        else -> null
    }

/**
 * The list the timetable draws from, in memory only. A failed request leaves
 * it as it was until its names are too old to show. [elapsed] is a clock that
 * only runs forward, in milliseconds.
 */
class LikelyBoats(
    private val elapsed: () -> Long,
    private val pause: suspend (millis: Long) -> Unit = { delay(it) },
    private val fetch: suspend () -> LikelyBoatsDoc?,
) {
    private val list = MutableStateFlow<Map<String, LikelyBoat>>(emptyMap())
    private var fetchedAt: Long? = null
    private var triedAt: Long? = null

    /** By [likelyBoatKey]. */
    val sailings: StateFlow<Map<String, LikelyBoat>> = list.asStateFlow()

    /**
     * Asks once a minute while a timetable shows. Never returns on its own;
     * cancel it when the app is no longer visible.
     *
     * Flow: docs/flows/likely-boat.md#ask-only-while-the-timetable-shows
     */
    suspend fun askWhile(shown: Flow<Boolean>) {
        shown.distinctUntilChanged().collectLatest { on ->
            if (on) {
                coroutineScope {
                    launch { list.collectLatest { dropWhenTooOld() } }
                    while (true) pause(turn())
                }
            }
        }
    }

    /** On its own clock, so a request that takes long never keeps old names. */
    private suspend fun dropWhenTooOld() {
        while (list.value.isNotEmpty()) {
            val left = (fetchedAt ?: return) + MAX_AGE_MS - elapsed()
            if (left > 0) pause(left) else list.value = emptyMap()
        }
    }

    /** Asks if the last try was a minute ago; the milliseconds until the next one is due. */
    private suspend fun turn(): Long {
        val start = elapsed()
        triedAt?.let { tried -> if (start - tried < POLL_MS) return POLL_MS - (start - tried) }
        triedAt = start
        val doc =
            try {
                fetch()
            } catch (e: CancellationException) {
                // The screen went away mid-request: coming back asks again.
                triedAt = null
                throw e
            }
        if (doc != null) show(doc.sailings)
        return POLL_MS
    }

    /** The list as of this instant. */
    fun show(sailings: List<LikelyBoat>) {
        fetchedAt = elapsed()
        list.value = sailings.filter { it.name.isNotEmpty() }.associateBy { likelyBoatKey(it.serviceDate, it.tripId) }
    }

    companion object {
        /** How often the list is asked for while the timetable is on screen. */
        const val POLL_MS = 60_000L

        /** Names older than this are dropped: boats get swapped. */
        const val MAX_AGE_MS = 15 * 60_000L
    }
}

@Suppress("MagicNumber") // The fleet page's own numbers.
private val DEMO_FLEET = listOf(Triple("Argo", 400, 50), Triple("Pisces", 225, 34), Triple("Mare Island", 330, 10))

/** Demo mode's boats, one after another on each trip of the day [now] is in, as Apple's `-WBDemoBoats` names them. */
fun demoBoats(
    snapshot: TimetableSnapshot,
    now: Instant,
): List<LikelyBoat> {
    val today = snapshot.today(now)
    return snapshot.days[today]?.trips.orEmpty().mapIndexed { i, trip ->
        val (name, people, bikes) = DEMO_FLEET[i % DEMO_FLEET.size]
        LikelyBoat(today, trip.tripId, name, people, bikes)
    }
}
