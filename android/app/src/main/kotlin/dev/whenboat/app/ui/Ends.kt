// The main screen's answer with both ends of the trip set
// (docs/design/arrive-by.md): the plan from a saved place, or none, and the
// boat for a time to be there by. Only the main screen reads these; every
// other surface stays on the next boat. Pure.
package dev.whenboat.app.ui

import dev.whenboat.app.settings.shownGettingThere
import dev.whenboat.app.trips.ArriveTime
import dev.whenboat.app.trips.FromChoice
import dev.whenboat.app.trips.PlaceChoice
import dev.whenboat.app.trips.PlaceRoutes
import dev.whenboat.app.trips.RouteQuestion
import dev.whenboat.app.trips.SavedPlace
import dev.whenboat.app.trips.ToChoice
import dev.whenboat.app.trips.TripEnds
import dev.whenboat.app.trips.key
import dev.whenboat.app.trips.question
import dev.whenboat.app.trips.timing
import dev.whenboat.core.engine.Answer
import dev.whenboat.core.engine.Arrive
import dev.whenboat.core.engine.ArriveBy
import dev.whenboat.core.engine.ArriveRow
import dev.whenboat.core.engine.FootnoteKind
import dev.whenboat.core.engine.FootnoteSegment
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.Here
import dev.whenboat.core.engine.PacedPlan
import dev.whenboat.core.engine.PlaceLeg
import dev.whenboat.core.engine.PlaceMinutes
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.RowStatus
import dev.whenboat.core.engine.TravelBasis
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.UsualSource
import dev.whenboat.core.engine.UsualTime
import dev.whenboat.core.engine.attributionSegment
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.computeArriving
import dev.whenboat.core.engine.likelyWay
import dev.whenboat.core.engine.locationApplies
import dev.whenboat.core.engine.placeMinutes
import dev.whenboat.core.engine.routedMinutes
import dev.whenboat.core.engine.said
import dev.whenboat.core.engine.sentences
import dev.whenboat.core.engine.tr
import dev.whenboat.core.engine.untimedPlan
import dev.whenboat.core.engine.usualMinutes
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.TravelTable

/** Where the rider leaves from, as the row above FROM shows it. */
sealed interface FromEnd {
    /** Nothing says how long they take: the blue text, and the untimed answer. */
    data object Unset : FromEnd

    data object Here : FromEnd

    /** `12 min to the ferry`, `Set manually`. */
    data class Own(
        val minutes: Int,
    ) : FromEnd

    /** `Your usual time`: learned from their trips. */
    data class Usual(
        val minutes: Int,
    ) : FromEnd

    /** [minutes] is null where the table has none and the rider picked none. */
    data class Place(
        val place: SavedPlace,
        val mode: GettingThere,
        val minutes: Int?,
    ) : FromEnd

    /** The rider leaves from where they are: what a fix says is about this trip. */
    val followsRider: Boolean get() = this !is Place && this != Unset
}

/** Where the rider goes after the ferry, as the row below TO shows it. */
sealed interface ToEnd {
    data object Terminal : ToEnd

    data class Own(
        val own: Int,
    ) : ToEnd

    data class Usual(
        val usual: Int,
    ) : ToEnd

    data class Place(
        val place: SavedPlace,
        val mode: GettingThere,
        val found: Int?,
    ) : ToEnd

    /** From the ferry; null until the rider picks them. */
    val minutes: Int?
        get() =
            when (this) {
                Terminal -> 0
                is Own -> own
                is Usual -> usual
                is Place -> found
            }
}

/** The travel table for a place's minutes at one terminal. */
data class PlaceTable(
    val table: TravelTable?,
    /** The trip's boats use the gates the table counts to. The router answers for every operator's. */
    val covers: Boolean = true,
)

