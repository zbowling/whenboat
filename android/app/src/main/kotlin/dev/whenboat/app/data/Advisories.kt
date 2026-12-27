// Advisory banners (docs/domain/advisories.md): the region's GET /alerts list,
// cached as received, and this device's dismissal keys. Which banner shows is
// :core selectAdvisories, from this cache alone. Nothing here is ever sent
// anywhere: the request carries no route, terminal or identifier, and the
// list is filtered on the device. Both live in datastore/advisories.json,
// which backup rules exclude (the list is re-downloadable; dismissals belong
// to this device). A WhenBoat advisory never changes an answer, a row or a
// reminder; the `suspensions` beside the list mark boats (docs/domain/suspensions.md).
package dev.whenboat.app.data

import androidx.datastore.core.CorruptionException
import androidx.datastore.core.DataStore
import androidx.datastore.core.DataStoreFactory
import androidx.datastore.core.Serializer
import androidx.datastore.core.handlers.ReplaceFileCorruptionHandler
import dev.whenboat.core.engine.ADVISORY_MAX_AGE
import dev.whenboat.core.engine.Suspension
import dev.whenboat.core.engine.readSuspensions
import dev.whenboat.core.model.Manifest
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.io.File
import java.io.InputStream
import java.io.OutputStream
import java.time.Clock
import java.time.Duration
import java.time.Instant

private const val MIN_GAP_SECONDS = 60L
private const val POLL_MINUTES = 5L

/** As a view becomes visible, fetch only if the last attempt was at least this long ago. */
val ADVISORY_MIN_GAP: Duration = Duration.ofSeconds(MIN_GAP_SECONDS)

/** While a view stays visible. */
val ADVISORY_POLL: Duration = Duration.ofMinutes(POLL_MINUTES)

/** Dismissal keys kept on the device; the oldest go first. */
const val DISMISSED_MAX = 50

/** One region's GET /alerts, as last received, and when a 200 or 304 last confirmed it. */
@Serializable
data class CachedAlerts(
    /** The `alerts` array exactly as received (validated item by item at selection time). */
    val alerts: JsonArray = JsonArray(emptyList()),
    val etag: String? = null,
    /** Epoch millis of the last 200 or 304; null if never. */
    val fetchedAt: Long? = null,
    /** The body's `suspensions` as received ([readSuspensions]); null in a list an older build saved. */
    val suspensions: JsonArray? = null,
)

@Serializable
data class AdvisoryState(
    val schemaVersion: Int = 1,
    /** Per region. */
    val lists: Map<String, CachedAlerts> = emptyMap(),
    /** `{region}|{source}|{id}|{hash}`, oldest first, at most [DISMISSED_MAX]. */
    val dismissed: List<String> = emptyList(),
) {
    fun list(region: String): CachedAlerts? = lists[region]

    fun fetchedAt(region: String): Instant? = lists[region]?.fetchedAt?.let(Instant::ofEpochMilli)

    fun suspensions(): List<JsonArray> = lists.values.mapNotNull { it.suspensions?.takeIf(JsonArray::isNotEmpty) }

    /** What the operator's alerts call suspended, for as long as its banners count (48 h since it was last confirmed). */
    fun suspended(region: String): SuspendedBoats? =
        fetchedAt(region)?.let { at -> SuspendedBoats(readSuspensions(list(region)?.suspensions), at.plus(ADVISORY_MAX_AGE)) }

    /**
     * Adds [key] at the newest end (moving it there if present) and keeps at most [DISMISSED_MAX].
     * Flow: docs/flows/advisories.md#dismiss-it
     */
    fun dismissing(key: String): AdvisoryState = copy(dismissed = (dismissed.filterNot { it == key } + key).takeLast(DISMISSED_MAX))
}

/** The [list] a snapshot's boards are marked with, until [end]. */
data class SuspendedBoats(
    val list: List<Suspension>,
    val end: Instant,
) {
    fun at(now: Instant): List<Suspension> = if (now < end) list else emptyList()
}

/** A 200 body is kept only when it's an object for [region] with an `alerts` array. */
fun alertsDocument(
    body: String,
    region: String,
): CachedAlerts? {
    val doc = runCatching { WireJson.parseToJsonElement(body) }.getOrNull() as? JsonObject
    val sameRegion = (doc?.get("region") as? JsonPrimitive)?.takeIf { it.isString }?.content == region
    val alerts = (doc?.get("alerts") as? JsonArray)?.takeIf { sameRegion } ?: return null
    return CachedAlerts(alerts, suspensions = doc["suspensions"] as? JsonArray ?: JsonArray(emptyList()))
}

/** `{source}|{id}` of every item with a string id (no `source` = operator): what dismissal keys are pruned against. */
private fun liveIds(alerts: List<JsonElement>): Set<String> =
    alerts
        .mapNotNull { it as? JsonObject }
        .mapNotNull { o ->
            val id = (o["id"] as? JsonPrimitive)?.takeIf { it.isString }?.content ?: return@mapNotNull null
            val source = (o["source"] as? JsonPrimitive)?.takeIf { it.isString }?.content ?: "operator"
            "$source|$id"
        }.toSet()

private const val KEY_PARTS = 4

