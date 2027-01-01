// Which trip is on screen (docs/domain/commute-model.md sections 1 and 2):
// one pure function decides FROM and TO from a trip in progress, a live
// manual pick, the located terminal with today's way back and habit, or, with
// no location, memory and the time of day. Pure, with the injected `now`;
// every date and time of day is the terminal's, never the device's, and day
// boundaries come from terminal-local dates, never "+ 24 h". `chooseDirection`
// stays beside it unchanged. Pinned by service/fixtures/trip/cases.json
// (captions, chooseTrip, settlePick, pickTrip, defaultDestination, pickStop,
// lastDeparture, tripAnnouncement, setup).
package dev.whenboat.core.engine

import dev.whenboat.core.model.DateStatus
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.StopAccess
import dev.whenboat.core.model.TerminalRef
import java.time.Duration
import java.time.Instant
import kotlin.math.ceil

data class TripPair(
    val from: String,
    val to: String,
) {
    val reversed: TripPair get() = TripPair(to, from)
}

/** Terminals in the catalog's order, the pairs with service, and retired ids with their replacements. */
data class TripCatalog(
    val terminals: List<TerminalRef>,
    val pairs: List<TripPair>,
    val replacedBy: Map<String, String> = emptyMap(),
)

/**
 * What [chooseTrip] needs of a board for one service date: its status, how
 * many sailings the timetable has that a rider can board and leave (realtime
 * ignored), and [lastDeparture]'s instant.
 */
data class TripBoardDay(
    val date: String,
    val status: DateStatus,
    val sailings: Int,
    val lastDeparture: Instant?,
)

/** One pair's days. A pair or a date that isn't listed is unknown. */
data class TripBoard(
    val from: String,
    val to: String,
    val days: List<TripBoardDay>,
)

/**
 * A manual pick. [at] is where the rider was when they picked: the held
 * terminal, else its candidates, else empty (not known yet; [settlePick]
 * fills it in).
 */
data class Pick(
    val from: String,
    val to: String,
    val setAt: Instant,
    val lastShownAt: Instant,
    val at: List<String>,
)

enum class TripSource(
    val wire: String,
) {
    Trip("trip"),
    Pick("pick"),
    Near("near"),
    Return("return"),

    /** In the spec's list of sources, but no rule produces it. */
    Usual("usual"),
    Recent("recent"),
    TimeOfDay("timeOfDay"),
    None("none"),
}

/** The trip on screen. [from] and [to] are null only with [TripSource.None]: nothing to choose from. */
data class TripChoice(
    val from: String?,
    val to: String?,
    val source: TripSource,
    /** The destination is the app's own default guess: a look at it teaches nothing. */
    val guessed: Boolean,
    val caption: String?,
    val spokenCaption: String?,
    /** The next instant a rule that needs no location may change the answer. */
    val nextChange: Instant?,
)

/**
 * The freshest fix, as [chooseTrip] reads it (rule 5): its time, its
 * accuracy, its speed ([speedMps], null when unknown), whether it lies on
 * land ([onLand], near `land`) and the straight line from it to each terminal
 * [crowMm] can measure, in whole mm. Never coordinates. In memory only, never
 * stored; it never decides a terminal, only which end of a trip is FROM.
 */
data class TripFix(
    val observedAt: Instant,
    val accuracyMeters: Double,
    val crowMm: Map<String, Long>,
    val demo: TravelDemo = TravelDemo(),
    val speedMps: Double? = null,
    val onLand: Boolean = true,
) {
    override fun toString(): String = "TripFix(redacted)"
}

/**
 * [chooseTrip]'s inputs. [pick] is the stored pick after [settlePick];
 * [located] is [located]'s output; [memory] has the most recently recorded
 * entry last; [seed] is the fallback's pick or the migrated commute, used
 * until the memory has entries.
 */
data class TripInput(
    val catalog: TripCatalog,
    val boards: List<TripBoard>,
    val timeZone: String,
    val now: Instant,
    val trip: TripPair? = null,
    val pick: Pick? = null,
    val located: Located? = null,
    val memory: List<TripEntry> = emptyList(),
    val seed: TripPair? = null,
    /** The language of the captions (docs/localization.md). */
    val lang: String = ENGLISH,
    /** The freshest fix (rule 5), or null. */
    val fix: TripFix? = null,
)