/** What the rider set, and the travel table once a place needs it. */
data class EndsInputs(
    val ends: TripEnds = TripEnds(),
    val table: TravelTable? = null,
    /** The trip's terminals where its boats use other gates than the table's (`locationApplies`): none of its minutes there. */
    private val otherGates: Set<String> = emptySet(),
) {
    /** The table for a place's minutes at [terminal]. */
    fun tableAt(terminal: String): PlaceTable = PlaceTable(table, covers = terminal !in otherGates)

    /** These for a trip on [route]. */
    fun on(route: RouteContext): EndsInputs {
        val from = route.from.pairTerminal()
        val to = route.to.pairTerminal()
        return copy(
            otherGates =
                setOfNotNull(route.from.id.takeUnless { locationApplies(from, to) }, route.to.id.takeUnless { locationApplies(to, from) }),
        )
    }

    /** These with a place just saved, before the stored ones have it. */
    fun saving(place: SavedPlace) = copy(ends = ends.adding(place))

    /**
     * `Custom time` with no minutes, as for a place that has moved: the place's
     * likely way in its stead, or a walk when no way has a time.
     */
    internal fun settled(
        c: PlaceChoice,
        terminal: String,
        leg: PlaceLeg,
        pace: String,
    ): PlaceChoice {
        val place = ends.place(c.place)?.takeIf { c.mode == GettingThere.Other && c.minutes == null } ?: return c
        val way = likelyMode(place, terminal, leg, tableAt(terminal), pace)
        return c.copy(mode = way.takeUnless { it == GettingThere.Other } ?: GettingThere.Walk)
    }

    /**
     * Where the rider goes from [terminal], saved or not. Their own minutes to
     * the ferry say nothing about the way from it, so a place they leave from
     * then has its likely way, unless they gave it minutes this way too.
     */
    fun goingTo(
        terminal: String,
        pace: String,
        usual: Int?,
    ): ToChoice {
        val going = ends.goingTo(terminal, usual)
        return if (going is ToChoice.Place) ToChoice.Place(settled(going.choice, terminal, PlaceLeg.After, pace)) else going
    }

    override fun toString(): String = "EndsInputs(redacted)"
}

/** The main screen's answer with both ends, and what their rows say. */
data class MainEnds(
    val from: FromEnd,
    val to: ToEnd,
    /** The time set for this trip. */
    val time: ArriveTime? = null,
    /** Null with no time, and while the minutes after the ferry aren't known. */
    val arrive: Arrive? = null,
    /** The answer with no boat tapped: the time's boat, else the next one. */
    val untapped: Answer,
    /** The panel shows a boat the rider tapped, not the one the time chose. */
    val picked: Boolean = false,
) {
    override fun toString(): String = "MainEnds(redacted)"

    /** What to ask the router for the trip between [fromId] and [toId]: about the places in use at either end. */
    fun questions(
        fromId: String,
        toId: String,
    ): List<RouteQuestion> =
        listOfNotNull(
            (from as? FromEnd.Place)?.place?.question(fromId, PlaceLeg.To),
            (to as? ToEnd.Place)?.place?.question(toId, PlaceLeg.After),
        )

    /** Minutes in use come from the travel table, for a place at either end. */
    val usesTable: Boolean
        get() =
            (from is FromEnd.Place && from.minutes != null && from.mode != GettingThere.Other) ||
                (time != null && to is ToEnd.Place && to.minutes != null && to.mode != GettingThere.Other)
}

/** A saved place's minutes, and the way they are for ([GettingThere.Other]: the rider's own). */
data class PlaceTime(
    val mode: GettingThere,
    val minutes: Int?,
)

/**
 * The minutes between [place] and [terminal] for the way chosen: the router's
 * when it has answered, else the table's, else the rider's own.
 * Flow: docs/flows/arrive-by.md#time-a-place
 */
