// Route alerts (docs/domain/route-alerts.md): the routes a rider can pick, the
// ids and topics they stand for, and the route a notification opens. A pick is
// a pair of terminals, because route ids change with the timetable. Pinned by
// push/cases.json (`app`, `topics`).
package dev.whenboat.core.engine

import dev.whenboat.core.model.DayFile
import dev.whenboat.core.model.Sailing
import java.time.Instant

/** Two terminals a boat runs between, in either direction. Built by [of], which orders them. */
@kotlinx.serialization.Serializable
data class RoutePair(
    val a: String,
    val b: String,
) {
    companion object {
        fun of(
            one: String,
            other: String,
        ): RoutePair = if (one <= other) RoutePair(one, other) else RoutePair(other, one)
    }
}

/** The most route ids a push carries (service/src/lib/push/message.ts). */
private const val MAX_PUSH_ROUTES = 20

/** Every pair a trip in [days] visits, in either order. */
fun routeAlertChoices(days: Iterable<DayFile>): List<RoutePair> =
    days
        .asSequence()
        .flatMap { it.trips }
        .map { trip -> trip.stops.map { it.terminal }.distinct() }
        .distinct()
        .flatMap { stops -> stops.flatMapIndexed { i, from -> stops.drop(i + 1).map { RoutePair.of(from, it) } } }
        .distinct()
        .sortedWith(compareBy({ it.a }, { it.b }))
        .toList()

/**
 * The published route ids the [picked] pairs stand for, sorted.
 * Flow: docs/flows/route-alerts.md#pick-routes
 */
fun routeAlertRoutes(
    days: Collection<DayFile>,
    picked: List<RoutePair>,
): List<String> = picked.flatMap { pairRouteIds(days, it.a, it.b) + pairRouteIds(days, it.b, it.a) }.distinct().sorted()

/**
 * What turning alerts on starts with: the remembered trips' pairs, latest first; with none, the pair on screen ([shown]).
 * Flow: docs/flows/route-alerts.md#pick-routes
 */
fun suggestedRouteAlerts(
    days: Iterable<DayFile>,
    memory: List<TripEntry>,
    shown: RoutePair? = null,
): List<RoutePair> {
    val served = routeAlertChoices(days).toSet()
    return memory
        .sortedWith(compareByDescending<TripEntry> { it.date }.thenByDescending { it.lastAt })
        .map { RoutePair.of(it.from, it.to) }
        .distinct()
        .filter { it in served }
        .ifEmpty { listOfNotNull(shown).filter { it in served } }
}

/**
 * The picked pair a push about [routes] opens, or null when it is about none of them.
 * Flow: docs/flows/route-alerts.md#show-the-notification
 */
fun routeAlertPair(
    days: Collection<DayFile>,
    picked: List<RoutePair>,
    routes: Collection<String>,
): RoutePair? =
    picked.firstOrNull { pair -> routeAlertRoutes(days, listOf(pair)).any { it in routes } }
        ?: picked.firstOrNull().takeIf { routes.size >= MAX_PUSH_ROUTES }

/**
 * The way a tapped alert opens [pair], as from and to: the one whose next boat
 * leaves first. [there] are the boats from `a`, [back] those from `b`; a tie, or
 * no boat either way, keeps the pair's order.
 * Flow: docs/flows/route-alerts.md#open-the-route
 */
fun routeAlertWay(
    pair: RoutePair,
    there: List<Sailing>,
    back: List<Sailing>,
    now: Instant,
): Pair<String, String> {
    fun next(boats: List<Sailing>): Instant? =
        boats
            .map { evaluate(it, now, Plan(accessMinutes = 0, marginMinutes = 0)) }
            .filter { it.usable && it.effectiveDeparture >= now }
            .minOfOrNull { it.effectiveDeparture }
    val a = next(there)
    val b = next(back)
    return if (b != null && (a == null || b < a)) pair.b to pair.a else pair.a to pair.b
}

private val TOPIC_CHARS = (('a'..'z') + ('A'..'Z') + ('0'..'9') + "-_.~".toList()).toSet()

/** The FCM topic for [route]: the push Worker's `topicFor`. */
fun routeAlertTopic(
    production: Boolean,
    region: String,
    route: String,
): String {
    val safe =
        route.encodeToByteArray().joinToString("") { b ->
            val ch = b.toInt().toChar()
            if (ch in TOPIC_CHARS) ch.toString() else "%%%02X".format(b)
        }
    return "${if (production) "" else "staging-"}route-$region-$safe"
}

/** The notification's title: the banner's label without its update time. */
fun routeAlertTitle(
    source: AdvisorySource,
    operator: String,
    lang: String = ENGLISH,
): String =
    when (source) {
        AdvisorySource.WhenBoat -> tr(lang, "advisory.whenboat")
        AdvisorySource.Operator -> tr(lang, "advisory.operatorAlert", "operator" to operator)
    }

/** The Route alerts setting's words. */
data class RouteAlertWords(
    val title: String,
    val explain: String,
    val add: String,
    val remove: String,
    /** On, with no route picked. */
    val none: String,
    /** On, and not registered yet. */
    val waiting: String,
    /** What leaves the phone. */
    val google: String,
)

fun routeAlertWords(lang: String = ENGLISH): RouteAlertWords =
    RouteAlertWords(
        title = tr(lang, "routeAlerts.title"),
        explain = tr(lang, "routeAlerts.explain"),
        add = tr(lang, "routeAlerts.add"),
        remove = tr(lang, "routeAlerts.remove"),
        none = tr(lang, "routeAlerts.none"),
        waiting = tr(lang, "routeAlerts.waiting"),
        google = tr(lang, "routeAlerts.google"),
    )

/** A picked pair by its terminals' names. */
fun routeAlertPairLabel(
    a: String,
    b: String,
    lang: String = ENGLISH,
): String = tr(lang, "routeAlerts.pair", "a" to a, "b" to b)
