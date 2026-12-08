// Woodstock's home-screen widget text (docs/design/woodstock.md, "Widgets and
// Lock Screen"): WhenBoat's RemoteViews layouts and glance text, for the
// direction remembered in the app (no commute, no flip). The small stack is
// `Leave` / `5:16` / `5:26 ferry` / `Towards Oakland`; the medium one adds the
// route with the dock labels and the engine's next line. Always the dark set:
// the flavor's res/values/colors.xml.
package dev.whenboat.app.woodstock

import dev.whenboat.app.ui.DeepLink
import dev.whenboat.app.ui.FerryParts
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.WidgetUiState
import dev.whenboat.app.ui.decisionNextLeg
import dev.whenboat.app.ui.leaveParts
import dev.whenboat.app.ui.resolveRoute
import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.glanceNextChange
import dev.whenboat.core.engine.glanceText
import dev.whenboat.core.engine.spokenGlance

/** Absolute leave-by text for Woodstock's widget, never a countdown. Advisories never show here. */
fun woodstockWidgetUiState(inputs: UiInputs): WidgetUiState {
    val snapshot = inputs.snapshot
    val now = inputs.now
    // The commute model: the decision's leg for now (the side the app last chose), else the remembered direction.
    val leg =
        inputs.trips.decision
            ?.legAt(now)
            ?.takeIf { inputs.settings.tripModel }
    val direction = leg?.let { ShuttleDirection.of(it.from, it.to) } ?: ShuttleDirection.remembered(inputs.settings)
    val route =
        resolveRoute(snapshot, inputs.settings, direction.route, now, inputs.driver, inputs.trips.copy(choice = null))?.takeIf {
            ShuttleDirection.of(it.from.id, it.to.id) !=
                null
        }
    val board = route?.let { snapshot.mainBoard(it.from.id, it.to.id, now) }
    if (route == null || board == null) {
        // Glance surfaces show the mark, never the app's name.
        return WidgetUiState(
            inputs.words.noTimetable,
            inputs.words.noTimetableDetail,
            null,
            null,
            null,
            null,
            null,
            null,
            snapshot.synthetic,
            DeepLink.boardLink(),
            null,
        )
    }
    val answer = computeAnswer(board, now, route.plan, inputs.deviceZone, inputs.clock, lang = inputs.lang)
    val g = glanceText(answer, inputs.clock, inputs.lang)
    val leaving = answer.state == AnswerState.Leave || answer.state == AnswerState.LeaveNow
    val heard = spokenGlance(answer, board, route.plan, inputs.clock, now, lang = inputs.lang)
    return WidgetUiState(
        headline = g.title,
        detail = g.ferry ?: answer.text.detail,
        leave = if (leaving) leaveParts(g.title, inputs.lang) else null,
        // `Towards Oakland` replaces WhenBoat's `to …` line.
        ferry = g.ferry?.let { FerryParts(it, direction.label(inputs.words)) },
        // No captions on the route, as in the app (no commutes, so no `EVENING · FROM`).
        fromLabel = null,
        fromName = Docks.label(route.from.id, route.from.name),
        toName = Docks.label(route.to.id, route.to.name),
        // `Times in Pacific Time` when the device's zone isn't the timetable's (as Apple's widgets).
        next = answer.text.zoneNote ?: answer.text.next,
        demo = snapshot.synthetic,
        deepLink = DeepLink.boardLink(route.from.id, route.to.id, auto = inputs.settings.tripModel),
        // glanceNextChange already includes the next terminal-local midnight; the decision's next leg turns the
        // widget to the other side without the app, as WhenBoat's and Apple's shared timeline do.
        nextUpdate = listOfNotNull(glanceNextChange(answer, now), decisionNextLeg(inputs)).filter { it > now }.minOrNull(),
        sailingId = if (leaving) answer.primary?.sailingId else null,
        spoken = listOfNotNull(heard.title, heard.detail, direction.label(inputs.words).takeIf { leaving }).joinToString(". "),
        spokenNext = answer.text.zoneNote ?: heard.next,
    )
}