/** The caption above the route and the lead of the spoken route element; both null for none. */
data class TripCaption(
    val caption: String?,
    val spokenCaption: String?,
)

private val NO_CAPTION = TripCaption(null, null)

private fun captionOf(
    lang: String,
    id: String,
) = TripCaption(tr(lang, "trip.$id.caption"), tr(lang, "trip.$id.spoken"))

/**
 * The caption for a trip's source. No times, so the same in 12 h and 24 h.
 * `DEMO LOCATION` (invariant 6) wins even over an unconfirmed terminal;
 * `NEAR YOU` only when location decided and confirmed this visit.
 */
fun tripCaption(
    source: TripSource,
    located: Located?,
    lang: String = ENGLISH,
): TripCaption =
    when (source) {
        TripSource.Near -> {
            when {
                located == null -> NO_CAPTION
                located.demo.table || located.demo.location -> captionOf(lang, "demo")
                located.confirmed -> captionOf(lang, "near")
                else -> NO_CAPTION
            }
        }

        TripSource.Trip -> {
            captionOf(lang, "trip")
        }

        TripSource.Return -> {
            captionOf(lang, "return")
        }

        // A pick has none: the rider chose it, and FROM and TO are the controls that change it.
        TripSource.Pick, TripSource.Usual, TripSource.Recent, TripSource.TimeOfDay, TripSource.None -> {
            NO_CAPTION
        }
    }

enum class LastKind(
    val wire: String,
) {
    /** Missing data is never "no boat". */
    Unknown("unknown"),
    None("none"),
    At("at"),
}

/** The last boat of a service date: [at] only with [LastKind.At]. */
data class LastDeparture(
    val kind: LastKind,
    val at: Instant?,
)

private val LAST_UNKNOWN = LastDeparture(LastKind.Unknown, null)
private val LAST_NONE = LastDeparture(LastKind.None, null)

/**
 * The latest timetable departure among [serviceDate]'s sailings that a rider
 * can board and leave. Status and predictions are ignored, so realtime never
 * moves the direction; an after-midnight trip and a stay-aboard through trip
 * on that service date count. Unknown when the date isn't on the board, isn't
 * covered or has unknown status.
 * Flow: docs/flows/trip.md#choose-without-a-location
 */
fun lastDeparture(
    board: DepartureBoard,
    serviceDate: String,
): LastDeparture {
    val status = board.dates.firstOrNull { it.date == serviceDate }?.status
    val latest =
        board.sailings
            .filter { it.serviceDate == serviceDate && it.boarding != StopAccess.None && it.alighting != StopAccess.None }
            .maxOfOrNull { parseInstant(it.scheduledDeparture) }
    return when {
        status == null || status == DateStatus.NotCovered || status == DateStatus.Unknown -> LAST_UNKNOWN
        status == DateStatus.NoService || latest == null -> LAST_NONE
        else -> LastDeparture(LastKind.At, latest)
    }
}

private fun TripBoardDay?.last(): LastDeparture =
    when {
        this == null || status == DateStatus.NotCovered || status == DateStatus.Unknown -> LAST_UNKNOWN
        status == DateStatus.NoService || lastDeparture == null -> LAST_NONE
        else -> LastDeparture(LastKind.At, lastDeparture)
    }

private const val MAX_REPLACEMENT_HOPS = 8

/** A stored terminal id, followed through the catalog's `replacedBy`. */
private fun TripCatalog.current(id: String): String {
    var current = id
    repeat(MAX_REPLACEMENT_HOPS) { current = replacedBy[current] ?: return current }
    return current
}

private fun TripCatalog.current(pair: TripPair) = TripPair(current(pair.from), current(pair.to))

/**
 * The likely destination for a first visit at [terminal]: the one with the
 * most sailings on today's terminal-local date; when none runs today, on the
 * next date one does; ties, and no such date, go to the catalog's terminal
 * order. Null when the catalog has no pair from the terminal.
 * Flow: docs/flows/trip.md#guess-the-destination
 */
