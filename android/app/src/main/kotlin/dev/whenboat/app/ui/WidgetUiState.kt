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
import dev.whenboat.core.engine.tooFarFromFlag
import dev.whenboat.core.engine.tooFarWay
import dev.whenboat.core.model.DepartureBoard
import java.time.Instant

data class WidgetUiState(
    /** The engine's glance title: `Leave 5:00`, `No more boats today`. */
    val headline: String,
    /** `5:20 ferry to Alameda Seaplane` (the engine's ferry plus the destination), or the engine's detail outside leave states. */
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
    /** What TalkBack says for the title and detail: the same words with day periods (`Leave 5:00 PM. 5:20 PM ferry to …`). */
    val spoken: String = listOfNotNull(headline, detail).joinToString(". "),
    /** [next] as TalkBack says it (`Next option: leave 5:45 PM`). */
    val spokenNext: String? = next,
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

    fun message(
        headline: String,
        detail: String,
    ) = WidgetUiState(headline, detail, null, null, null, null, null, null, snapshot.synthetic, DeepLink.boardLink(), null)
    return when {
        trips && !known && snapshot.hasData -> {
            // No trip yet (the ask wasn't answered, or the trips were forgotten): never another route's answer.
            message(inputs.words.pickTerminal, inputs.words.pickTerminalDetail)
        }

        !trips && commute == null -> {
            message(inputs.words.setUpCommute, inputs.words.setUpCommuteDetail)
        }

        route == null || board == null -> {
            // Glance surfaces show the mark, never the app's name.
            message(inputs.words.noTimetable, inputs.words.noTimetableDetail)
        }

        else -> {
            // The app's too-far flag, while it is fresh for this terminal and way (travel-time.md "The too-far flag").
            val far =
                tooFarFromFlag(
                    inputs.trips.tooFarFlag,
                    route.from.id,
                    inputs.settings.shownGettingThere(route.from.id).tooFarWay(),
                    now,
                )
            val plan = if (far != null) route.plan.copy(tooFar = far) else route.plan
            val answer = computeAnswer(board, now, plan, inputs.deviceZone, inputs.clock, lang = inputs.lang)
            val g = glanceText(answer, inputs.clock, inputs.lang, tooFarWay = plan.tooFar?.mode)
            val leaving = answer.state == AnswerState.Leave || answer.state == AnswerState.LeaveNow
            // `5:20 ferry` + ` to Alameda Seaplane` is a layout join (the `to …` line is the widget's);
            // outside leave states the engine's own detail.
            val detail = g.ferry?.let { "$it ${inputs.words.to(route.to.shortName)}" } ?: answer.text.detail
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
                ferry = g.ferry?.let { FerryParts(it, inputs.words.to(route.to.shortName)) },
                fromLabel = listOfNotNull(directionLabel(route.choice, inputs.lang), inputs.words.widgetFrom).joinToString(" · "),
                fromName = route.from.shortName,
                toName = route.to.shortName,
                // `Times in Pacific Time` when the device's zone isn't the timetable's (as Apple's widgets).
                next = answer.text.zoneNote ?: answer.text.next,
                demo = snapshot.synthetic,
                deepLink = DeepLink.boardLink(route.from.id, route.to.id, commute?.id, auto = trips),
                nextUpdate = nextUpdate,
                sailingId = answer.primary?.sailingId?.takeIf { leaving || answer.state == AnswerState.Untimed },
                spoken = spoken(answer, board, route, plan, inputs),
                spokenNext = answer.text.zoneNote ?: spokenGlance(answer, board, plan, inputs.clock, now, lang = inputs.lang).next,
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

/** `Leave 5:00 PM. 5:20 PM ferry to Alameda Seaplane`: the glance text as TalkBack says it. */
private fun spoken(
    answer: Answer,
    board: DepartureBoard,
    route: RouteContext,
    plan: Plan,
    inputs: UiInputs,
): String {
    val heard = spokenGlance(answer, board, plan, inputs.clock, inputs.now, lang = inputs.lang)
    val leaving = answer.state == AnswerState.Leave || answer.state == AnswerState.LeaveNow
    return "${heard.title}. ${heard.detail}${if (leaving) " ${inputs.words.to(route.to.shortName)}" else ""}"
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
        subtitle = w.ferry?.ferry ?: w.detail,
        armed = armed != null,
        sailingId = w.sailingId,
        // Synthetic data is always marked, also to TalkBack.
        description = listOfNotNull(w.spoken, inputs.words.demoMarker.takeIf { w.demo }).joinToString(". "),
        reminderAt = armed?.let { fullTime(Instant.ofEpochMilli(it.fireAt), it.timeZone, inputs.clock, inputs.lang) },
        demo = w.demo,
        reminderDelivery =
            armed?.let { reminderDelivery(it, inputs.silencedSounds, inputs.backgroundRestricted) } ?: ReminderDelivery.OnTime,
        words = inputs.words,
    )
}
