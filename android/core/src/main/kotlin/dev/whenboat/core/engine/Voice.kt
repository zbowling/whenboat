// What Siri, Shortcuts and Spotlight say (docs/domain/siri.md). Pure; pinned
// by service/fixtures/siri/cases.json. Swift (Voice.swift) and TypeScript
// (voice.ts) build the same text. Only Apple speaks it today; Android keeps
// the engine so a later assistant surface starts from the same words.
package dev.whenboat.core.engine

import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.TerminalRef
import java.time.Instant

/** For an assistant dialog: [full] when there's no screen, [supporting] beside a card. */
data class VoiceDialog(
    val full: String,
    val supporting: String,
)

/** Which end a one-terminal question names: the boat leaves [From] it, or goes [To] it. */
enum class VoiceEnd(
    val word: String,
) {
    From("from"),
    To("to"),
}

/** One pairing for [Voice.terminalChoice]: the other end and the sailings listed for the pair today through six days ahead. */
data class TerminalOption(
    val terminal: TerminalRef,
    val sailings: Int,
)

/** [Voice.terminalChoice]'s answer: the other end (null only with no options), the others named in [also], or a [message]. */
data class TerminalPick(
    val pick: TerminalRef?,
    val others: List<TerminalRef>,
    val also: String?,
    val message: String?,
)

/** An armed alert as [Voice.cancelChoice] reads it. */
data class VoiceAlert(
    val key: String,
    val scheduledDeparture: Instant,
    val timeZone: String,
    val from: TerminalRef,
    val to: TerminalRef,
)

/**
 * [Voice.cancelChoice]'s answer: the alert to remove (null: none), what to
 * ask before removing it (null: none), and what to say once it is removed.
 */
data class CancelChoice(
    val key: String?,
    val ask: String?,
    val text: String,
)

/** `SailingEntity`'s display: `5:20 PM ferry` over `today · San Francisco → Alameda Seaplane · leave by 5:00 PM`. */
data class SailingEntityText(
    val title: String,
    val subtitle: String,
)

/** One direction of the Woodstock shuttle: its answer and its ends. */
data class ShuttleDirection(
    val answer: Answer,
    val from: TerminalRef,
    val to: TerminalRef,
)

@Suppress("TooManyFunctions") // One function per pinned sentence or rule (siri/cases.json).
object Voice {
    const val DEMO = "Demo timetable."
    const val SAILING_GONE = "That sailing is no longer in the timetable."
    const val NO_ALERT = "No leave alert is set."

    /** A terminal a phrase, Shortcut or Spotlight result names that the timetable no longer lists. */
    const val TERMINAL_GONE = "That terminal is no longer in the timetable."

    /** Woodstock's remind intent, when the side the rider is on is unknown. */
    const val WHICH_WAY = "Which way are you going?"

    /** Rows read aloud: the main screen's first three. */
    const val SPOKEN_ROWS = 3

    fun needsTimetable(appName: String) = "Open $appName once to download the timetable."

    fun notificationsOff(appName: String) = "Notifications are off for $appName, so no alert was set."

    fun sameTerminal(t: TerminalRef) = "From and To are both ${t.shortName}. Choose two different terminals."

    fun noRoute(
        from: TerminalRef,
        to: TerminalRef,
    ) = "The timetable on this device has no boats from ${from.shortName} to ${to.shortName}."

    fun noTimetable(
        t: TerminalRef,
        end: VoiceEnd,
    ) = "There's no timetable for boats ${end.word} ${t.shortName} on this device."

    /** The spoken answer's first sentence: the headline in words. */
    private fun firstSentence(spoken: String): String {
        val i = spoken.indexOf(". ")
        return if (i >= 0) spoken.substring(0, i) else spoken.removeSuffix(".")
    }

    private fun VoiceDialog.withDemo(demo: Boolean) = if (demo) VoiceDialog("$full $DEMO", "$supporting $DEMO") else this

    /**
     * full `{route}. {answer.spoken}[ {also}][ Demo timetable.]`; supporting
     * `{route}. {headline in words}.[ {also}][ Demo timetable.]`.
     */
    fun answerDialog(
        answer: Answer,
        from: TerminalRef,
        to: TerminalRef,
        demo: Boolean,
        also: String? = null,
    ): VoiceDialog {
        val route = routeLine(from, to).spoken
        val tail = also?.let { " $it" } ?: ""
        return VoiceDialog("$route. ${answer.spoken}$tail", "$route. ${firstSentence(answer.spoken)}.$tail").withDemo(demo)
    }

    /** One row heard: `5:20 PM ferry, leave by 5:00 PM`, `7:10 AM ferry tomorrow, …`, `7:00 AM ferry on Mon, …`. */
    fun rowSentence(
        departure: Instant,
        now: Instant,
        timeZone: String,
        clock: ClockFormat,
        spokenStatus: String,
    ): String {
        val day =
            when (val d = rowDay(departure, now, timeZone)) {
                null -> ""
                "tomorrow" -> " tomorrow"
                else -> " on $d"
            }
        return "${fullTime(departure, timeZone, clock)} ferry$day, $spokenStatus"
    }