fun defaultDestination(
    catalog: TripCatalog,
    boards: List<TripBoard>,
    terminal: String,
    now: Instant,
    timeZone: String,
): String? {
    val today = localDate(now, timeZone)
    val order = catalog.terminals.map { it.id }
    val from = catalog.current(terminal)
    val destinations =
        catalog.pairs
            .filter { it.from == from }
            .map { it.to }
            .distinct()
            .sortedBy { order.indexOf(it).takeIf { i -> i >= 0 } ?: Int.MAX_VALUE }
    val running =
        destinations.associateWith { to ->
            boards
                .firstOrNull { it.from == from && it.to == to }
                ?.days
                .orEmpty()
                .filter { it.status == DateStatus.Service && it.sailings > 0 && it.date >= today }
        }
    val date = running.values.flatten().minOfOrNull { it.date }
    // The first of the largest: a tie goes to the catalog's order.
    return destinations.maxByOrNull { to -> running[to]?.firstOrNull { it.date == date }?.sailings ?: 0 }
}

/** The end of the trip a picker changes: `Leaving from` or `Going to`. */
enum class TripStop { From, To }

/**
 * The trip after the rider picks [terminal] for one end of [shown], or null
 * when the pick changes nothing. The other end stays when the timetable has
 * the pair. Picking the terminal at the other end swaps the trip, when there
 * are boats that way. A new FROM with no boats to TO goes to its
 * [defaultDestination]. A pair counts as served whatever today's boats are.
 * Flow: docs/flows/trip.md#settle-a-pick
 */
@Suppress("LongParameterList") // The timetable, the trip on screen and the pick.
fun pickStop(
    catalog: TripCatalog,
    boards: List<TripBoard>,
    shown: TripPair?,
    stop: TripStop,
    terminal: String,
    now: Instant,
    timeZone: String,
): TripPair? {
    val picked = catalog.current(terminal)
    val current = shown?.let(catalog::current)
    // The trip with the picked end changed: turned around when that end is the terminal at the other one.
    val changed =
        when (stop) {
            TripStop.From -> current?.let { if (picked == it.to) it.reversed else TripPair(picked, it.to) }
            TripStop.To -> current?.let { if (picked == it.from) it.reversed else TripPair(it.from, picked) }
        }
    return when {
        changed != null && changed in catalog.pairs -> changed
        stop == TripStop.To -> null
        else -> defaultDestination(catalog, boards, picked, now, timeZone)?.let { TripPair(picked, it) }
    }
}

/** A remembered entry (ids followed through `replacedBy`) and its place in the list: the order of recording. */
private class Seen(
    val entry: TripEntry,
    val index: Int,
) {
    val pair = TripPair(entry.from, entry.to)
    val weight: Int
        get() =
            when {
                entry.picked -> TripTuning.WEIGHT_PICKED
                entry.guessed -> TripTuning.WEIGHT_GUESSED
                else -> TripTuning.WEIGHT_LOOKED
            }
}

/** Looked at most recently: the later date, then the later quarter hour, then the later in the list. */
private val RECENCY = compareBy<Seen>({ it.entry.date }, { it.entry.lastAt }, { it.index })

/** The way back's horizon `H`, and whether a way back applies today at all. */
private class Horizon(
    val until: Instant,
    val applies: Boolean,
)

