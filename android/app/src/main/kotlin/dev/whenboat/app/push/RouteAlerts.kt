// Route alerts (docs/domain/route-alerts.md): the rider's switch and routes,
// kept in step with Google's topic subscriptions, and the notification for a
// push that arrives. Nothing here contacts Google until the switch is on, and
// turning it off undoes everything Google holds.
package dev.whenboat.app.push

import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.settings.currentPairs
import dev.whenboat.core.engine.AdvisorySource
import dev.whenboat.core.engine.AgeGroup
import dev.whenboat.core.engine.RoutePair
import dev.whenboat.core.engine.RoutePicks
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.engine.fnv1a32
import dev.whenboat.core.engine.following
import dev.whenboat.core.engine.routeAlertPair
import dev.whenboat.core.engine.routeAlertRoutes
import dev.whenboat.core.engine.routeAlertTopic
import dev.whenboat.core.engine.suggestedRouteAlerts
import dev.whenboat.core.engine.unfollowing
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.IOException
import java.time.Clock
import java.time.Duration

/** Google's side: Firebase Cloud Messaging on phones, nothing on Horizon OS. Each call throws [IOException] when it fails. */
interface PushTopics {
    /** Whether this build has its Firebase settings and this phone has Play services. Contacts nobody. */
    val available: Boolean

    /** Lets Firebase start in this process. Only called while alerts are on or being undone. */
    fun start()

    suspend fun subscribe(topic: String)

    suspend fun unsubscribe(topic: String)

    /** Deletes this phone's registration and its Firebase installation. */
    suspend fun leave()
}

/** A build or a device with no push service: the setting isn't shown. */
object NoPushTopics : PushTopics {
    override val available = false

    override fun start() = Unit

    override suspend fun subscribe(topic: String) = Unit

    override suspend fun unsubscribe(topic: String) = Unit

    override suspend fun leave() = Unit
}

/** A push's data (service/src/lib/push/message.ts, `fcmData`). */
data class RouteAlertMessage(
    val region: String,
    val source: AdvisorySource,
    val tag: String,
    val header: String,
    val operator: String,
    val routes: List<String>,
    val sound: Boolean,
    val expiresAt: Long,
) {
    companion object {
        /** Null for anything that isn't a whole route alert. */
        @Suppress("ReturnCount") // One per field a push must have.
        fun parse(data: Map<String, String>): RouteAlertMessage? {
            if (data["kind"] != "routeAlert") return null
            return RouteAlertMessage(
                region = data["region"] ?: return null,
                source = AdvisorySource.entries.firstOrNull { it.wire == data["source"] } ?: return null,
                tag = data["tag"] ?: return null,
                header = data["header"]?.takeIf { it.isNotBlank() } ?: return null,
                operator = data["operator"] ?: return null,
                routes = data["routes"].orEmpty().split(',').filter { it.isNotEmpty() },
                sound = data["sound"] == "1",
                expiresAt = data["expiresAt"]?.toLongOrNull() ?: return null,
            )
        }
    }
}

