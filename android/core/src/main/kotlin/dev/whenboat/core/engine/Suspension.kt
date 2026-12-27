// Boats an operator's alert calls suspended (docs/domain/suspensions.md).
// Pure: GET /alerts lists the routes and until when, and a board built on this
// device marks the sailings in that time. The answer, the rows and the
// reminders do the rest. Pinned by service/fixtures/suspensions.
package dev.whenboat.core.engine

import dev.whenboat.core.model.BoatSuspension
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.Sailing
import dev.whenboat.core.model.SailingStatus
import dev.whenboat.core.model.StopAccess
import dev.whenboat.core.model.SuspendedService
import dev.whenboat.core.model.SuspensionState
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.time.DateTimeException
import java.time.Instant

/** One entry of `suspensions` in GET /alerts. */
data class Suspension(
    val route: String,
    /** Null: already under way. */
    val start: Instant?,
    val until: Instant,
    val mark: BoatSuspension,
)

private fun JsonObject.text(key: String): String? = (this[key] as? JsonPrimitive)?.takeIf { it.isString }?.content

private fun instant(text: String?): Instant? =
    try {
        text?.let(::parseInstant)
    } catch (_: DateTimeException) {
        null
    }

/** The well-formed entries of a list as received; a list an older server doesn't send is empty. */
fun readSuspensions(list: List<JsonElement>?): List<Suspension> =
    list.orEmpty().mapNotNull { item ->
        val o = item as? JsonObject ?: return@mapNotNull null
        val start = instant(o.text("start"))
        val state = SuspensionState.entries.firstOrNull { it.name.lowercase() == o.text("state") }
        val service = SuspendedService.entries.firstOrNull { it.name.lowercase() == o.text("service") }
        val route = o.text("route")
        val until = instant(o.text("until"))
        val mark = if (state == null || service == null) null else BoatSuspension(state, service)
        if (start == null && o["start"] != JsonNull) return@mapNotNull null
        if (route == null || until == null || mark == null) null else Suspension(route, start, until, mark)
    }

/**
 * The board with its suspended sailings marked: those of a listed route whose
 * timetable departure is in `[start, until)`. `suspended` wins over
 * `unconfirmed`. A mark isn't a cancellation: the sailing keeps its status.
 * Flow: docs/flows/suspensions.md#mark-the-boats
 */
fun DepartureBoard.marked(list: List<Suspension>): DepartureBoard {
    if (list.isEmpty()) return this
    return copy(
        sailings =
            sailings.map { s ->
                val departs = parseInstant(s.scheduledDeparture)
                val on = list.filter { it.route == s.routeId && (it.start == null || it.start <= departs) && departs < it.until }
                val by = on.firstOrNull { it.mark.state == SuspensionState.Suspended } ?: on.firstOrNull()
                if (by == null) s else s.copy(suspension = by.mark)
            },
    )
}

/** In the timetable for this pair and not cancelled. */
internal val Sailing.runs: Boolean
    get() = status == SailingStatus.Scheduled && boarding != StopAccess.None && alighting != StopAccess.None

/**
 * The suspended boats the answer is about: today's that could still be
 * caught, in departure order. None while [next], the next boat that isn't
 * suspended, leaves today before the first of them or is another route's.
 * Flow: docs/flows/suspensions.md#stop-the-countdown
 */
internal fun haltedBoats(
    loc: HereContext,
    next: Evaluated?,
): List<Evaluated> {
    val marked =
        loc.all
            .filter { it.sailing.runs && it.sailing.suspension != null && it.leaveBy >= loc.now && loc.ofToday(it) }
            .sortedWith(catchableOrder)
    val first = marked.firstOrNull() ?: return emptyList()
    val goes =
        next != null && loc.ofToday(next) &&
            (catchableOrder.compare(next, first) < 0 || next.sailing.routeId != first.sailing.routeId)
    return if (goes) emptyList() else marked
}

/** `Suspended`, `Timetable: 12:59, then 1:35`, `These boats may not run`, led by `Shuttle service`. */
internal fun AnswerContext.haltedLines(): Lines {
    val mark = halted.first().sailing.suspension!!
    val time = t(halted.first().scheduled)
    val then = halted.getOrNull(1)?.let { t(it.scheduled) }
    return Lines(
        headline = tr(lang, "answer.${mark.state.name.lowercase()}"),
        detail =
            if (then == null) {
                tr(lang, "answer.timetable", "time" to time)
            } else {
                tr(lang, "answer.timetableTwo", "time" to time, "then" to then)
            },
        next =
            tr(
                lang,
                when {
                    mark.state == SuspensionState.Unconfirmed -> "answer.noWordBack"
                    then == null -> "answer.boatMayNotRun"
                    else -> "answer.boatsMayNotRun"
                },
            ),
        lead = tr(lang, "answer.service.${mark.service.name.lowercase()}"),
    )
}