private class TripScene(
    private val input: TripInput,
) {
    private val catalog = input.catalog
    private val now = input.now
    private val today = localDate(now, input.timeZone)
    private val nextMidnight = wall(addDays(today, 1), 0)
    private val noon = wall(today, TripTuning.NOON_MINUTES)
    private val seen =
        input.memory.mapIndexed { i, e ->
            Seen(e.copy(near = e.near?.let(catalog::current), from = catalog.current(e.from), to = catalog.current(e.to)), i)
        }
    private val todays = seen.filter { it.entry.date == today }

    /** `located` with its ids followed through the catalog's retirements. */
    private val located =
        input.located?.let { l -> l.copy(terminal = l.terminal?.let(catalog::current), candidates = l.candidates.map(catalog::current)) }

    /** The engine never turns a trip round onto a pair the catalog has no service for. */
    private fun served(pair: TripPair) = pair in catalog.pairs

    /** The entries that score: the 56 days up to today. */
    private val scoring = seen.filter { daysBetween(it.entry.date, today) in 0..TripTuning.SCORE_DAYS }

    /** A wall-clock minute of a terminal-local date, as an instant (1440 is the next midnight). */
    private fun wall(
        date: String,
        minutes: Int,
    ): Instant {
        val perHour = MINUTES_PER_HOUR.toInt()
        val perDay = perHour * HOURS_PER_DAY
        val minute = minutes % perDay
        return zonedInstant(addDays(date, (minutes / perDay).toLong()), minute / perHour, minute % perHour, input.timeZone)
    }

    private fun choice(
        pair: TripPair,
        source: TripSource,
        nextChange: Instant? = null,
        guessed: Boolean = false,
    ): TripChoice {
        val caption = tripCaption(source, located, input.lang)
        return TripChoice(pair.from, pair.to, source, guessed, caption.caption, caption.spokenCaption, nextChange)
    }

    /**
     * Whether the fix still counts for rule 5: a real accuracy, not from the
     * future, at most 15 min old, and plausibly where the rider is waiting:
     * on land, at walking pace or slower (or no speed reported). A fix from
     * the boat out on the water, or from a bike, a car or a train, never
     * turns a trip.
     */
    private fun usable(fix: TripFix?): TripFix? =
        fix?.takeIf {
            it.accuracyMeters > 0 &&
                it.onLand &&
                (it.speedMps == null || it.speedMps <= TripTuning.DIRECTION_MOVING_ABOVE_MPS) &&
                it.observedAt <= now.plusSeconds(TripTuning.DIRECTION_FUTURE_TOLERANCE_SECONDS) &&
                now <= it.observedAt.plus(Duration.ofMinutes(TripTuning.DIRECTION_FIX_MAX_AGE_MINUTES))
        }

    /**
     * Rule 5: an automatic choice never shows a
     * trip towards where the rider plainly is. With a located terminal, that
     * is a TO equal to it; with none, a TO whose straight line from the
     * freshest fix is shorter than FROM's by more than max(3 × accuracy,
     * 150 m), from a fix on land at walking pace or slower ([usable]). Such a
     * trip is turned round, or failing a pair back, shows the nearer end's
     * default destination. A trip in progress and a pick are the rider's own:
     * unchanged.
     * Flow: docs/flows/trip.md#never-head-towards-the-rider
     */
    fun neverTowardsHere(choice: TripChoice): TripChoice {
        val automatic = choice.source in setOf(TripSource.Near, TripSource.Recent, TripSource.Return, TripSource.TimeOfDay)
        val from = choice.from?.takeIf { automatic }
        val to = choice.to
        if (from == null || to == null || !towardsHere(from, to)) return choice
        val caption = tripCaption(TripSource.Near, located ?: input.fix?.let { Located(null, emptyList(), false, it.demo) }, input.lang)
        // The reverse pair; failing that, the nearer end's default destination, a guess; failing that, unchanged.
        val back = TripPair(to, from).takeIf(::served)
        val next = if (back == null) defaultDestination(catalog, input.boards, to, now, input.timeZone) else null
        val pair = back ?: next?.let { TripPair(to, it) }
        return pair?.let {
            TripChoice(it.from, it.to, TripSource.Near, back == null, caption.caption, caption.spokenCaption, choice.nextChange)
        } ?: choice
    }

    /** Whether TO is plainly where the rider is: the located terminal, else the fix's straight lines. */
    private fun towardsHere(
        from: String,
        to: String,
    ): Boolean {
        val terminal = located?.terminal
        val fix = usable(input.fix)
        return when {
            // A located terminal outranks the straight line (across water the line can name the wrong side).
            terminal != null -> to == terminal

            fix == null -> false

            else -> plainlyNearer(fix, from, to)
        }
    }

    /** TO within 20 km, and nearer than FROM by more than max(3 × accuracy, 150 m), in a straight line. */
    private fun plainlyNearer(
        fix: TripFix,
        from: String,
        to: String,
    ): Boolean {
        val crow = fix.crowMm.mapKeys { (id, _) -> catalog.current(id) }
        val margin =
            maxOf(
                ceil(TripTuning.DIRECTION_MARGIN_ACCURACY_TIMES * MM_PER_METER * fix.accuracyMeters).toLong(),
                TripTuning.DIRECTION_MARGIN_MIN_METERS * MM_PER_METER.toLong(),
            )
        val f = crow[from]
        val t = crow[to]
        // Past 20 km the rider is far from every terminal (`nearestTerminal` says far): at neither end.
        return f != null && t != null && t <= TripTuning.DIRECTION_NEAR_WITHIN_METERS * MM_PER_METER.toLong() && f - t > margin
    }

    /**
     * Rule 1: a trip in progress keeps its terminals; location never changes them.
     * Flow: docs/flows/trip.md#keep-a-trip-in-progress
     */
    fun inProgress(): TripChoice? = input.trip?.let { choice(catalog.current(it), TripSource.Trip) }

    /**
     * Rule 2: a manual pick, while the rider keeps coming back to it and hasn't been seen at another terminal.
     * Flow: docs/flows/trip.md#settle-a-pick
     */
    fun picked(): TripChoice? {
        val pick = input.pick ?: return null
        val pair = catalog.current(TripPair(pick.from, pick.to))
        val at = located?.terminal?.takeIf { located.confirmed }
        val moved = at != null && at != pair.from && at !in pick.at.map(catalog::current)
        val expires = pick.lastShownAt.plus(Duration.ofHours(TripTuning.KEEP_HOURS))
        val grace = now < pick.setAt.plus(Duration.ofMinutes(TripTuning.PICK_GRACE_MINUTES))
        val live = now < expires && (grace || !moved)
        return choice(pair, TripSource.Pick, expires).takeIf { live }
    }

    /** The pair with the highest score above [above]; ties to the pair looked at most recently, then the catalog's order. */
    private fun best(
        entries: List<Seen>,
        above: Int,
    ): TripPair? =
        entries
            .groupBy { it.pair }
            .filterValues { list -> list.sumOf { it.weight } > above }
            .entries
            .maxWithOrNull(
                compareBy<Map.Entry<TripPair, List<Seen>>> { (_, list) -> list.sumOf { it.weight } }
                    .thenBy(RECENCY) { (_, list) -> list.maxWith(RECENCY) }
                    .thenByDescending { (pair, _) -> catalog.pairs.indexOf(pair).takeIf { it >= 0 } ?: Int.MAX_VALUE },
            )?.key

    /** A pair picked on two or more of the 14 dates ending today: it wins outright, the most recently picked if two qualify. */
    private fun newHabit(entries: List<Seen>): TripPair? =
        entries
            .filter { it.entry.picked && daysBetween(it.entry.date, today) in 0 until TripTuning.NEW_HABIT_WITHIN_DATES }
            .groupBy { it.pair }
            .filterValues { list -> list.map { it.entry.date }.distinct().size >= TripTuning.NEW_HABIT_PICKS }
            .entries
            .maxWithOrNull(compareBy(RECENCY) { (_, list) -> list.maxWith(RECENCY) })
            ?.key

    /**
     * Rule 3: a located terminal, or the candidates between which the rider
     * stands. Today's way back, then habit, then the default destination
     * (a guess).
     * Flow: docs/flows/trip.md#start-from-the-located-terminal
     */
    fun near(): TripChoice? {
        val places = located?.terminal?.let(::listOf) ?: located?.candidates.orEmpty()
        // Habit is keyed by where the rider was. Between candidates (and in the stricter memory shape) FROM counts too.
        val byFrom = located?.terminal == null || TripTuning.MEMORY_SHAPE == MemoryShape.PairsAndTimes
        // Today beats habit, but never onto a pair without service.
        val wayBack =
            todays
                .filter { it.entry.to in places && served(it.pair.reversed) }
                .maxWithOrNull(RECENCY)
                ?.pair
                ?.reversed
        val around = scoring.filter { it.entry.near in places || (byFrom && it.entry.from in places) }
        val known = wayBack ?: newHabit(around) ?: best(around, above = 0)
        // The default is a guess, from the terminal (or the quickest candidate to reach that has a pair).
        val guess =
            places.firstNotNullOfOrNull { from ->
                defaultDestination(catalog, input.boards, from, now, input.timeZone)?.let { TripPair(from, it) }
            }
        return (known ?: guess)?.let { choice(it, TripSource.Near, guessed = known == null) }
    }

    /** A pair's last departure on a date; none when the catalog has no service for the pair. */
    private fun last(
        pair: TripPair,
        date: String,
    ): LastDeparture =
        if (served(pair)) {
            input.boards
                .firstOrNull { it.from == pair.from && it.to == pair.to }
                ?.days
                ?.firstOrNull { it.date == date }
                .last()
        } else {
            LAST_NONE
        }

    private fun horizon(back: TripPair): Horizon {
        val last = last(back, today)
        val at = last.at
        return when {
            // Missing data is never "no boat": the way back stays until midnight.
            last.kind == LastKind.Unknown -> Horizon(nextMidnight, applies = true)

            // No boat back today: the way back never applies.
            at == null -> Horizon(noon, applies = false)

            else -> Horizon(maxOf(at, wall(today, TripTuning.EVENING_FLOOR_MINUTES)), applies = true)
        }
    }

    /**
     * Rule 4: no located terminal. The trip last looked at today for two
     * hours (and never before the boat shown has left); then its way back
     * while one applies; else the time of day.
     * Flow: docs/flows/trip.md#choose-without-a-location
     */
    fun unlocated(): TripChoice {
        val latest = todays.maxWithOrNull(RECENCY) ?: return timeOfDay()
        val looked = wall(today, latest.entry.lastAt).plus(Duration.ofHours(TripTuning.KEEP_HOURS))
        val boat = latest.entry.boatAt?.let { wall(today, it) }
        // An entry is today's only until midnight.
        val keepUntil = minOf(maxOf(looked, boat ?: looked), nextMidnight)
        val back = latest.pair.reversed
        val h = horizon(back)
        val wentBack = todays.any { it !== latest && it.pair == back }
        return when {
            now < keepUntil -> choice(latest.pair, TripSource.Recent, keepUntil)
            !wentBack && h.applies && now < h.until -> choice(back, TripSource.Return, h.until)
            else -> timeOfDay()
        }
    }

    /**
     * The learned first trip of the day before noon and after the last boat back; its reverse in between.
     * Flow: docs/flows/trip.md#choose-without-a-location
     */
    private fun timeOfDay(): TripChoice {
        val (morning, later) = scoring.partition { it.entry.firstAt < TripTuning.NOON_MINUTES }
        val first = best(morning, above = -1) ?: best(later, above = -1)?.reversed
        val seed = input.seed?.let(catalog::current)
        return when {
            first != null -> turning(first)

            // A seed alone is shown as it is, at any hour.
            seed != null -> choice(seed, TripSource.TimeOfDay)

            else -> TripChoice(null, null, TripSource.None, guessed = false, caption = null, spokenCaption = null, nextChange = null)
        }
    }

    private fun turning(first: TripPair): TripChoice {
        val back = first.reversed
        val h = horizon(back)
        // A boat after midnight: yesterday's last boat back hasn't left yet.
        val carry = last(back, addDays(today, -1)).at?.takeIf { now < it }
        val showBack = (now >= noon && now < h.until) || carry != null
        val tomorrowNoon = wall(addDays(today, 1), TripTuning.NOON_MINUTES)
        val nextChange = listOfNotNull(carry, noon, h.until, tomorrowNoon).filter { it > now }.minOrNull()
        return choice(if (showBack) back else first, TripSource.TimeOfDay, nextChange)
    }
}

