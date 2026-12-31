// The commute model's route and plan (docs/domain/commute-model.md): which
// pair a surface shows (the engine's trip on the main screen, the decision's
// leg on a widget) and the usual-time plan every surface starts from. Pure.
package dev.whenboat.app.ui

import dev.whenboat.app.Variant
import dev.whenboat.app.data.DriverDefaults
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.here.TripSide
import dev.whenboat.app.here.usualPlan
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.shownGettingThere
import dev.whenboat.app.settings.typedTime
import dev.whenboat.app.trips.timing
import dev.whenboat.app.variant.variantRoutes
import dev.whenboat.core.engine.AccessTo
import dev.whenboat.core.engine.Decision
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.PlanLine
import dev.whenboat.core.engine.TooFarFlag
import dev.whenboat.core.engine.TripChoice
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.engine.TripPair
import dev.whenboat.core.engine.locationApplies
import dev.whenboat.core.engine.neverTimed
import dev.whenboat.core.engine.tooFarFromFlag
import dev.whenboat.core.engine.tooFarWay
import dev.whenboat.core.engine.untimed
import dev.whenboat.core.engine.untimedPlan
import dev.whenboat.core.engine.usualMinutes
import dev.whenboat.core.model.TelemetrySource
import java.time.Instant

/**
 * What the commute model reads besides the settings: the trip memory and the
 * decision from the device file, whether location is on (the rider's wish AND
 * the grant), and on the main screen only the trip `chooseTrip` gave and
 * whether the `Not your trip?` hint still shows. Widgets, the tile and
 * shortcuts get the memory and the decision, never a choice.
 */
data class TripsInputs(
    val memory: List<TripEntry> = emptyList(),
    val decision: Decision? = null,
    val locationOn: Boolean = false,
    val choice: TripChoice? = null,
    val hint: Boolean = false,
    /** What the app last said about being too far to walk or bike to the terminal; surfaces without location read it. */
    val tooFarFlag: TooFarFlag? = null,
    /** This device has location, for live data: with it off, a time nobody set is no time ([shownPlan]). */
    val canLocate: Boolean = false,
) {
    /** Location could be on and isn't: the switch, the grant (approximate counts as off) or the whole phone. */
    val locationOff: Boolean get() = canLocate && !locationOn

    override fun toString(): String = "TripsInputs(redacted)"
}

/**
 * `chooseTrip`'s seed: the rider's own (the terminal list's pick, a migrated
 * commute), else for a product with fixed routes its first one. Woodstock has
 * no terminal list: with nothing known it shows `Towards Oakland`
 * (commute-model.md "The fallback", fixture `woodstock-first-launch`).
 */
fun tripSeed(
    snapshot: TimetableSnapshot,
    settings: AppSettings,
): TripPair? =
    settings.seed?.let { TripPair(it.from, it.to) }
        ?: variantRoutes?.let { defaultPair(snapshot) }?.let { TripPair(it.from, it.to) }

/**
 * The commute model's travel inputs for a board from [fromId]: `Getting
 * there`, the usual time `T` and the pace. [now] in [timeZone] (the
 * timetable's, as recordLook dates a look) says which remembered dates are
 * before today.
 */
fun tripSide(
    settings: AppSettings,
    fromId: String,
    trips: TripsInputs,
    now: Instant,
    timeZone: String,
    minutes: Int? = null,
): TripSide {
    val usual = usualMinutes(fromId, settings.timing(trips.locationOn, listOf(fromId)), trips.memory, settings.pace, now, timeZone)
    val own = settings.typedTime(fromId)?.ownTime == true
    return TripSide(
        // A terminal the rider reaches their own way (a migrated bike or bus leg) never uses an estimate until they
        // tap `Use WhenBoat's estimate` (commute-model.md section 3; travel-time.md "Bike" B4): to the location side it
        // is `Custom time`, as on Apple and the web board. The settings keep the rider's own choice.
        // The way of getting to this FROM: its own choice, else the default.
        setting = settings.shownGettingThere(fromId),
        // A decision leg's minutes are the usual time as the app last worked it out. It is only as fresh as the
        // last decision, so it may add time and never remove any: the longer of it and the usual time now. A
        // leg's longer number isn't one the dates before today give now (a pace changed since, say), so it
        // never reads `Your usual`.
        usual = if (minutes != null && minutes > usual.minutes) usual.copy(minutes = minutes, pastDate = false) else usual,
        pace = settings.pace,
        typedDrive = settings.typedTime(fromId)?.drove == true,
        ownTime = own,
    )
}

