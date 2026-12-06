package dev.whenboat.app.ui

import dev.whenboat.core.engine.EstimateKind
import dev.whenboat.core.engine.Evaluated
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.absoluteDate
import dev.whenboat.core.engine.addDays
import dev.whenboat.core.engine.evaluate
import dev.whenboat.core.engine.fullTime
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.DateStatus
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.SailingStatus
import dev.whenboat.core.model.StopAccess
import java.time.Instant

/** Row states from docs/design/components.md. Status is always a word, never colour alone. */
enum class RowState {
    Catchable,
    PastLeaveTime,
    Cancelled,
    SkipsStop,
    NoBoarding,
    NoDropOff,
}

data class TimetableRowUi(
    val sailingId: String,
    val date: String,
    val departs: String,
    /** `leave 5:00 PM`, `past leave time`, `cancelled`, `skips this stop`, `no boarding here`, `no drop-off at …`. */
    val middle: String,
    val state: RowState,
    /** `5:00 PM` when a reminder is armed for this sailing. */
    val reminderAt: String?,
    /** Opens the reminder sheet: catchable sailings and armed ones. */
    val enabled: Boolean,
    val spoken: String,
)

/** One service date: `TODAY · MON DEC 7`, then its rows or one line saying why there are none. */
data class TimetableSection(
    val date: String,
    val header: String,
    val message: String?,
    val rows: List<TimetableRowUi>,
    /** Some boat on this date departs after now. */
    val hasUpcoming: Boolean,
)

data class TimetableUiState(
    val fromName: String,
    val toName: String,
    /** `San Francisco → Alameda Seaplane`. */
    val subtitle: String,
    val sections: List<TimetableSection>,
    /** The date to scroll to when the screen opens. */
    val focusDate: String,
    val plan: Plan,
    val demo: Boolean,
)

/** `Today`, `Tomorrow`, `Yesterday`, or null for other dates. */
fun relativeDay(
    date: String,
    today: String,
): String? =
    when (date) {
        today -> "Today"
        addDays(today, 1) -> "Tomorrow"
        addDays(today, -1) -> "Yesterday"
        else -> null
    }

/** `Today · Mon Dec 7` or `Wed Dec 9`; shown uppercase as a section header. */
fun sectionHeader(
    date: String,
    today: String,
): String = relativeDay(date, today)?.let { "$it · ${absoluteDate(date)}" } ?: absoluteDate(date)

private fun state(
    e: Evaluated,
    now: Instant,
): RowState {
    val s = e.sailing
    return when {
        s.status == SailingStatus.Cancelled -> RowState.Cancelled
        s.status == SailingStatus.Skipped -> RowState.SkipsStop
        s.boarding == StopAccess.None -> RowState.NoBoarding
        s.alighting == StopAccess.None -> RowState.NoDropOff
        !e.usable || e.leaveBy < now -> RowState.PastLeaveTime
        else -> RowState.Catchable
    }
}

private fun row(
    e: Evaluated,
    board: DepartureBoard,
    date: String,
    inputs: UiInputs,
): TimetableRowUi {
    // The full day mixes morning and evening, so times carry the day period here.
    val t = { at: Instant -> fullTime(at, board.timeZone, inputs.clock) }
    val st = state(e, inputs.now)
    val predicted = e.predicted
    val estimate = if (e.estimate == EstimateKind.Fresh && predicted != null && predicted != e.scheduled) " · est. ${t(predicted)}" else ""
    val middle =
        when (st) {
            RowState.Catchable -> "leave ${t(e.leaveBy)}$estimate"
            RowState.PastLeaveTime -> "past leave time"
            RowState.Cancelled -> "cancelled"
            RowState.SkipsStop -> "skips this stop"
            RowState.NoBoarding -> "no boarding here"
            RowState.NoDropOff -> "no drop-off at ${board.to.shortName}"
        }
    val reminderAt = inputs.reminders.firstOrNull { it.sailingId == e.sailing.id }?.let { t(Instant.ofEpochMilli(it.fireAt)) }
    val spoken =
        listOfNotNull(
            "${t(e.scheduled)} ferry",
            if (st == RowState.Catchable) "leave by ${t(e.leaveBy)}${estimate.replace(" · est.", ", estimated")}" else middle,
            reminderAt?.let { "reminder set for $it" },
        ).joinToString(", ")
    return TimetableRowUi(
        sailingId = e.sailing.id,
        date = date,
        departs = t(e.scheduled),
        middle = middle,
        state = st,
        reminderAt = reminderAt,
        enabled = st == RowState.Catchable || reminderAt != null,
        spoken = spoken,
    )
}

private fun section(
    inputs: UiInputs,
    route: BrowseRoute,
    plan: Plan,
    date: String,
    today: String,
): TimetableSection {
    val board = inputs.snapshot.dayBoard(route.from, route.to, date, inputs.now)
    val rows = board?.let { b -> b.sailings.map { row(evaluate(it, inputs.now, plan), b, date, inputs) } }.orEmpty()
    val message =
        when (board?.dates?.firstOrNull { it.date == date }?.status) {
            DateStatus.NoService -> "No boats on this date"
            DateStatus.Service -> if (rows.isEmpty()) "No boats between these terminals on this date" else null
            else -> "No verified timetable for this date"
        }
    val upcoming = board?.sailings.orEmpty().any { parseInstant(it.scheduledDeparture) > inputs.now }
    return TimetableSection(date, sectionHeader(date, today), message, rows, upcoming)
}

/**
 * The full timetable: one section per cached, verified service date from today
 * on. Yesterday's service date is included only while one of its boats (past
 * midnight) is still in port.
 */
fun timetableUiState(
    inputs: UiInputs,
    fromId: String,
    toId: String,
    focusDate: String?,
): TimetableUiState {
    val snapshot = inputs.snapshot
    val plan = planFor(inputs.settings, fromId, toId).first
    val today = snapshot.today(inputs.now)
    val sections =
        snapshot
            .browsableDates(inputs.now)
            .map { section(inputs, BrowseRoute(fromId, toId), plan, it, today) }
            .filter { it.date >= today || it.hasUpcoming }
    val from = snapshot.terminal(fromId)
    val to = snapshot.terminal(toId)
    val focus = focusDate?.takeIf { d -> sections.any { it.date == d } } ?: sections.firstOrNull { it.date >= today }?.date ?: today
    return TimetableUiState(
        fromName = from?.name.orEmpty(),
        toName = to?.name.orEmpty(),
        subtitle = "${from?.shortName.orEmpty()} → ${to?.shortName.orEmpty()}",
        sections = sections,
        focusDate = focus,
        plan = plan,
        demo = snapshot.synthetic,
    )
}
