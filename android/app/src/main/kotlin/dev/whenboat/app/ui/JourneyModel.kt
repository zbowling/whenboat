// The journey line in the main screen's model (docs/domain/commute-model.md,
// "The journey line"): `You · 0.6 mi away · 15 min walk` above FROM. Every
// word is :core youLine's; this only gathers its inputs from the answer and
// the in-memory location state. Pure.
@file:Suppress("MatchingDeclarationName") // JourneyUi and journeyUi, the model's type and its builder.

package dev.whenboat.app.ui

import dev.whenboat.app.here.HereRoute
import dev.whenboat.app.here.HereTravel
import dev.whenboat.core.engine.Answer
import dev.whenboat.core.engine.Directions
import dev.whenboat.core.engine.DistanceUnits
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.TravelBasis
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.YouLine
import dev.whenboat.core.engine.YouLineInput
import dev.whenboat.core.engine.YouLocation
import dev.whenboat.core.engine.distanceUnits
import dev.whenboat.core.engine.locationApplies
import dev.whenboat.core.engine.youLine
import java.time.Instant
import java.util.Locale

/**
 * The journey line for one answer: the engine's [line] (null: the route as it
 * always was) and FROM's spoken value. Kept in memory with the answer only;
 * it prints redacted, because its input holds the straight-line distance.
 */
data class JourneyUi(
    private val input: YouLineInput,
    /** When the line must go if no newer fix has come (just after the fix stops counting); null when nothing is shown. */
    val until: Instant? = null,
    /** The engine's language for the line's words. */
    private val lang: String = ENGLISH,
) {
    /** `You · 0.6 mi away · 15 min walk`, its parts and what it says; null when the line is hidden. */
    val line: YouLine? = youLine(input, lang).line

    /** A fresh fix that gave no estimate to FROM in [gettingThere]: no directions button (:core `Directions.hidden`). */
    fun hidesDirections(gettingThere: String): Boolean = Directions.hidden(gettingThere, input.location, input.hereBand)

    /**
     * FROM as a screen reader hears it, with [from] as FROM's own words (the
     * terminal's name; Woodstock's dock label and official name): `From San
     * Francisco Ferry Building, 0.6 miles away in a straight line, 15
     * minutes' walk`, or `From San Francisco Ferry Building` with no line.
     */
    fun spokenFrom(from: String): String = youLine(input.copy(from = from), lang).spokenFrom

    override fun toString(): String = "JourneyUi(redacted)"
}

/** The units the distance is shown in: the phone's region (open question J5; there is no app setting). */
fun deviceDistanceUnits(locale: Locale = Locale.getDefault(Locale.Category.FORMAT)): DistanceUnits =
    distanceUnits(locale.country.ifEmpty { null })

/**
 * The lookup the answer's number came from (labels/cases.json `youLocations`
 * `mode`): its own mode, a drive floor's drive, else the mode chosen for the
 * fix (a walk by default).
 */
private fun TravelBasis.mode(travel: HereTravel?): TravelMode =
    when (this) {
        is TravelBasis.Estimate -> mode
        is TravelBasis.DriveFloor -> TravelMode.Drive
        else -> travel?.here?.mode ?: TravelMode.Walk
    }

/**
 * The commute model's journey line for [route]'s answer: the footnote's own
 * basis (so the leg is the number the leave time used), the fix that answer
 * used and the gate test it used. Null for a commute-era route, which keeps
 * today's route exactly.
 */
fun journeyUi(
    inputs: UiInputs,
    route: RouteContext,
    answer: Answer,
    hereRoute: HereRoute?,
    travel: HereTravel?,
): JourneyUi? {
    val side = route.trip
    val paced = route.plan.paced
    if (side == null || paced == null) return null
    val basis = if (answer.atTerminal) TravelBasis.AtTerminal else answer.travel ?: paced.travel
    val located = inputs.here
    val applies = locationApplies(route.from.pairTerminal(), route.to.pairTerminal())
    val fix =
        if (located != null && hereRoute != null) {
            val wanted = inputs.trips.locationOn && applies
            val listed = located.table?.let { hereRoute.from in it.terminals } ?: !located.state.noTable
            located.state.journey(hereRoute, located.access, wanted, basis.mode(travel), inputs.now, listed)
        } else {
            null
        }
    return JourneyUi(
        YouLineInput(
            location = fix?.location ?: YouLocation.Off,
            atFrom = paced.atFrom || answer.atTerminal,
            atTo = fix?.atTo == true,
            crowMm = fix?.crowMm,
            units = inputs.units,
            basis = basis,
            ownWay = side.ownTime || side.setting == GettingThere.Other,
            hereBand = fix?.hereBand == true,
            early = fix?.early == true,
            accessTo = route.plan.accessTo,
            from = route.from.name,
        ),
        // Just after the last instant the fix counts: the screen wakes then and the line goes.
        until = fix?.until?.plusMillis(1),
        lang = inputs.lang,
    )
}