@Suppress("LongParameterList") // placeMinutes' inputs, and the choice.
internal fun placeTime(
    choice: PlaceChoice,
    place: SavedPlace,
    terminal: String,
    leg: PlaceLeg,
    table: PlaceTable,
    pace: String,
): PlaceTime {
    val way =
        TravelMode.of(choice.mode.wire).takeIf { choice.mode != GettingThere.Other } ?: return PlaceTime(GettingThere.Other, choice.minutes)
    val routed = place.routes[PlaceRoutes.key(leg, terminal)]?.paths(way)
    val found =
        routedMinutes(table.table, terminal, way, routed, leg, pace, parking = null).takeIf { it is PlaceMinutes.Found }
            ?: placeMinutes(
                table.table.takeIf { table.covers },
                terminal,
                way,
                place.latE6.toLong(),
                place.lonE6.toLong(),
                leg,
                pace,
                parking = null,
            )
    return when {
        found is PlaceMinutes.Found -> PlaceTime(choice.mode, found.minutes)
        choice.minutes != null -> PlaceTime(GettingThere.Other, choice.minutes)
        else -> PlaceTime(choice.mode, null)
    }
}

/** The way a new place starts on ([likelyWay]); [GettingThere.Other] when none has a time. */
internal fun likelyMode(
    place: SavedPlace,
    terminal: String,
    leg: PlaceLeg,
    table: PlaceTable,
    pace: String,
): GettingThere {
    fun minutes(way: GettingThere) = placeTime(PlaceChoice(place.id, way), place, terminal, leg, table, pace).minutes
    return likelyWay(minutes(GettingThere.Walk), minutes(GettingThere.Bike), minutes(GettingThere.Drive)) ?: GettingThere.Other
}

/** The longest of a place's minutes to [terminal]: every way the table has, the rider's [own], and the ones in use. */
internal fun FromEnd.Place.slowest(
    terminal: String,
    table: PlaceTable,
    pace: String,
    own: Int?,
): Int? =
    GettingThere.entries
        .filter { it != GettingThere.Other }
        .mapNotNull { placeTime(PlaceChoice(place.id, it), place, terminal, PlaceLeg.To, table, pace).minutes }
        .plus(listOfNotNull(own, minutes))
        .maxOrNull()

/** The usual time to [terminal], as the answer without ends uses it. */
private fun UiInputs.usualTo(terminal: String): UsualTime =
    usualMinutes(terminal, settings.timing(trips.locationOn, listOf(terminal)), trips.memory, settings.pace, now, snapshot.timeZone)

/** The minutes learned from the rider's trips from [terminal], for `Your usual time` after the ferry. */
internal fun UiInputs.learnedMinutes(terminal: String): Int? = usualTo(terminal).takeIf { it.source == UsualSource.Learned }?.minutes

/** The row above FROM. */
internal fun UiInputs.fromEnd(
    set: EndsInputs,
    terminal: String,
): FromEnd {
    val chosen = set.ends.from[terminal]
    val choice = (chosen as? FromChoice.Place)?.choice
    val place = choice?.let { set.ends.place(it.place) }
    val usual = usualTo(terminal)
    return when {
        chosen == FromChoice.None -> {
            FromEnd.Unset
        }

        place != null -> {
            val settled = set.settled(choice, terminal, PlaceLeg.To, settings.pace)
            val found = placeTime(settled, place, terminal, PlaceLeg.To, set.tableAt(terminal), settings.pace)
            FromEnd.Place(place, found.mode, found.minutes)
        }

        trips.locationOn && settings.shownGettingThere(terminal) != GettingThere.Other -> {
            FromEnd.Here
        }

        usual.source == UsualSource.Typed -> {
            FromEnd.Own(usual.minutes)
        }

        usual.source == UsualSource.Learned -> {
            FromEnd.Usual(usual.minutes)
        }

        // With location on, `Custom time` before a time is set counts the default.
        trips.locationOn -> {
            FromEnd.Own(usual.minutes)
        }

        else -> {
            FromEnd.Unset
        }
    }
}

/** One choice below TO, saved or still being made. [usual]: the learned time to that terminal, when there is one. */
internal fun EndsInputs.toEnd(
    choice: ToChoice,
    terminal: String,
    pace: String,
    usual: Int?,
): ToEnd =
    when (choice) {
        ToChoice.Terminal -> {
            ToEnd.Terminal
        }

        is ToChoice.Minutes -> {
            ToEnd.Own(choice.minutes)
        }

        ToChoice.Usual -> {
            usual?.let { ToEnd.Usual(it) } ?: ToEnd.Terminal
        }

        is ToChoice.Place -> {
            ends.place(choice.choice.place)?.let {
                val settled = settled(choice.choice, terminal, PlaceLeg.After, pace)
                val found = placeTime(settled, it, terminal, PlaceLeg.After, tableAt(terminal), pace)
                ToEnd.Place(it, found.mode, found.minutes)
            } ?: ToEnd.Terminal
        }
    }

