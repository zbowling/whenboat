// The first launch after the trip is set up, the sheet after an update, and
// Your ferries, the routes a rider pinned (docs/flows/welcome.md). Pinned by
// welcome/cases.json.
package dev.whenboat.core.engine

import kotlinx.serialization.Serializable

/** A screen of the first launch, after `Where are you leaving from?`. [wire] is saved. */
enum class WelcomeStep(
    val wire: String,
) {
    /** `Which ferries do you ride?` */
    Ferries("ferries"),

    /** Woodstock's one route: alerts, yes or no. */
    Alerts("alerts"),
    Sharing("sharing"),

    /** `You're all set`, with what the app can do. */
    Clips("clips"),
}

/** What this app, device and age group have to offer. */
data class WelcomeOffer(
    /** Woodstock: nothing to pick or pin. */
    val oneRoute: Boolean,
    val alerts: Boolean,
    val sharing: Boolean,
    val clips: Boolean,
) {
    /**
     * The screens, in order.
     * Flow: docs/flows/welcome.md#choose-the-screens
     */
    val steps: List<WelcomeStep>
        get() =
            WelcomeStep.entries.filter {
                when (it) {
                    WelcomeStep.Ferries -> !oneRoute
                    WelcomeStep.Alerts -> oneRoute && alerts
                    WelcomeStep.Sharing -> sharing
                    WelcomeStep.Clips -> clips
                }
            }
}

/** The news this build has. Add one for the next sheet. */
const val WELCOME_NEWS = 1

/** The sheet shows this many times to a rider who leaves it without answering. */
const val WELCOME_NEWS_SHOWS_AT_MOST = 2

/** How far a rider is through the first launch, and what news of an update they have seen. */
@Serializable
data class WelcomeState(
    /** The first launch's screen, kept as text so one only a newer build knows is ignored. Null: not in it. */
    val step: String? = null,
    /** The newest news the rider is done with. */
    val news: Int = 0,
    /** How often the newer news was left without an answer. */
    val shown: Int = 0,
) {
    /**
     * The screen to show, or null.
     * Flow: docs/flows/welcome.md#go-from-screen-to-screen
     */
    fun at(offer: WelcomeOffer): WelcomeStep? {
        val saved = WelcomeStep.entries.firstOrNull { it.wire == step } ?: return null
        return offer.steps.firstOrNull { it >= saved }
    }

    /** Flow: docs/flows/welcome.md#go-from-screen-to-screen */
    fun next(offer: WelcomeOffer): WelcomeState {
        val here = at(offer)
        return copy(step = here?.let { offer.steps.firstOrNull { s -> s > it } }?.wire)
    }

    /** Flow: docs/flows/welcome.md#go-from-screen-to-screen */
    fun back(offer: WelcomeOffer): WelcomeState {
        val here = at(offer) ?: return this
        return offer.steps.lastOrNull { it < here }?.let { copy(step = it.wire) } ?: this
    }

    /**
     * Whether the sheet after an update shows. [asked]: another question shows
     * this launch. [nothingNew]: the rider has what it offers.
     * Flow: docs/flows/welcome.md#tell-riders-what-is-new
     */
    fun hasNews(
        setUp: Boolean,
        ordinary: Boolean,
        onTrip: Boolean,
        asked: Boolean,
        nothingNew: Boolean,
    ): Boolean {
        val may = setUp && ordinary && step == null
        return may && news < WELCOME_NEWS && !onTrip && !asked && !nothingNew
    }

    /**
     * The sheet was answered.
     * Flow: docs/flows/welcome.md#tell-riders-what-is-new
     */
    fun newsDone(): WelcomeState = copy(news = WELCOME_NEWS, shown = 0)

    /**
     * The app was left with the sheet up.
     * Flow: docs/flows/welcome.md#tell-riders-what-is-new
     */
    fun newsLeft(): WelcomeState = if (shown + 1 >= WELCOME_NEWS_SHOWS_AT_MOST) newsDone() else copy(shown = shown + 1)

    companion object {
        /**
         * A new rider answered the first question. The screens cover the news too.
         * Flow: docs/flows/welcome.md#choose-the-screens
         */
        val Started = WelcomeState(step = WelcomeStep.entries.first().wire, news = WELCOME_NEWS)
    }
}

/** The most routes the sheet after an update lists. */
const val FERRIES_OFFERED_AT_MOST = 3

/**
 * Your ferries with every route that has alerts. [picks]: Route alerts' routes, none while it is off.
 * Flow: docs/flows/welcome.md#pin-a-route
 */
fun absorbPicks(
    pins: List<RoutePair>,
    picks: List<RoutePair>,
): List<RoutePair> = (pins + picks).distinct()

/** The routes to choose from: those at the terminal on screen, and the rest. */
data class FerryGroups(
    val near: List<RoutePair>,
    val more: List<RoutePair>,
)

/**
 * [choices] in the catalog's [order]: those at [from], the route on screen first, and the rest.
 * Flow: docs/flows/welcome.md#pin-a-route
 */
fun ferryGroups(
    choices: List<RoutePair>,
    order: List<String>,
    from: String,
    to: String,
): FerryGroups {
    fun rank(id: String) = order.indexOf(id).let { if (it < 0) order.size else it }
    val shown = RoutePair.of(from, to)
    val (near, more) = choices.partition { it.a == from || it.b == from }
    return FerryGroups(
        near.sortedBy { if (it == shown) -1 else rank(if (it.a == from) it.b else it.a) },
        more.sortedWith(compareBy({ minOf(rank(it.a), rank(it.b)) }, { maxOf(rank(it.a), rank(it.b)) })),
    )
}

/**
 * What the sheet after an update lists: the route on screen ([shown]), then the remembered trips, latest first.
 * Flow: docs/flows/welcome.md#tell-riders-what-is-new
 */
fun offeredFerries(
    served: List<RoutePair>,
    pins: List<RoutePair>,
    shown: RoutePair?,
    memory: List<TripEntry>,
): List<RoutePair> {
    val latest = memory.sortedWith(compareByDescending<TripEntry> { it.date }.thenByDescending { it.lastAt })
    return (listOfNotNull(shown) + latest.map { RoutePair.of(it.from, it.to) })
        .distinct()
        .filter { it in served && it !in pins }
        .take(FERRIES_OFFERED_AT_MOST)
}

/**
 * The way a tapped route opens, as from and to, or null when the next boat decides ([routeAlertWay]).
 * Flow: docs/flows/welcome.md#switch-to-a-pinned-route
 */
fun ferryWay(
    pair: RoutePair,
    located: String?,
    from: String,
): Pair<String, String>? =
    listOf(located, from).firstOrNull { it == pair.a || it == pair.b }?.let { start ->
        if (start == pair.a) pair.a to pair.b else pair.b to pair.a
    }

/** The catalog's `welcome.`[key] in [lang]. */
fun welcomeText(
    lang: String,
    key: String,
    vararg params: Pair<String, Any>,
): String = tr(lang, "welcome.$key", *params)