    /**
     * Next ferries from the answer's rows: full `{route}. {three rows}.`,
     * supporting `{route}. {first row}.`; no rows: the answer dialog.
     */
    fun nextFerriesDialog(
        answer: Answer,
        board: DepartureBoard,
        now: Instant,
        clock: ClockFormat,
        demo: Boolean,
    ): VoiceDialog {
        val sentences =
            answer.rows.take(SPOKEN_ROWS).mapNotNull { r ->
                board.sailings.firstOrNull { it.id == r.sailingId }?.let {
                    rowSentence(parseInstant(it.scheduledDeparture), now, board.timeZone, clock, r.spoken)
                }
            }
        if (sentences.isEmpty()) return answerDialog(answer, board.from, board.to, demo)
        val route = routeLine(board.from, board.to).spoken
        return VoiceDialog("$route. ${sentences.joinToString(". ")}.", "$route. ${sentences.first()}.").withDemo(demo)
    }

    /**
     * One terminal named: the rider's usual other end ([remembered]) when it
     * is an option, else the most served (ties by name, code-unit order);
     * the others with sailings, most first, named in `also`.
     */
    fun terminalChoice(
        fixed: TerminalRef,
        end: VoiceEnd,
        options: List<TerminalOption>,
        remembered: String?,
    ): TerminalPick {
        if (options.isEmpty()) return TerminalPick(null, emptyList(), null, noTimetable(fixed, end))
        val ranked = options.sortedWith(compareByDescending<TerminalOption> { it.sailings }.thenBy { it.terminal.name })
        val pick = ranked.firstOrNull { it.terminal.id == remembered } ?: ranked.first()
        val others = ranked.filter { it !== pick && it.sailings > 0 }.map { it.terminal }
        return TerminalPick(pick.terminal, others, alsoSentence(fixed, end, others), null)
    }

    private fun alsoSentence(
        fixed: TerminalRef,
        end: VoiceEnd,
        others: List<TerminalRef>,
    ): String? {
        if (others.isEmpty()) return null
        val names = others.map { it.shortName }
        val list =
            when (names.size) {
                1 -> names[0]
                2 -> "${names[0]} and ${names[1]}"
                else -> "${names[0]}, ${names[1]} and ${names.size - 2} more"
            }
        return when (end) {
            VoiceEnd.From -> "Boats from ${fixed.shortName} also go to $list."
            VoiceEnd.To -> "Boats to ${fixed.shortName} also come from $list."
        }
    }

    /** `{route}. {text}`, ending with one `.`: a reminder's confirmation with the way it goes. */
    fun reminded(
        from: TerminalRef,
        to: TerminalRef,
        text: String,
    ): String = "${routeLine(from, to).spoken}. $text" + if (text.endsWith(".")) "" else "."

    /** Which armed alert "Cancel my boat alert" removes, what to ask first, and what to say once it is removed. */
    fun cancelChoice(
        alerts: List<VoiceAlert>,
        now: Instant,
        clock: ClockFormat,
    ): CancelChoice {
        val eligible =
            alerts
                .filter { it.scheduledDeparture.isAfter(now) }
                .sortedWith(compareBy<VoiceAlert> { it.scheduledDeparture }.thenBy { it.key })
        val a = eligible.firstOrNull() ?: return CancelChoice(null, null, NO_ALERT)
        val dayWords =
            when (val day = dayLabel(localDate(a.scheduledDeparture, a.timeZone), localDate(now, a.timeZone))) {
                "today" -> ""
                "tomorrow" -> " tomorrow"
                else -> " on $day"
            }
        val more =
            when (val rest = eligible.size - 1) {
                0 -> ""
                1 -> " 1 more leave alert is still set."
                else -> " $rest more leave alerts are still set."
            }
        val alert = "${fullTime(a.scheduledDeparture, a.timeZone, clock)} ferry$dayWords from ${a.from.shortName} to ${a.to.shortName}"
        return CancelChoice(a.key, "Remove the leave alert for the $alert?", "Leave alert removed for the $alert.$more")
    }

    /** `5:20 PM ferry` over `today · San Francisco → Alameda Seaplane · leave by 5:00 PM`. */
    @Suppress("LongParameterList") // The fixture's inputs, one each.
    fun sailingEntity(
        departure: Instant,
        leaveBy: Instant,
        now: Instant,
        timeZone: String,
        from: TerminalRef,
        to: TerminalRef,
        clock: ClockFormat,
    ): SailingEntityText {
        val today = localDate(now, timeZone)
        val depDate = localDate(departure, timeZone)
        val leaveDate = localDate(leaveBy, timeZone)
        val leaveDay = if (leaveDate == depDate) "" else "${dayLabel(leaveDate, today)} "
        return SailingEntityText(
            title = "${fullTime(departure, timeZone, clock)} ferry",
            subtitle =
                "${dayLabel(depDate, today)} · ${routeLine(from, to).text} · " +
                    "leave by $leaveDay${fullTime(leaveBy, timeZone, clock)}",
        )
    }

    /** Woodstock's next shuttle: the direction from the dock the rider is [at] when known, else both in the order shown. */
    fun shuttleDialog(
        directions: List<ShuttleDirection>,
        at: String?,
        demo: Boolean,
    ): VoiceDialog {
        val from = directions.firstOrNull { it.from.id == at }
        val said = (from?.let { listOf(it) } ?: directions).map { answerDialog(it.answer, it.from, it.to, demo = false) }
        return VoiceDialog(said.joinToString(" ") { it.full }, said.joinToString(" ") { it.supporting }).withDemo(demo)
    }
}