private const val HOURS_PER_DAY = 24
private const val MM_PER_METER = 1000.0

/**
 * The trip on screen. The first rule that applies wins: (1) a trip in
 * progress; (2) a manual pick that's still live; (3) a located terminal:
 * today's way back, then habit, then its default destination; (4) with no
 * located terminal, the trip last looked at, its way back, or the time of
 * day. Stored terminal ids are followed through `catalog.replacedBy`. The
 * platform runs it before it resolves the board.
 */
fun chooseTrip(input: TripInput): TripChoice {
    val scene = TripScene(input)
    val choice = scene.inProgress() ?: scene.picked() ?: scene.near() ?: scene.unlocated()
    return scene.neverTowardsHere(choice)
}

/** Rule 5 alone, on a choice already made (the main screen: whether a new fix turns the trip on screen round). */
fun neverTowardsHere(
    input: TripInput,
    choice: TripChoice,
): TripChoice = TripScene(input).neverTowardsHere(choice)

/**
 * On every show and every fix, before [chooseTrip]; the platform stores what
 * it returns, and erases the stored pick when that is null. A pick that has
 * lapsed (two hours after it was last shown) is null, so where the rider was
 * and the exact time of the tap don't stay on the device. Otherwise an
 * unknown `at` is filled by the first confirmed terminal after the pick, and
 * a pick made between candidates is narrowed to the one that is confirmed.
 * Flow: docs/flows/trip.md#settle-a-pick
 */
