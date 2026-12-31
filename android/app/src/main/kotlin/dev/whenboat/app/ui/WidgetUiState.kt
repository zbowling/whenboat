package dev.whenboat.app.ui

import dev.whenboat.app.settings.shownGettingThere
import dev.whenboat.app.variant.variantRoutes
import dev.whenboat.core.engine.Answer
import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.fullTime
import dev.whenboat.core.engine.glanceLeaveLayout
import dev.whenboat.core.engine.glanceNextChange
import dev.whenboat.core.engine.glanceText
import dev.whenboat.core.engine.spokenGlance
import dev.whenboat.core.engine.tr
import dev.whenboat.core.model.DepartureBoard
import java.time.Instant

data class WidgetUiState(
    /** The engine's glance title: `Leave 5:00`, `No more boats today`. */
    val headline: String,
    /**
     * `5:20 ferry to Alameda Seaplane` (the engine's ferry plus the destination); `to Alameda Seaplane` under
     * `Departs at 5:20`; the engine's detail in any other state.
     */
    val detail: String?,
    /** `Leave 5:00` split for the design's stack (`Leave` / `5:00`); null outside leave states. */
    val leave: LeaveParts?,
    /** The engine's `5:20 ferry` and the widget's `to Alameda Seaplane`; null outside leave states. */
    val ferry: FerryParts?,
    /** `EVENING · FROM` for the medium widget's route; `FROM` when browsing. */
    val fromLabel: String?,
    val fromName: String?,
    val toName: String?,
    /** The engine's next line: `Next option: leave 5:45`, `Last boat of the day`. */
    val next: String?,
    val demo: Boolean,
    val deepLink: String,
    val nextUpdate: Instant?,
    /** The sailing `Leave 5:00` is about; null outside leave states. */
    val sailingId: String? = null,
    /** The engine's language, for the joins of what is heard. */
    val lang: String = ENGLISH,
    /** What TalkBack says for the title and detail: the same words with day periods (`Leave 5:00 PM. 5:20 PM ferry to …`). */
    val spoken: String = listOfNotNull(headline, detail).joinToString(tr(lang, "punct.sentenceJoin")),
    /** [next] as TalkBack says it (`Next option: leave 5:45 PM`). */
    val spokenNext: String? = next,
    /** The tile's line under the title, which never names the destination: `5:20 ferry`, or the engine's detail. */
    val subtitle: String? = detail,
)

data class LeaveParts(
    val lead: String,
    val time: String,
)

data class FerryParts(
    val ferry: String,
    val destination: String,
)

/**
 * `Leave 5:00` → `Leave` + `5:00` (`Sal a las` + `5:00`, :core glanceLeaveLayout);
 * anything else stays one line, as does a language that puts the time first
 * (`5:00 出發`). Rejoining with a space gives the engine's text.
 */
fun leaveParts(
    headline: String,
    lang: String = ENGLISH,
): LeaveParts? = glanceLeaveLayout(headline, lang)?.let { (lead, time) -> LeaveParts(lead, time) }

/**
 * The commute model has a trip for a widget: the decision's current leg, else
 * the seed (the rider's own pick in setup, or the migrated commute), else
 * Woodstock's one route. Nothing else: no decision and no seed is `Pick your
 * terminal`, never a pair nobody chose (as on Apple; commute-model.md
 * "Cross-platform parity").
 */
private fun tripKnown(inputs: UiInputs): Boolean =
    inputs.settings.tripModel &&
        (inputs.trips.decision?.legAt(inputs.now) != null || inputs.settings.seed != null || variantRoutes != null)

/** The widget's route: the decision's (never the main screen's located choice), or the default commute's. */
private fun widgetRoute(
    inputs: UiInputs,
    known: Boolean,
): RouteContext? =
    if (inputs.settings.tripModel) {
        resolveRoute(inputs.snapshot, inputs.settings, null, inputs.now, inputs.driver, inputs.trips.copy(choice = null)).takeIf { known }
    } else {
        inputs.settings.defaultCommute?.let { resolveRoute(inputs.snapshot, inputs.settings, null, inputs.now, inputs.driver) }
    }

/** A widget with no answer: the words that say why, and the board behind a tap. */
fun widgetMessage(
    inputs: UiInputs,
    headline: String,
    detail: String,
) = WidgetUiState(
    headline,
    detail,
    null,
    null,
    null,
    null,
    null,
    null,
    inputs.snapshot.synthetic,
    DeepLink.boardLink(),
    null,
    lang = inputs.lang,
)

