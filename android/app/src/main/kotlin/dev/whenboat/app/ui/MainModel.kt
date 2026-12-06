package dev.whenboat.app.ui

import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.reminders.ReminderNotice
import dev.whenboat.core.engine.Answer
import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.BROWSING_CAPTION
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.DateWindow
import dev.whenboat.core.engine.catchable
import dev.whenboat.core.engine.clockTime
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.fullTime
import dev.whenboat.core.engine.nextTextChange
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.spokenAnswer
import dev.whenboat.core.model.DepartureBoard
import java.time.Instant

/** The design shows the next three boats under the wake line. */
private const val UPCOMING_ROWS = 3

data class RowUi(
    val sailingId: String,
    val departs: String,
    val leave: String,
    val selected: Boolean,
    /** `5:00 PM` when a reminder is armed for this sailing. */
    val reminderAt: String?,
    val spokenDeparture: String,
)

data class NoticeUi(
    val key: String,
    val message: String,
    val alternatives: List<Pair<String, String>>,
)

data class MainUiState(
    val hasData: Boolean,
    val demo: Boolean,
    val fromName: String = "",
    val toName: String = "",
    val caption: String = BROWSING_CAPTION,
    val answer: Answer? = null,
    /** Changes only when the answer switches to a different sailing (drives the cross-fade). */
    val answerKey: String = "none",
    val spoken: String = "",
    val rows: List<RowUi> = emptyList(),
    val footnote: String = "",
    val notices: List<NoticeUi> = emptyList(),
    val hasCommute: Boolean = false,
    val browsingAwayFromCommute: Boolean = false,
    val route: RouteContext? = null,
    val board: DepartureBoard? = null,
    /** The single instant the visible text can next change (local midnight at the latest). */
    val nextChange: Instant? = null,
)

private fun rows(
    board: DepartureBoard,
    route: RouteContext,
    answer: Answer,
    inputs: UiInputs,
): List<RowUi> {
    val tz = board.timeZone
    val clock = inputs.clock
    val armed = inputs.reminders.associateBy { it.sailingId }
    val leaving = answer.state == AnswerState.Leave || answer.state == AnswerState.LeaveNow
    return catchable(board, inputs.now, route.plan).take(UPCOMING_ROWS).mapIndexed { i, e ->
        RowUi(
            sailingId = e.sailing.id,
            departs = clockTime(e.scheduled, tz, clock),
            leave = "leave ${clockTime(e.leaveBy, tz, clock)}",
            selected = i == 0 && leaving,
            reminderAt = armed[e.sailing.id]?.let { fullTime(Instant.ofEpochMilli(it.fireAt), tz, clock) },
            spokenDeparture = "${fullTime(e.scheduled, tz, clock)} ferry, leave by ${fullTime(e.leaveBy, tz, clock)}",
        )
    }
}

/** Notices about removed reminders, with the alternatives the rider may pick. */
fun noticeUi(
    notices: List<ReminderNotice>,
    snapshot: TimetableSnapshot,
    now: Instant,
    clock: ClockFormat,
): List<NoticeUi> =
    notices.map { n ->
        val alts =
            n.alternatives.mapNotNull { id ->
                val date = id.split(":").getOrNull(1)
                val s = date?.let { snapshot.board(n.fromId, n.toId, DateWindow(it, 1), now) }?.sailings?.firstOrNull { it.id == id }
                s?.let { id to "${fullTime(parseInstant(it.scheduledDeparture), snapshot.timeZone, clock)} ferry" }
            }
        NoticeUi(n.key, n.message, alts)
    }

fun mainUiState(
    inputs: UiInputs,
    browse: BrowseRoute?,
): MainUiState {
    val snapshot = inputs.snapshot
    val settings = inputs.settings
    val now = inputs.now
    val route = resolveRoute(snapshot, settings, browse, now)
    val board = route?.let { snapshot.mainBoard(it.from.id, it.to.id, now) }
    if (route == null || board == null) {
        return MainUiState(hasData = false, demo = snapshot.synthetic, hasCommute = settings.commutes.isNotEmpty())
    }
    val answer = computeAnswer(board, now, route.plan, inputs.deviceZone, inputs.clock)
    // nextTextChange already includes the next terminal-local midnight.
    val nextChange =
        listOfNotNull(
            nextTextChange(answer, now),
            route.choice?.nextAutoChange,
            route.choice?.overrideExpiresAt,
        ).filter { it > now }
            .minOrNull()
    return MainUiState(
        hasData = true,
        demo = snapshot.synthetic,
        fromName = route.from.name,
        toName = route.to.name,
        caption = caption(route, inputs.clock, board.timeZone),
        answer = answer,
        answerKey = "${answer.state}|${answer.primary?.sailingId}",
        spoken = spokenAnswer(answer, board, route.plan, inputs.clock),
        rows = rows(board, route, answer, inputs),
        footnote = footnote(route, snapshot),
        notices = noticeUi(inputs.notices, snapshot, now, inputs.clock),
        hasCommute = settings.commutes.isNotEmpty(),
        browsingAwayFromCommute = browse != null && settings.commutes.isNotEmpty(),
        route = route,
        board = board,
        nextChange = nextChange,
    )
}