fun settlePick(
    pick: Pick?,
    located: Located?,
    now: Instant,
): Pick? {
    val live = pick?.takeIf { now < it.lastShownAt.plus(Duration.ofHours(TripTuning.KEEP_HOURS)) } ?: return null
    val terminal = located?.terminal?.takeIf { located.confirmed }
    val settles = terminal != null && (live.at.isEmpty() || (live.at.size > 1 && terminal in live.at))
    return if (terminal != null && settles) live.copy(at = listOf(terminal)) else live
}

/**
 * [pickTrip]'s answer: the pick to store (null: back to automatic) and the
 * look to record (the platform adds the boat, the estimate and `replaces`).
 */
data class PickResult(
    val pick: Pick?,
    val look: TripLook?,
)

/**
 * A flip, a pick in the sheet, Woodstock's switch or an explicit open of a
 * pair. A choice is always a pick, also when it is the trip already shown: a
 * manual pick always wins. [choice] null is `Closest to me`: back to
 * automatic, nothing to record. The pick's `at` is where the rider was: a
 * confirmed terminal, else the candidates, else unknown (a terminal only
 * carried from an earlier visit doesn't count; [settlePick] fills it in).
 * Flow: docs/flows/trip.md#settle-a-pick
 */
fun pickTrip(
    input: TripInput,
    choice: TripPair?,
): PickResult {
    if (choice == null) return PickResult(null, null)
    val located = input.located
    val terminal = located?.terminal
    val at =
        when {
            located == null -> emptyList()
            terminal == null -> located.candidates
            located.confirmed -> listOf(terminal)
            else -> emptyList()
        }
    return PickResult(
        pick = Pick(choice.from, choice.to, setAt = input.now, lastShownAt = input.now, at = at),
        look = TripLook(near = terminal ?: located?.candidates?.firstOrNull(), from = choice.from, to = choice.to, picked = true),
    )
}