/** `{region}|{source}|{id}|{hash}` → (region, `{source}|{id}`); an id may itself contain `|`. */
private fun keyParts(key: String): Pair<String, String>? {
    val parts = key.split("|")
    if (parts.size < KEY_PARTS) return null
    return parts[0] to "${parts[1]}|${parts.subList(2, parts.size - 1).joinToString("|")}"
}

/**
 * After a 200 for [region]: drop that region's keys whose (source, id) is no longer in the response.
 * Flow: docs/flows/advisories.md#dismiss-it
 */
fun AdvisoryState.pruned(
    region: String,
    alerts: List<JsonElement>,
): AdvisoryState {
    val live = liveIds(alerts)
    return copy(
        dismissed =
            dismissed.filter { k ->
                val (r, sourceAndId) = keyParts(k) ?: return@filter false
                r != region || sourceAndId in live
            },
    )
}

/** A profile's advisories: the live service's, or none for the debug demo. */
interface AdvisorySource {
    val state: Flow<AdvisoryState>

    suspend fun current(): AdvisoryState

    /**
     * Fetches the region's list when the view becomes visible or while it
     * stays visible. Skipped (false) when the last attempt was less than
     * [ADVISORY_MIN_GAP] ago, unless [force]. True when the cache changed.
     */
    suspend fun refresh(force: Boolean = false): Boolean

    suspend fun dismiss(key: String)

    /** Settings → Reset. */
    suspend fun clear()
}

/** The debug demo has no advisories (demo data is never mixed with the live service's). */
class NoAdvisories : AdvisorySource {
    private val flow = MutableStateFlow(AdvisoryState())
    override val state: Flow<AdvisoryState> = flow

    override suspend fun current() = flow.value

    override suspend fun refresh(force: Boolean) = false

    override suspend fun dismiss(key: String) {
        flow.value = flow.value.dismissing(key)
    }

    override suspend fun clear() {
        flow.value = AdvisoryState()
    }
}

/**
 * GET /alerts with If-None-Match. A 200 with a valid document replaces the
 * list and ETag and confirms it now; a 304 confirms it now; anything else
 * (offline, 4xx, 5xx, an invalid document) leaves the cache untouched. A full
 * disk is the caller's IOException, like any store write.
 */
class AdvisoryRepository(
    private val store: DataStore<AdvisoryState>,
    private val api: WhenBoatApi,
    private val clock: Clock,
    private val region: String,
    /** The manifest on hand, for `links.alerts`. */
    private val manifest: () -> Manifest?,
) : AdvisorySource {
    override val state: Flow<AdvisoryState> = store.data
    private val lock = Mutex()
    private var lastAttempt: Instant? = null

    override suspend fun current(): AdvisoryState = store.data.first()

    /** Flow: docs/flows/advisories.md#fetch-while-someone-is-looking */
    override suspend fun refresh(force: Boolean): Boolean =
        lock.withLock {
            val now = clock.instant()
            val last = lastAttempt
            if (!force && last != null && Duration.between(last, now) < ADVISORY_MIN_GAP) return@withLock false
            lastAttempt = now
            val cached = current().list(region)
            val path = manifest()?.links?.alerts ?: "/v1/regions/$region/alerts"
            // A list saved before `suspensions` was kept is asked for in full, not confirmed.
            when (val r = api.get(path, cached?.etag?.takeIf { cached.suspensions != null })) {
                is Fetch.Ok -> {
                    val list = alertsDocument(r.body, region)?.copy(etag = r.etag, fetchedAt = now.toEpochMilli()) ?: return@withLock false
                    store.updateData { st -> st.copy(lists = st.lists + (region to list)).pruned(region, list.alerts) }
                    true
                }

                Fetch.NotModified -> {
                    if (cached == null) return@withLock false
                    store.updateData { st -> st.copy(lists = st.lists + (region to cached.copy(fetchedAt = now.toEpochMilli()))) }
                    true
                }

                is Fetch.NotFound, is Fetch.Failed -> {
                    false
                }
            }
        }

    override suspend fun dismiss(key: String) {
        store.updateData { it.dismissing(key) }
    }

    override suspend fun clear() {
        lock.withLock {
            lastAttempt = null
            store.updateData { AdvisoryState() }
        }
    }

    private object Codec : Serializer<AdvisoryState> {
        override val defaultValue = AdvisoryState()

        override suspend fun readFrom(input: InputStream): AdvisoryState {
            val text = input.readBytes().decodeToString()
            if (text.isBlank()) return defaultValue
            return try {
                StoreJson.decodeFromString(AdvisoryState.serializer(), text)
            } catch (e: SerializationException) {
                throw CorruptionException("Unreadable advisories", e)
            } catch (e: IllegalArgumentException) {
                throw CorruptionException("Unreadable advisories", e)
            }
        }

        override suspend fun writeTo(
            t: AdvisoryState,
            output: OutputStream,
        ) {
            output.write(StoreJson.encodeToString(AdvisoryState.serializer(), t).encodeToByteArray())
        }
    }

    companion object {
        fun store(
            file: File,
            scope: CoroutineScope,
        ): DataStore<AdvisoryState> =
            DataStoreFactory.create(
                serializer = Codec,
                corruptionHandler = ReplaceFileCorruptionHandler { AdvisoryState() },
                scope = scope,
                produceFile = { file },
            )
    }
}
