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

data class TimetableRowUi(
    val sailingId: String,
    val departs: String,
    val arrives: String?,
    val leave: String?,
    val status: String?,
    val catchable: Boolean,
    val past: Boolean,
    val reminderAt: String?,
    val spoken: String,
)

data class TimetableUiState(
    val fromName: String,
    val toName: String,
    val date: String,
    val dateLabel: String,
    val dates: List<String>,
    val dayMessage: String?,
    val rows: List<TimetableRowUi>,
    val board: DepartureBoard?,
    val plan: Plan,
    val demo: Boolean,
)

fun dateChip(
    date: String,
    today: String,
): String =
    when (date) {
        today -> "Today"
        addDays(today, 1) -> "Tomorrow"
        addDays(today, -1) -> "Yesterday"
        else -> absoluteDate(date)
    }

/** Words, never colour alone: cancellations, skipped stops, access limits, estimates. */
private fun statusText(
    e: Evaluated,
    board: DepartureBoard,
    t: (Instant) -> String,
): String? {
    val s = e.sailing
    val predicted = e.predicted
    return when {
        s.status == SailingStatus.Cancelled -> "cancelled"
        s.status == SailingStatus.Skipped -> "skips this stop"
        s.boarding == StopAccess.None -> "no pickup here"
        s.alighting == StopAccess.None -> "no drop-off at ${board.to.shortName}"
        e.estimate == EstimateKind.Fresh && predicted != null && predicted != e.scheduled -> "est. ${t(predicted)}"
        else -> null
    }
}

private fun row(
    e: Evaluated,
    board: DepartureBoard,
    inputs: UiInputs,
): TimetableRowUi {
    // The full day mixes morning and evening, so times carry the day period here.
    val t = { at: Instant -> fullTime(at, board.timeZone, inputs.clock) }
    val status = statusText(e, board, t)
    val reminderAt = inputs.reminders.firstOrNull { it.sailingId == e.sailing.id }?.let { t(Instant.ofEpochMilli(it.fireAt)) }
    val spoken =
        listOfNotNull(
            "${t(e.scheduled)} ferry",
            "leave by ${t(e.leaveBy)}".takeIf { e.usable },
            status,
            reminderAt?.let { "reminder set for $it" },
        ).joinToString(", ")
    return TimetableRowUi(
        sailingId = e.sailing.id,
        departs = t(e.scheduled),
        arrives = e.sailing.scheduledArrival?.let { t(parseInstant(it)) },
        leave = if (e.usable) "leave ${t(e.leaveBy)}" else null,
        status = status,
        catchable = e.usable && e.leaveBy >= inputs.now,
        past = e.retainUntil <= inputs.now,
        reminderAt = reminderAt,
        spoken = spoken,
    )
}

fun timetableUiState(
    inputs: UiInputs,
    fromId: String,
    toId: String,
    date: String,
): TimetableUiState {
    val snapshot = inputs.snapshot
    val plan = planFor(inputs.settings, fromId, toId).first
    val board = snapshot.dayBoard(fromId, toId, date, inputs.now)
    val rows = board?.sailings.orEmpty().map { row(evaluate(it, inputs.now, plan), board!!, inputs) }
    val dayMessage =
        when (board?.dates?.firstOrNull { it.date == date }?.status) {
            DateStatus.NoService -> "No boats on this date"
            DateStatus.Service -> if (rows.isEmpty()) "No boats between these terminals on this date" else null
            else -> "No verified timetable for this date"
        }
    return TimetableUiState(
        fromName = snapshot.terminal(fromId)?.name.orEmpty(),
        toName = snapshot.terminal(toId)?.name.orEmpty(),
        date = date,
        dateLabel = "${dateChip(date, snapshot.today(inputs.now))} · ${absoluteDate(date)}",
        dates = snapshot.browsableDates(inputs.now),
        dayMessage = dayMessage,
        rows = rows,
        board = board,
        plan = plan,
        demo = snapshot.synthetic,
    )
}