/**
 * What a screen reader hears, once, when the trip changes on its own: `Now
 * showing {from} to {to}.`, with `, near you` when location decided and
 * confirmed it. Null on the first draw and when FROM and TO are unchanged.
 * Spoken only: there is no visible form.
 */
fun tripAnnouncement(
    previous: TripChoice?,
    next: TripChoice,
    catalog: TripCatalog,
    lang: String = ENGLISH,
): String? {
    fun name(id: String) = catalog.terminals.firstOrNull { it.id == id }?.name ?: id
    val changed = previous?.from != null && previous.to != null && (previous.from != next.from || previous.to != next.to)
    if (!changed || next.from == null || next.to == null) return null
    val near = next.caption == tr(lang, "trip.near.caption")
    return tr(lang, if (near) "trip.nowShowingNear" else "trip.nowShowing", "from" to name(next.from), "to" to name(next.to))
}

/** Whether to show the ask, and whether location is really on. */
data class SetupState(
    val ask: Boolean,
    val locationOn: Boolean,
    /** Finding the terminal isn't finished: the ask is answered, location is on and no trip is known yet. */
    val find: Boolean,
)

/**
 * The ask is shown once per install ([askedAt] lives on the device only, so a
 * restore or a reinstall asks again, once). The switch shows what's true: on
 * only with both the rider's wish and the OS grant. [known]: a trip is
 * remembered, picked or set up on this device.
 */
fun setupState(
    useLocation: Boolean,
    askedAt: Instant?,
    granted: Boolean,
    known: Boolean,
): SetupState {
    val locationOn = useLocation && granted
    return SetupState(ask = askedAt == null, locationOn = locationOn, find = askedAt != null && locationOn && !known)
}