/** Absolute leave-by text for the home-screen widget. Never a countdown. */
@Suppress("LongMethod", "CyclomaticComplexMethod") // One state, field by field, for the three cases a widget has.
fun widgetUiState(inputs: UiInputs): WidgetUiState {
    val snapshot = inputs.snapshot
    val now = inputs.now
    val trips = inputs.settings.tripModel
    val commute = inputs.settings.defaultCommute.takeIf { !trips }
    val known = tripKnown(inputs)
    val route = widgetRoute(inputs, known)
    val board = route?.let { snapshot.mainBoard(it.from.id, it.to.id, now) }

    return when {
        trips && !known && snapshot.hasData -> {
            // No trip yet (the ask wasn't answered, or the trips were forgotten): never another route's answer.
            widgetMessage(inputs, inputs.words.pickTerminal, inputs.words.pickTerminalDetail)
        }

        !trips && commute == null -> {
            widgetMessage(inputs, inputs.words.setUpCommute, inputs.words.setUpCommuteDetail)
        }

        route == null || board == null -> {
            // Glance surfaces show the mark, never the app's name.
            widgetMessage(inputs, inputs.words.noTimetable, inputs.words.noTimetableDetail)
        }

        else -> {
            val plan = glancePlan(inputs, route)
            val answer = computeAnswer(board, now, plan, inputs.deviceZone, inputs.clock, lang = inputs.lang)
            val g = glanceText(answer, inputs.clock, inputs.lang)
            val leaving = answer.state == AnswerState.Leave || answer.state == AnswerState.LeaveNow
            // `to Alameda Seaplane` is the widget's own line.
            val to = inputs.words.to(route.to.shortName)
            val detail = g.ferry?.let { "$it $to" } ?: if (answer.state == AnswerState.Untimed) to else g.detail
            // glanceNextChange already includes the next terminal-local midnight.
            val nextUpdate =
                listOfNotNull(
                    glanceNextChange(answer, now),
                    plan.tooFar?.until,
                    route.choice?.nextAutoChange,
                    route.choice?.overrideExpiresAt,
                    decisionNextLeg(inputs),
                ).filter { it > now }
                    .minOrNull()
            WidgetUiState(
                headline = g.title,
                detail = detail,
                leave = if (leaving) leaveParts(g.title, inputs.lang) else null,
                ferry = g.ferry?.let { FerryParts(it, to) },
                fromLabel = listOfNotNull(directionLabel(route.choice, inputs.lang), inputs.words.widgetFrom).joinToString(" · "),
                fromName = route.from.shortName,
                toName = route.to.shortName,
                // `Times in Pacific Time` when the device's zone isn't the timetable's (as Apple's widgets).
                next = g.next,
                demo = snapshot.synthetic,
                deepLink = DeepLink.boardLink(route.from.id, route.to.id, commute?.id, auto = trips),
                nextUpdate = nextUpdate,
                sailingId = answer.primary?.sailingId?.takeIf { answer.state.onABoat },
                lang = inputs.lang,
                spoken = spoken(answer, board, route, plan, inputs),
                spokenNext = answer.text.zoneNote ?: spokenGlance(answer, board, plan, inputs.clock, now, lang = inputs.lang).next,
                subtitle = g.ferry ?: g.detail,
            )
        }
    }
}

/** The commute model's decision's next leg: a widget turns there without the app running (WhenBoat and Woodstock). */
fun decisionNextLeg(inputs: UiInputs): Instant? =
    inputs.trips.decision
        ?.timeline
        ?.map { it.at }
        ?.firstOrNull { it > inputs.now }
        ?.takeIf { inputs.settings.tripModel }

/** The glance is about one boat, so it says where that boat goes. */
val AnswerState.onABoat: Boolean get() = this == AnswerState.Leave || this == AnswerState.LeaveNow || this == AnswerState.Untimed

/** `Leave 5:00 PM. 5:20 PM ferry to Alameda Seaplane`: the glance text as TalkBack says it. */
private fun spoken(
    answer: Answer,
    board: DepartureBoard,
    route: RouteContext,
    plan: Plan,
    inputs: UiInputs,
): String {
    val heard = spokenGlance(answer, board, plan, inputs.clock, inputs.now, lang = inputs.lang)
    val detail = heard.detail + if (answer.state.onABoat) " ${inputs.words.to(route.to.shortName)}" else ""
    return heard.title + tr(inputs.lang, "punct.sentenceJoin") + detail
}

/**
 * The Quick Settings tile (docs/design/surfaces.md): label `Leave 5:00`,
 * subtitle `5:20 ferry`, from the same glance text as the widget, so it never
 * counts down. Active (accent) only while a leave alert is set for that
 * sailing; a tap opens the reminder sheet for it. No app name anywhere: the
 * mark is the tile's icon.
 */
data class TileUiState(
    val label: String,
    val subtitle: String?,
    /** A leave alert is set for [sailingId]. */
    val armed: Boolean,
    /** Opens the reminder sheet for this sailing; null opens the app. */
    val sailingId: String?,
    /**
     * The engine's glance text in full, for TalkBack: `Leave 5:00. 5:20 ferry to
     * Alameda Seaplane` (and `Demo timetable` on synthetic data).
     */
    val description: String,
    /** `5:00 PM` when [armed], for "Reminder set for 5:00 PM". */
    val reminderAt: String?,
    val demo: Boolean,
    /** How that alert can actually arrive. */
    val reminderDelivery: ReminderDelivery = ReminderDelivery.OnTime,
    /** The app's words for [stateDescription], in its language. */
    val words: ChromeWords = ChromeWords.English,
) {
    /** The tile's state for TalkBack: `Reminder set for 5:00 PM`, `… for about 5:00 PM`, or that it can't sound. */
    val stateDescription: String?
        get() = reminderAt?.let { spokenReminder(it, reminderDelivery, words).replaceFirstChar { c -> c.uppercase() } }
}

fun tileUiState(inputs: UiInputs): TileUiState {
    val w = widgetUiState(inputs)
    val armed = w.sailingId?.let { id -> inputs.reminders.firstOrNull { it.sailingId == id } }
    return TileUiState(
        label = w.headline,
        subtitle = w.subtitle,
        armed = armed != null,
        sailingId = w.sailingId,
        // Synthetic data is always marked, also to TalkBack.
        description = listOfNotNull(w.spoken, inputs.words.demoMarker.takeIf { w.demo }).joinToString(tr(w.lang, "punct.sentenceJoin")),
        reminderAt = armed?.let { fullTime(Instant.ofEpochMilli(it.fireAt), it.timeZone, inputs.clock, inputs.lang) },
        demo = w.demo,
        reminderDelivery =
            armed?.let { reminderDelivery(it, inputs.silencedSounds, inputs.backgroundRestricted) } ?: ReminderDelivery.OnTime,
        words = inputs.words,
    )
}
