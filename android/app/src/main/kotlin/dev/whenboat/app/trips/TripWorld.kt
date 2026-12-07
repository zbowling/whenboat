// What `chooseTrip` reads of the timetable (docs/domain/commute-model.md
// section 2): the terminals and the pairs this product shows, retired ids, and
// for the pairs a rule may ask about, each date's status, sailing count and
// last departure. Pure: (snapshot, now, …) → TripInput.
package dev.whenboat.app.trips

import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.typedTime
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.Located
import dev.whenboat.core.engine.Pick
import dev.whenboat.core.engine.TerminalTiming
import dev.whenboat.core.engine.TimingSettings
import dev.whenboat.core.engine.TripBoard
import dev.whenboat.core.engine.TripBoardDay
import dev.whenboat.core.engine.TripCatalog
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.engine.TripInput
import dev.whenboat.core.engine.TripPair
import dev.whenboat.core.engine.lastDeparture
import dev.whenboat.core.model.StopAccess
import java.time.Instant

/** The pairs with service that this product shows, in the catalog's order. */
fun TimetableSnapshot.tripPairs(): List<TripPair> =
    terminals.flatMap { t ->
        t.destinations
            .filter { terminal(it) != null && BrowseRoute(t.id, it).inProduct() }
            .map { TripPair(t.id, it) }
    }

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
): TripInput {
    val catalog = tripCatalog()
    val places = (listOfNotNull(located?.terminal) + located?.candidates.orEmpty()).toSet() + also
    val known = memory.map { TripPair(it.from, it.to) } + listOfNotNull(seed, pick?.let { TripPair(it.from, it.to) })
    val wanted = (catalog.pairs.filter { it.from in places } + known + known.map { it.reversed }).distinct().filter { it in catalog.pairs }
    return TripInput(
        catalog = catalog,
        boards = wanted.mapNotNull { tripBoard(it, now) },
        timeZone = timeZone,
        now = now,
        pick = pick,
        located = located,
        memory = memory,
        seed = seed,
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
                .mapNotNull { id -> typedTime(id)?.let { id to TerminalTiming(it.typedMinutes, it.ownTime) } }
                .toMap(),
    )
