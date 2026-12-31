// The bell beside a route (docs/domain/route-alerts.md "The bell"): what a tap
// does to the Route alerts switch and its picks, and its words. Pinned by
// push/cases.json (`app.bell`).
package dev.whenboat.core.engine

/** The Route alerts switch and its picks. */
data class RoutePicks(
    val on: Boolean,
    val picked: List<RoutePair>,
)

/**
 * What tapping the bell beside a route does, or choosing [pairs] anywhere else:
 * alerts on, for those routes and any already on. Picks kept from before alerts
 * went off stay out. No pair changes nothing.
 * Flow: docs/flows/route-alerts.md#tap-the-bell
 */
fun RoutePicks.following(pairs: List<RoutePair>): RoutePicks =
    if (pairs.isEmpty()) this else RoutePicks(true, (if (on) picked + pairs else pairs).distinct())

/**
 * Tapping a filled bell: that route out, and alerts off with none left.
 * Flow: docs/flows/route-alerts.md#tap-the-bell
 */
fun RoutePicks.unfollowing(pair: RoutePair): RoutePicks = picked.filter { it != pair }.let { RoutePicks(on && it.isNotEmpty(), it) }

/** The bell beside a route: its name, and what a tap on it says. */
data class RouteBellWords(
    val label: String,
    val followed: String,
    val unfollowed: String,
)

fun routeBellWords(
    a: String,
    b: String,
    lang: String = ENGLISH,
): RouteBellWords =
    RouteBellWords(
        label = tr(lang, "routeAlerts.bell"),
        followed = tr(lang, "routeAlerts.followed", "a" to a, "b" to b),
        unfollowed = tr(lang, "routeAlerts.unfollowed", "a" to a, "b" to b),
    )
