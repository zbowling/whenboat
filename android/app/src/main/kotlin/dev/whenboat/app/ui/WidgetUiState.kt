package dev.whenboat.app.ui

import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.fullTime
import dev.whenboat.core.engine.glanceNextChange
import dev.whenboat.core.engine.glanceText
import java.time.Instant

/** The same words as the footnote's and the widget's demo marker. */
private const val DEMO_MARKER = "Demo timetable"

data class WidgetUiState(
    /** The engine's glance headline: `Leave 5:00`, `No more boats today`. */
    val headline: String,
    /** The engine's glance detail: `5:20 ferry to Alameda Seaplane`. */
    val detail: String?,
    /** `Leave 5:00` split for the design's stack (`Leave` / `5:00`); null outside leave states. */
    val leave: LeaveParts?,
    /** `5:20 ferry to Alameda Seaplane` split into `5:20 ferry` / `to Alameda Seaplane`. */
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
)

data class LeaveParts(
    val lead: String,
    val time: String,
)

data class FerryParts(
    val ferry: String,
    val destination: String,
)

/** `Leave 5:00` → `Leave` + `5:00`; anything else stays one line. Rejoining gives the engine's text. */
fun leaveParts(headline: String): LeaveParts? {
    val i = headline.indexOf(' ')
    if (i <= 0 || headline.substring(0, i) != "Leave") return null
    val time = headline.substring(i + 1)
    return if (time.isNotEmpty() && time.first().isDigit() && ' ' !in time) LeaveParts("Leave", time) else null
}

/** `5:20 ferry to Alameda Seaplane` → `5:20 ferry` + `to Alameda Seaplane`. */
fun ferryParts(detail: String?): FerryParts? {
    val i = detail?.indexOf(" ferry to ") ?: -1
    return if (detail == null ||
        i <= 0
    ) {
        null
    } else {
        FerryParts(detail.substring(0, i + " ferry".length), detail.substring(i + " ferry ".length))
    }
}

/** Absolute leave-by text for the home-screen widget. Never a countdown. */
fun widgetUiState(inputs: UiInputs): WidgetUiState {
    val snapshot = inputs.snapshot
    val now = inputs.now
    val commute = inputs.settings.defaultCommute
    val route = commute?.let { resolveRoute(snapshot, inputs.settings, null, now) }
    val board = route?.let { snapshot.mainBoard(it.from.id, it.to.id, now) }

    fun message(
        headline: String,
        detail: String,
    ) = WidgetUiState(headline, detail, null, null, null, null, null, null, snapshot.synthetic, "whenboat://board", null)
    return when {
        commute == null -> {
            message("Set up your commute", "Tap to pick your usual ferry")
        }

        route == null || board == null -> {
            // Glance surfaces show the mark, never the app's name.
            message("No timetable yet", "Open the app to download it")
        }

        else -> {
            val answer = computeAnswer(board, now, route.plan, inputs.deviceZone, inputs.clock)
            val g = glanceText(answer, board, inputs.clock)
            val leaving = answer.state == AnswerState.Leave || answer.state == AnswerState.LeaveNow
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
                leave = if (leaving) leaveParts(g.headline) else null,
                ferry = if (leaving) ferryParts(g.detail) else null,
                fromLabel = listOfNotNull(directionLabel(route.choice), "FROM").joinToString(" · "),
                fromName = route.from.shortName,
                toName = route.to.shortName,
                next = answer.text.next,
                demo = snapshot.synthetic,
                deepLink = "whenboat://board?from=${route.from.id}&to=${route.to.id}&commute=${commute.id}",
                nextUpdate = nextUpdate,
                sailingId = if (leaving) answer.primary?.sailingId else null,
            )
        }
    }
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
) {
    /** The tile's state for TalkBack: `Reminder set for 5:00 PM`, `… for about 5:00 PM`, or that it can't sound. */
    val stateDescription: String?
        get() = reminderAt?.let { spokenReminder(it, reminderDelivery).replaceFirstChar { c -> c.uppercase() } }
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
        description = listOfNotNull(w.headline, w.detail, DEMO_MARKER.takeIf { w.demo }).joinToString(". "),
        reminderAt = armed?.let { fullTime(Instant.ofEpochMilli(it.fireAt), it.timeZone, inputs.clock) },
        demo = w.demo,
        reminderDelivery = armed?.let { reminderDelivery(it, inputs.silencedSounds) } ?: ReminderDelivery.OnTime,
    )
}