/**
 * The commute model's plan with no location: the usual time `T`, the buffer
 * and the terminal's boarding line (WhenBoat only). The main screen replaces
 * `paced` with the in-memory state's ([HereState.travel]).
 */
fun tripPlan(
    side: TripSide,
    settings: AppSettings,
    line: PlanLine?,
): Plan {
    val accessTo = Variant.current.accessTo
    return Plan(
        accessMinutes = side.usual.minutes,
        marginMinutes = settings.bufferMinutes.coerceAtLeast(0),
        placeLabel = null,
        ownMinutes = true,
        accessTo = accessTo,
        line = line.takeIf { accessTo == AccessTo.Terminal },
        paced = usualPlan(side),
    )
}

/**
 * The plan a surface answers with: [tripPlan], or no time to the terminal at
 * all when location is off and the rider's time is only the default.
 * Flow: docs/flows/time-to-terminal.md#know-when-there-is-no-time
 */
fun shownPlan(
    side: TripSide,
    settings: AppSettings,
    line: PlanLine?,
    trips: TripsInputs,
): Plan =
    if (untimed(trips.canLocate, trips.locationOn, side.usual.source)) {
        val accessTo = Variant.current.accessTo
        untimedPlan(accessTo, line.takeIf { accessTo == AccessTo.Terminal })
    } else {
        tripPlan(side, settings, line)
    }

/**
 * The plan a surface without location (the widget, the tile) answers with on
 * [route]: the app's too-far flag while it is fresh (travel-time.md "The
 * too-far flag"), and no guessed time to a terminal nobody has ever timed.
 * Flow: docs/flows/time-to-terminal.md#know-when-there-is-no-time
 */
fun glancePlan(
    inputs: UiInputs,
    route: RouteContext,
): Plan {
    val from = route.from.id
    val way = inputs.settings.shownGettingThere(from)
    val trips = inputs.trips
    val far = tooFarFromFlag(trips.tooFarFlag, from, way.tooFarWay(), inputs.now)
    // Another operator's gates are never estimated, so the default stays, as on the main screen.
    val applies = locationApplies(route.from.pairTerminal(), route.to.pairTerminal())
    val estimates = trips.locationOn && applies && inputs.driver.times(from, way)
    val source = route.trip.usual.source
    return route.plan.copy(tooFar = far ?: route.plan.tooFar, unplaced = neverTimed(estimates, from, source, way, trips.memory))
}

/**
 * The commute model's route: [browse] when the caller names a pair, else the trip the
 * engine chose (the main screen), else the decision's current leg (widgets,
 * the tile), else the seed, else the default pair.
 */
@Suppress("LongParameterList", "CyclomaticComplexMethod") // resolveRoute's inputs; one fallback after another.
internal fun tripRoute(
    snapshot: TimetableSnapshot,
    settings: AppSettings,
    browse: BrowseRoute?,
    now: Instant,
    driver: DriverDefaults,
    trips: TripsInputs,
): RouteContext? {
    val choice = trips.choice?.takeIf { it.from != null && it.to != null && browse == null }
    val chosen = choice?.let { BrowseRoute(it.from.orEmpty(), it.to.orEmpty()) }
    val leg = trips.decision?.legAt(now)
    val seed = settings.seed?.let { BrowseRoute(it.from, it.to) }
    val pair =
        listOfNotNull(browse, chosen, leg?.let { BrowseRoute(it.from, it.to) }, seed, defaultPair(snapshot))
            .firstOrNull { it.inProduct() && snapshot.serves(it) }
    val from = pair?.let { snapshot.terminal(it.from) }
    val to = pair?.let { snapshot.terminal(it.to) }
    if (pair == null || from == null || to == null) return null
    val minutes = leg?.takeIf { chosen == null && browse == null && it.from == pair.from && it.to == pair.to }?.minutes
    val side = tripSide(settings, pair.from, trips, now, snapshot.timeZone, minutes)
    val plan = shownPlan(side, settings, driver.line(pair.from, snapshot.timeZone), trips)
    return RouteContext(from, to, plan, TelemetrySource.Browse, side, choice.takeIf { chosen == pair })
}
