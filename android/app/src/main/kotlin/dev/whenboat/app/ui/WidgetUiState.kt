package dev.whenboat.app.ui

import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.clockTime
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.glanceNextChange
import dev.whenboat.core.engine.glanceText
import java.time.Instant

data class WidgetUiState(
    val headline: String,
    val detail: String?,
    val caption: String?,
    val next: String?,
    val demo: Boolean,
    val deepLink: String,
    val nextUpdate: Instant?,
)

/** Absolute leave-by text for the home-screen widget. Never a countdown. */
fun widgetUiState(inputs: UiInputs): WidgetUiState {
    val snapshot = inputs.snapshot
    val now = inputs.now
    val commute = inputs.settings.defaultCommute
    val route = commute?.let { resolveRoute(snapshot, inputs.settings, null, now) }
    val board = route?.let { snapshot.mainBoard(it.from.id, it.to.id, now) }
    return when {
        commute == null -> {
            WidgetUiState("Set up your commute", "Tap to pick your usual ferry", null, null, snapshot.synthetic, "whenboat://board", null)
        }

        route == null || board == null -> {
            WidgetUiState("No timetable yet", "Open WhenBoat to download it", null, null, snapshot.synthetic, "whenboat://board", null)
        }

        else -> {
            val answer = computeAnswer(board, now, route.plan, inputs.deviceZone, inputs.clock)
            val g = glanceText(answer, board, inputs.clock)
            val leaving = answer.state == AnswerState.Leave || answer.state == AnswerState.LeaveNow
            val sameDay = answer.next?.takeIf { leaving && it.sailing.serviceDate == answer.primary?.sailing?.serviceDate }
            // glanceNextChange already includes the next terminal-local midnight.
            val nextUpdate =
                listOfNotNull(
                    glanceNextChange(answer, now),
                    route.choice?.nextAutoChange,
                    route.choice?.overrideExpiresAt,
                ).filter { it > now }
                    .minOrNull()
            WidgetUiState(
                headline = g.headline,
                detail = g.detail,
                caption =
                    listOfNotNull(
                        directionLabel(route.choice),
                        "${route.from.shortName} → ${route.to.shortName}".uppercase(),
                    ).joinToString(" · "),
                next = sameDay?.let { "Next: leave ${clockTime(it.leaveBy, board.timeZone, inputs.clock)}" },
                demo = snapshot.synthetic,
                deepLink = "whenboat://board?from=${route.from.id}&to=${route.to.id}&commute=${commute.id}",
                nextUpdate = nextUpdate,
            )
        }
    }
}