// One small function for each thing that can happen to route alerts. The app around
// them is passed in, so tests can stand in for Google, the clock and the timetable.
@Suppress("LongParameterList", "TooManyFunctions")
class RouteAlerts(
    private val store: RouteAlertStore,
    private val topics: PushTopics,
    private val region: String,
    /** Whether this build reads the production service; every other build has its own topics. */
    private val production: Boolean,
    private val clock: Clock,
    /** The live timetable, read from disk if it hasn't been. */
    private val timetable: suspend () -> TimetableSnapshot,
    /** Runs [sync] in the background once there is a network, again after a failure. */
    private val syncSoon: () -> Unit,
    /** Shows the notification; false when notifications aren't allowed. */
    private val post: (RouteAlertMessage, RoutePair) -> Boolean,
    /** Takes down every route alert still showing. */
    private val clearShown: () -> Unit,
    /** Woodstock's one route: always the pick, with nothing to choose. */
    private val fixed: RoutePair? = null,
) {
    val state: StateFlow<RouteAlertState> get() = store.state

    val available: Boolean get() = topics.available

    /** On, with a route picked, on a device that can get them. */
    suspend fun inUse(): Boolean = topics.available && store.load().let { it.on && it.pairs.isNotEmpty() }

    private val syncing = Mutex()
    private val receiving = Mutex()

    /** Process start: a phone with alerts on lets Firebase refresh its registration. */
    suspend fun start() {
        val s = store.load()
        if (s.on && topics.available) topics.start()
        timetableChanged()
    }

    /**
     * The rider turned the switch on, with the remembered trips' routes picked, or the one on screen ([shown]).
     * Flow: docs/flows/route-alerts.md#pick-routes
     */
    suspend fun turnOn(
        memory: List<TripEntry>,
        shown: RoutePair? = null,
    ) {
        if (!topics.available) return
        val days = timetable().days.values
        store.update { s ->
            val picked = fixed?.let(::listOf) ?: s.pairs.ifEmpty { suggestedRouteAlerts(days, memory, shown) }
            s.copy(on = true, picked = picked.map(::stored), syncedAt = null)
        }
        syncSoon()
    }

    suspend fun turnOff() = off { it }

    /** The switch goes off, and the alerts it showed with it. A push being handled is shown first, so that it goes too. */
    private suspend fun off(change: (RouteAlertState) -> RouteAlertState) {
        receiving.withLock {
            store.update { change(it).copy(on = false, shown = emptyList()) }
            clearShown()
        }
        syncSoon()
    }

    /**
     * The store's age group arrived: one with no route alerts turns them off.
     * Flow: docs/flows/age.md#decide-what-to-offer
     */
    suspend fun ageKnown(group: AgeGroup) {
        if (!group.allowsAlerts && store.load().on) turnOff()
    }

    suspend fun add(pair: RoutePair) = pick { it + pair }

    suspend fun remove(pair: RoutePair) = pick { it - pair }

    /**
     * On for exactly these routes and any already on: a route's bell, or a list
     * the rider confirmed. Nothing is suggested, and no route changes nothing.
     * Flow: docs/flows/route-alerts.md#tap-the-bell
     */
    suspend fun follow(pairs: List<RoutePair>) {
        if (!topics.available || pairs.isEmpty()) return
        choose(pairs) { now -> following(now) }
    }

    /**
     * The route out; with none left, alerts are off.
     * Flow: docs/flows/route-alerts.md#tap-the-bell
     */
    suspend fun unfollow(pair: RoutePair) = choose(listOf(pair)) { now -> unfollowing(now.single()) }

    /**
     * [change] gets [pairs] under their terminals' current names, and works on the picks as they are when it is
     * saved, so quick taps on two routes both count. Going off clears the alerts showing, as [off] does.
     */
    private suspend fun choose(
        pairs: List<RoutePair>,
        change: RoutePicks.(List<RoutePair>) -> RoutePicks,
    ) {
        val names = timetable()
        val now = names.currentPairs(pairs)
        receiving.withLock {
            val saved =
                store.update {
                    val next = RoutePicks(it.on, names.currentPairs(it.pairs)).change(now)
                    it.copy(
                        on = next.on,
                        picked = next.picked.map(::stored),
                        syncedAt = it.syncedAt.takeIf { _ -> it.on },
                        shown = if (next.on) it.shown else emptyList(),
                    )
                }
            if (!saved.on) clearShown()
        }
        syncSoon()
    }

    /** `Reset all data`: off, with no routes remembered. */
    suspend fun reset() = off { it.copy(picked = emptyList()) }

    private suspend fun pick(change: (List<RoutePair>) -> List<RoutePair>) {
        store.update { s -> s.copy(picked = change(s.pairs).distinct().map(::stored)) }
        syncSoon()
    }

    private fun stored(pair: RoutePair) = StoredPair(pair.a, pair.b)

    /** Firebase gave this phone another installation: Google may hold none of the old one's topics. */
    suspend fun installationChanged(id: String) {
        val before = store.load()
        if (!before.on || before.installation == id) return
        store.update { it.copy(installation = id, syncedAt = if (it.installation == null) it.syncedAt else null) }
        if (before.installation != null) syncSoon()
    }

    /** A new timetable may have renamed the routes, and topics are confirmed once a month. */
    suspend fun timetableChanged() {
        if (topics.available && owes(store.load())) syncSoon()
    }

    /** The topics the picks stand for, or null while there is no timetable to read them from. */
    private suspend fun wanted(s: RouteAlertState): Set<String>? {
        val now = timetable()
        val days = now.days.values
        if (days.isEmpty()) return null
        return routeAlertRoutes(days, now.currentPairs(s.pairs)).map { routeAlertTopic(production, region, it) }.toSet()
    }

    private fun stale(s: RouteAlertState): Boolean {
        val at = s.syncedAt ?: return true
        // A clock set back counts as stale too.
        return Duration.ofMillis(clock.millis() - at).abs() > CONFIRM_EVERY
    }

    private suspend fun owes(s: RouteAlertState): Boolean {
        if (!s.on) return s.registered
        val wanted = wanted(s)
        return wanted != null && (wanted != s.topics || (wanted.isNotEmpty() && stale(s)))
    }

    /**
     * Makes Google's subscriptions match the picks. False when a call failed
     * and it should run again. Each topic is written down as it is accepted,
     * so an interrupted run carries on where it stopped.
     * Flow: docs/flows/route-alerts.md#register-the-device
     */
    suspend fun sync(): Boolean =
        syncing.withLock {
            if (!topics.available) return true
            try {
                // The rider may change the picks meanwhile: look again, a few times at most.
                repeat(MAX_PASSES) {
                    val s = store.load()
                    if (!owes(s)) return true
                    if (s.on) subscribe(s) else leave(s)
                }
                !owes(store.load())
            } catch (_: IOException) {
                false
            }
        }

    private suspend fun subscribe(s: RouteAlertState) {
        val wanted = wanted(s) ?: return
        store.update { it.copy(registered = true) }
        topics.start()
        (if (stale(s)) wanted else wanted - s.topics).forEach { topic ->
            topics.subscribe(topic)
            store.update { it.copy(topics = it.topics + topic) }
        }
        (s.topics - wanted).forEach { topic ->
            topics.unsubscribe(topic)
            store.update { it.copy(topics = it.topics - topic) }
        }
        store.update { it.copy(syncedAt = clock.millis()) }
    }

    private suspend fun leave(s: RouteAlertState) {
        topics.start()
        s.topics.forEach { topic ->
            topics.unsubscribe(topic)
            store.update { it.copy(topics = it.topics - topic) }
        }
        topics.leave()
        store.update { it.copy(registered = false, topics = emptySet(), syncedAt = null, installation = null) }
    }

    /**
     * A push arrived. It is dropped when alerts are off, when it is late, when
     * it is about none of the picked routes, and when the same words were
     * shown for the same alert (one message comes per route topic).
     * Flow: docs/flows/route-alerts.md#show-the-notification
     */
    @Suppress("ReturnCount") // One per reason to drop it.
    suspend fun received(data: Map<String, String>): Boolean {
        val m = RouteAlertMessage.parse(data) ?: return false
        return receiving.withLock {
            val s = store.load()
            val now = clock.millis()
            if (!s.on || m.region != region || m.expiresAt <= now) return false
            val hash = fnv1a32(m.header)
            if (s.shown.any { it.tag == m.tag && it.headerHash == hash }) return false
            val timetable = timetable()
            val pair = routeAlertPair(timetable.days.values, timetable.currentPairs(s.pairs), m.routes) ?: return false
            if (!post(m, pair)) return false
            store.update { cur ->
                // One entry per alert: an edit replaces the words it corrects.
                cur.copy(shown = (cur.shown.filter { it.tag != m.tag } + ShownAlert(m.tag, hash, now)).takeLast(MAX_SHOWN))
            }
            true
        }
    }

    private companion object {
        val CONFIRM_EVERY: Duration = Duration.ofDays(30)
        const val MAX_PASSES = 3
        const val MAX_SHOWN = 100
    }
}