/**
 * The plan for a rider who leaves from [end]: a saved place's minutes and
 * name; with nothing set, no time at all. Where they are now and their own
 * time are [plan] as it is.
 */
internal fun leavingPlan(
    end: FromEnd,
    plan: Plan,
): Plan {
    val minutes = (end as? FromEnd.Place)?.minutes
    if (end !is FromEnd.Place || minutes == null) {
        return if (end.followsRider || plan.untimed) plan else untimedPlan(plan.accessTo, plan.line)
    }
    val usual = UsualTime(minutes, UsualSource.Typed, null)
    val drive = end.mode == GettingThere.Drive
    return Plan(
        accessMinutes = minutes,
        marginMinutes = plan.marginMinutes,
        placeLabel = end.place.name.ifEmpty { null },
        ownMinutes = true,
        accessTo = plan.accessTo,
        line = plan.line,
        paced = PacedPlan(minutes, fromBand = false, travel = TravelBasis.Usual(usual), usual = usual, drive = drive),
        origin = true,
    )
}

/** The answer the panel shows, and the ends it was worked out with. */
internal class EndsAnswer(
    val answer: Answer,
    val ends: MainEnds,
)

/**
 * The answer with both ends. [route] already has [leavingPlan]'s plan, and
 * [here] is null when the rider doesn't leave from where they are.
 */
@Suppress("LongParameterList") // What the answer is worked out from, and the two ends.
internal fun endsAnswer(
    inputs: UiInputs,
    set: EndsInputs,
    from: FromEnd,
    route: RouteContext,
    board: DepartureBoard,
    here: Here?,
): EndsAnswer {
    val now = inputs.now
    val to = route.to.id
    val usual = inputs.learnedMinutes(to)
    val toEnd = set.toEnd(set.goingTo(to, inputs.settings.pace, usual), to, inputs.settings.pace, usual)
    val time = set.ends.time(to, now)
    val after = toEnd.minutes
    val tapped = inputs.panelBoat(route)

    if (time == null || after == null) {
        fun answer(boat: String?) =
            computeAnswer(board, now, route.plan, inputs.deviceZone, inputs.clock, here = here, lang = inputs.lang, picked = boat)
        val untapped = answer(null)
        val shown = tapped?.let(::answer) ?: untapped
        return EndsAnswer(shown, MainEnds(from, toEnd, time, null, untapped, shown.picked))
    }
    val by = ArriveBy(time.at, time.setAt, after)

    fun arriving(boat: String?) = arrivingBy(inputs, board, route.plan, by, here, boat)
    val untapped = arriving(null)
    val shown = tapped?.let(::arriving) ?: untapped
    val boat = shown.answer.primary?.sailingId
    val picked = tapped != null && boat == tapped && untapped.answer.primary?.sailingId != tapped
    return EndsAnswer(shown.answer, MainEnds(from, toEnd, time, shown.arrive, untapped.answer, picked))
}

@Suppress("LongParameterList") // computeArriving's inputs.
private fun arrivingBy(
    inputs: UiInputs,
    board: DepartureBoard,
    plan: Plan,
    by: ArriveBy,
    here: Here?,
    boat: String?,
) = computeArriving(board, inputs.now, plan, by, inputs.deviceZone, inputs.clock, here = here, lang = inputs.lang, picked = boat)

/** How many rows a time lists. */
private const val ARRIVE_ROWS = 4

