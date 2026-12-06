// Pure presentation model: (snapshot, settings, reminders, now) → what each
// screen shows. Every answer string comes from :core; these files only add the
// small amount of chrome text (captions, footnotes) the design defines.
package dev.whenboat.app.ui

import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.reminders.ReminderNotice
import dev.whenboat.app.settings.AccessMode
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.CommuteSettings
import dev.whenboat.app.settings.WindowSettings
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Direction
import dev.whenboat.core.engine.DirectionChoice
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.addDays
import dev.whenboat.core.engine.chooseDirection
import dev.whenboat.core.engine.clockTime
import dev.whenboat.core.engine.localDate
import dev.whenboat.core.engine.zonedInstant
import dev.whenboat.core.model.TelemetrySource
import dev.whenboat.core.model.Terminal
import java.time.Instant

/** Everything a screen model is computed from. */
data class UiInputs(
    val snapshot: TimetableSnapshot,
    val settings: AppSettings,
    val reminders: List<ArmedReminder>,
    val now: Instant,
    val deviceZone: String,
    val clock: ClockFormat,
    val notices: List<ReminderNotice> = emptyList(),
)

/** A route the rider chose to look at instead of their commute's automatic one. */
data class BrowseRoute(
    val from: String,
    val to: String,
)

data class RouteContext(
    val from: Terminal,
    val to: Terminal,
    val plan: Plan,
    val commute: CommuteSettings?,
    val choice: DirectionChoice?,
    val window: WindowSettings?,
    val source: TelemetrySource,
)

private fun Direction.place() = if (this == Direction.Morning) "home" else "work"

private fun Direction.label() = if (this == Direction.Morning) "Morning" else "Evening"

/** Which of [c]'s directions, if any, runs from [fromId] to [toId]. */
private fun directionOf(
    c: CommuteSettings,
    fromId: String,
    toId: String,
): Direction? =
    when {
        fromId == c.home && toId == c.work -> Direction.Morning
        fromId == c.work && toId == c.home -> Direction.Evening
        else -> null
    }

fun defaultPair(snapshot: TimetableSnapshot): BrowseRoute? {
    val from = snapshot.terminal("sf-ferry-building") ?: snapshot.terminals.firstOrNull { it.destinations.isNotEmpty() }
    val to = from?.destinations?.firstOrNull { snapshot.terminal(it) != null }
    return if (from != null && to != null) BrowseRoute(from.id, to) else null
}

private fun commuteRoute(
    snapshot: TimetableSnapshot,
    settings: AppSettings,
    commute: CommuteSettings,
    now: Instant,
): RouteContext? {
    val choice = chooseDirection(commute.toCommute(snapshot.timeZone), now, settings.overrides[commute.id])
    val w = commute.window(choice.direction)
    val from = snapshot.terminal(choice.from)
    val to = snapshot.terminal(choice.to)
    if (from == null || to == null) return null
    val plan = Plan(w.totalAccessMinutes, w.marginMinutes, choice.direction.place())
    return RouteContext(from, to, plan, commute, choice, w, TelemetrySource.Commute)
}

private fun browsedRoute(
    snapshot: TimetableSnapshot,
    settings: AppSettings,
    pair: BrowseRoute,
): RouteContext? {
    val from = snapshot.terminal(pair.from)
    val to = snapshot.terminal(pair.to)
    if (from == null || to == null) return null
    // A browsed pair that is one of the rider's commute directions uses that direction's minutes.
    val commute = settings.defaultCommute
    val dir = commute?.let { directionOf(it, pair.from, pair.to) }
    val w = dir?.let { commute.window(it) }
    val plan = if (w != null) Plan(w.totalAccessMinutes, w.marginMinutes, dir.place()) else browsePlan(settings)
    return RouteContext(from, to, plan, commute.takeIf { w != null }, null, w, TelemetrySource.Browse)
}

private fun browsePlan(settings: AppSettings) = Plan(settings.browse.accessMinutes, settings.browse.marginMinutes, null)

/** Which route and plan the main screen shows right now. */
fun resolveRoute(
    snapshot: TimetableSnapshot,
    settings: AppSettings,
    browse: BrowseRoute?,
    now: Instant,
): RouteContext? {
    val commute = settings.defaultCommute
    if (browse == null && commute != null) return commuteRoute(snapshot, settings, commute, now)
    val saved = settings.browse.from?.let { f -> settings.browse.to?.let { t -> BrowseRoute(f, t) } }
    val pair = browse ?: saved ?: defaultPair(snapshot)
    return pair?.let { browsedRoute(snapshot, settings, it) }
}

/** Access + margin for an arbitrary pair: the matching commute direction, else browse defaults. */
fun planFor(
    settings: AppSettings,
    fromId: String,
    toId: String,
): Pair<Plan, AccessMode?> {
    val match =
        (listOfNotNull(settings.defaultCommute) + settings.commutes)
            .firstNotNullOfOrNull { c -> directionOf(c, fromId, toId)?.let { c.window(it) to it } }
    return match?.let { (w, dir) -> Plan(w.totalAccessMinutes, w.marginMinutes, dir.place()) to w.mode } ?: (browsePlan(settings) to null)
}

fun caption(
    route: RouteContext,
    clock: ClockFormat,
    timeZone: String,
): String {
    val choice = route.choice ?: return "BROWSING"
    val dir = choice.direction.label().uppercase()
    val until = choice.overrideExpiresAt
    return when {
        choice.overridden && until != null -> "$dir · UNTIL ${clockTime(until, timeZone, clock)}"
        choice.inWindow -> "$dir · AUTOMATIC"
        else -> "BROWSING"
    }
}

fun accessPhrase(w: WindowSettings): String {
    val extra = w.parkingAndWalkMinutes ?: 0
    val parking = if (w.mode == AccessMode.Drive && w.includesParkingAndWalk == false && extra > 0) " + $extra min parking" else ""
    return "${w.mode.wire} ${w.minutes} min$parking + ${w.marginMinutes} min margin"
}

fun footnote(
    route: RouteContext,
    snapshot: TimetableSnapshot,
): String {
    val source = if (snapshot.synthetic) "Demo timetable (synthetic)" else "${snapshot.sourceName() ?: "Operator"} timetable"
    val lead =
        when {
            route.window != null && route.choice != null -> "${route.choice.direction.label()} · ${accessPhrase(route.window)}"
            route.window != null -> "Browsing · ${accessPhrase(route.window)}"
            else -> "Browsing · ${route.plan.accessMinutes} min to the terminal + ${route.plan.marginMinutes} min margin, assumed"
        }
    return "$lead · $source"
}

fun nextLocalMidnight(
    now: Instant,
    timeZone: String,
): Instant = zonedInstant(addDays(localDate(now, timeZone), 1), 0, 0, timeZone).plusMillis(1)

/** A direction's label for widgets: `EVENING`. */
fun directionLabel(choice: DirectionChoice?): String? = choice?.direction?.label()?.uppercase()
