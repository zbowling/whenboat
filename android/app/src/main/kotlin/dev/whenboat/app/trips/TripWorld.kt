// What `chooseTrip` reads of the timetable (docs/domain/commute-model.md
// section 2): the terminals and the pairs this product shows, retired ids, and
// for the pairs a rule may ask about, each date's status, sailing count and
// last departure. Pure: (snapshot, now, …) → TripInput.
package dev.whenboat.app.trips

import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.typedTime
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.TerminalChoice
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.Located
import dev.whenboat.core.engine.Pick
import dev.whenboat.core.engine.TerminalTiming
import dev.whenboat.core.engine.TimingSettings
import dev.whenboat.core.engine.TripBoard
import dev.whenboat.core.engine.TripBoardDay
import dev.whenboat.core.engine.TripCatalog
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.engine.TripFix
import dev.whenboat.core.engine.TripInput
import dev.whenboat.core.engine.TripPair
import dev.whenboat.core.engine.lastDeparture
import dev.whenboat.core.model.StopAccess
import dev.whenboat.core.model.Terminal
import dev.whenboat.core.model.TerminalRef
import java.time.Instant

/** The pairs with service that this product shows, in the catalog's order. */
fun TimetableSnapshot.tripPairs(): List<TripPair> =
    terminals.flatMap { t ->
        t.destinations
            .filter { terminal(it) != null && BrowseRoute(t.id, it).inProduct() }
            .map { TripPair(t.id, it) }
    }

/**
 * The first run's terminal list (commute-model.md "The fallback"): every
 * terminal with service in this product, by the name it shows ([label]), in
 * code-unit order as every picker lists them (never the catalog's id order).
 */
fun TimetableSnapshot.setupTerminals(label: (TerminalRef) -> String = { it.name }): List<TerminalChoice> {
    val shown = tripPairs().map { it.from }.toSet()
    return terminals.filter { it.id in shown }.map { TerminalChoice(it.id, label(it.ref())) }.sortedBy { it.name }
}

/**
 * The picker's `Near you` rows (commute-model.md "The one-tap override"):
 * [near]'s terminals (:core `nearYou`), in its order, that a boat leaves from.
 */
fun TimetableSnapshot.nearTerminals(near: List<String>): List<Terminal> =
    near.distinct().mapNotNull { id -> boardingTerminals.firstOrNull { it.id == id } }

fun TimetableSnapshot.tripCatalog(): TripCatalog {
    val pairs = tripPairs()
    val shown = pairs.flatMap { listOf(it.from, it.to) }.toSet()
    return TripCatalog(
        terminals = terminals.filter { it.id in shown }.map { it.ref() },
        pairs = pairs,
        replacedBy =
            catalog
                ?.retired
                .orEmpty()
                .mapNotNull { r -> r.replacedBy?.let { r.id to it } }
                .toMap(),
    )
}

private fun TimetableSnapshot.tripBoard(
    pair: TripPair,
    now: Instant,
): TripBoard? {
    val board = mainBoard(pair.from, pair.to, now) ?: return null
    return TripBoard(
        pair.from,
        pair.to,
        board.dates.map { d ->
            TripBoardDay(
                date = d.date,
                status = d.status,
                sailings =
                    board.sailings.count { it.serviceDate == d.date && it.boarding != StopAccess.None && it.alighting != StopAccess.None },
                lastDeparture = lastDeparture(board, d.date).at,
            )
        },
    )
}

/**
 * `chooseTrip`'s input from the timetable and the device file. Boards are
 * built only for the pairs a rule can ask about: every pair from a located
 * terminal or candidate (its default destination), and each remembered,
 * picked or seeded pair with its reverse (the way back, the time of day).
 */
@Suppress("LongParameterList") // chooseTrip's own inputs.
fun TimetableSnapshot.tripInput(
    now: Instant,
    memory: List<TripEntry>,
    pick: Pick?,
    located: Located?,
    seed: TripPair?,
    also: Set<String> = emptySet(),
    lang: String = ENGLISH,
    fix: TripFix? = null,
    /** On my way's two terminals, while it runs. */
    trip: TripPair? = null,
): TripInput {
    val catalog = tripCatalog()
    val places = (listOfNotNull(located?.terminal) + located?.candidates.orEmpty()).toSet() + also
    val known = memory.map { TripPair(it.from, it.to) } + listOfNotNull(seed, pick?.let { TripPair(it.from, it.to) })
    // With a fix, rule 5 may show a trip's TO end with its default destination: every pair from those ends too.
    val ends = if (fix == null) emptySet() else (catalog.pairs.filter { it.from in places } + known).map { it.to }.toSet()
    val wanted =
        (catalog.pairs.filter { it.from in places || it.from in ends } + known + known.map { it.reversed })
            .distinct()
            .filter { it in catalog.pairs }
    return TripInput(
        catalog = catalog,
        boards = wanted.mapNotNull { tripBoard(it, now) },
        timeZone = timeZone,
        now = now,
        trip = trip,
        pick = pick,
        located = located,
        memory = memory,
        seed = seed,
        lang = lang,
        fix = fix,
    )
}

/**
 * What `usualMinutes` reads of the settings. [locationOn] is the rider's wish
 * AND the OS grant. [ids] are the terminals it will be asked about: each one
 * with no time of its own gets the carried one ([AppSettings.carriedMinutes]),
 * as a typed time.
 */
fun AppSettings.timing(
    locationOn: Boolean,
    ids: Iterable<String>,
): TimingSettings =
    TimingSettings(
        locationOn = locationOn,
        gettingThere = GettingThere.of(gettingThere),
        terminals =
            (terminals.keys + ids.filter { carriedMinutes != null })
                .mapNotNull { id -> typedTime(id)?.let { id to TerminalTiming(it.typedMinutes, it.ownTime, it.gettingThere) } }
                .toMap(),
    )
