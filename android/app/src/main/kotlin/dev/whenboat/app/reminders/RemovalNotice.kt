// The boats a removed reminder's notice still offers, and how long the notice waits on the main screen.
// Rules: docs/flows/reminder.md.
package dev.whenboat.app.reminders

import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.core.engine.DateWindow
import dev.whenboat.core.engine.Evaluated
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.evaluate
import dev.whenboat.core.engine.localDate
import dev.whenboat.core.engine.nextMidnight
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.removalHolds
import java.time.Duration
import java.time.Instant

/** A sailing id's service date: `{region}:{serviceDate}:…`. */
private fun serviceDate(sailingId: String): String? = sailingId.split(":").getOrNull(1)

/** The notice's boats that run and have yet to leave, by a fresh earlier estimate or else the timetable. */
fun ReminderNotice.offers(
    snapshot: TimetableSnapshot,
    now: Instant,
): List<Evaluated> =
    alternatives.mapNotNull { id ->
        serviceDate(id)
            ?.let { snapshot.board(fromId, toId, DateWindow(it, 1), now) }
            ?.sailings
            ?.firstOrNull { it.id == id }
            ?.let { evaluate(it, now, Plan(accessMinutes = 0, marginMinutes = 0)) }
            ?.takeIf { it.usable && it.effectiveDeparture > now }
    }

/**
 * Whether the notice still counts while it [offers] this many boats: `The 5:20 PM ferry was cancelled` names no
 * day, so a removal ends with its boat's (`:core removalHolds`). One saved without its boat's departure ends
 * with the service date. A moved alert's notice ends with its reminder.
 */
fun ReminderNotice.holds(
    offers: Int,
    now: Instant,
    timeZone: String,
): Boolean =
    when {
        kind == NoticeKind.Moved -> true
        departure != null -> removalHolds(parseInstant(departure), offers, now, timeZone)
        else -> localDate(now, timeZone) <= serviceDate(sailingId).orEmpty()
    }

/** When a removal's notification ends with the app closed: with the boat's day, or as it departs with nothing to offer. */
fun ReminderNotice.lasts(
    now: Instant,
    timeZone: String,
): Duration? {
    val departs = departure?.let(::parseInstant) ?: return null
    val end = if (alternatives.isEmpty()) departs else nextMidnight(departs, timeZone)
    return Duration.between(now, end).takeIf { it > Duration.ZERO }
}