/** What a time adds to the table: when each boat gets the rider there. Null when none of its boats is left to list. */
internal class ThereRows(
    arrive: Arrive,
) {
    private val rows: Map<String, ArriveRow> = arrive.rows.associateBy { it.sailingId }
    private val listed = arrive.listed.toSet()

    operator fun get(sailingId: String): ArriveRow? = rows[sailingId]

    /**
     * The main rows with a time set: the day's boats from the one before
     * [boat], four at most. A boat the engine gives no arrival keeps its
     * words, without the timetable's arrival.
     * Flow: docs/flows/arrive-by.md#list-when-each-boat-gets-there
     */
    fun around(
        all: List<RowStatus>,
        boat: String?,
    ): List<RowStatus> {
        val table = all.filter { it.sailingId in listed }
        return table
            .drop((table.indexOfFirst { it.sailingId == boat } - 1).coerceAtLeast(0))
            .take(ARRIVE_ROWS)
            .map { if (it.sailingId in rows) it else it.copy(arrival = null, arrivalSpoken = null) }
    }

    companion object {
        fun of(
            arrive: Arrive?,
            answer: Answer,
        ): ThereRows? = arrive?.let(::ThereRows)?.takeIf { there -> answer.rows.any { it.sailingId in there.listed } }
    }
}

/** The footnote, with the table's credit when a place's minutes come from it. */
internal fun Answer.footnoteWith(
    ends: MainEnds?,
    lang: String,
): List<FootnoteSegment> {
    if (ends?.usesTable != true || footnote.any { it.kind == FootnoteKind.Attribution }) return footnote
    val demo = footnote.indexOfFirst { it.kind == FootnoteKind.Demo }.takeIf { it >= 0 } ?: footnote.size
    return footnote.take(demo) + attributionSegment(lang) + footnote.drop(demo)
}

/**
 * The panel as heard: why it can't be done, then the answer, then when it
 * gets the rider there, unless the row under TO has said the soonest arrival.
 * [soonest]: the panel comes before that row, so it says it too.
 */
internal fun Arrive.spokenAround(
    answer: String,
    lang: String,
    soonest: Boolean = false,
): String {
    val before = listOf(problem?.title, problem?.aboard, problem?.soonest.takeIf { soonest })
    val after = listOf(there.takeIf { problem == null }, next)
    return sentences(lang, before.mapNotNull { it?.spoken } + answer + after.mapNotNull { it?.spoken })
}

/** The rows' words (`ends.*`), the engine's. */
internal object EndsText {
    /** `14 min drive to the ferry`, `12 min walk from the ferry`. */
    fun minutes(
        n: Int,
        mode: GettingThere,
        leg: PlaceLeg,
        lang: String,
    ): String = tr(lang, "ends.${leg.key}.${mode.wire}", "n" to n)

    /**
     * A line as TalkBack hears it: `15 min to the ferry` with `15 minutes`, in
     * the engine's words for a length, and `, ` for ` · `.
     */
    fun heard(
        text: String,
        lang: String,
    ): String {
        val (before, after) = tr(lang, "arrive.min", "n" to "#").split("#").map(Regex::escape)
        val length = Regex("$before(\\d+)$after(?!\\p{L})")
        return said(lang, length.replace(text) { Regex.escapeReplacement(tr(lang, "arrive.spoken.min", "n" to it.groupValues[1].toInt())) })
    }

    /** `Work · 12 min walk from the ferry`, `Just the ferry terminal`. */
    fun going(
        end: ToEnd,
        lang: String,
    ): String =
        when (end) {
            ToEnd.Terminal -> {
                tr(lang, "ends.terminal")
            }

            is ToEnd.Own -> {
                minutes(end.own, GettingThere.Other, PlaceLeg.After, lang) + DOT_SEPARATOR + tr(lang, "ends.ownTime")
            }

            is ToEnd.Usual -> {
                tr(lang, "ends.usual") + DOT_SEPARATOR + minutes(end.usual, GettingThere.Other, PlaceLeg.After, lang)
            }

            is ToEnd.Place -> {
                end.place.label(lang) + DOT_SEPARATOR +
                    (end.found?.let { minutes(it, end.mode, PlaceLeg.After, lang) } ?: tr(lang, "ends.setMinutes"))
            }
        }
}
