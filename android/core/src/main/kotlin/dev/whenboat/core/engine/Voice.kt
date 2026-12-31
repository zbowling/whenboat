// What Siri, Shortcuts and Spotlight say (docs/domain/siri.md). Pure; pinned
// by service/fixtures/siri/cases.json. Swift (Voice.swift) and TypeScript
// (voice.ts) build the same text. Only Apple speaks it; Android keeps the
// engine so any assistant surface starts from the same words.
package dev.whenboat.core.engine

import dev.whenboat.core.model.DateStatus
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

/** [Voice.fixedSentences]: the fixed sentences in one language. */
data class VoiceSentences(
    val demo: String,
    val sailingGone: String,
    val noAlert: String,
    val terminalGone: String,
    val whichWay: String,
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

    /** [DEMO], [SAILING_GONE], [NO_ALERT], [TERMINAL_GONE] and [WHICH_WAY] in [lang]. */
    fun fixedSentences(lang: String = ENGLISH): VoiceSentences =
        VoiceSentences(
            demo = tr(lang, "voice.demo"),
            sailingGone = tr(lang, "voice.sailingGone"),
            noAlert = tr(lang, "voice.noAlert"),
            terminalGone = tr(lang, "voice.terminalGone"),
            whichWay = tr(lang, "voice.whichWay"),
        )

    fun needsTimetable(
        appName: String,
        lang: String = ENGLISH,
    ) = tr(lang, "voice.needsTimetable", "app" to appName)

    /** A timetable is there, but no trip is known: never an answer for a pair nobody chose. */
    fun pickTerminal(
        appName: String,
        lang: String = ENGLISH,
    ) = tr(lang, "voice.pickTerminal", "app" to appName)

    fun notificationsOff(
        appName: String,
        lang: String = ENGLISH,
    ) = tr(lang, "voice.notificationsOff", "app" to appName)

    /** `Remind me to leave` has no leave time to work from, and can't open the app. */
    fun minutesNeeded(
        appName: String,
        lang: String = ENGLISH,
    ) = tr(lang, "voice.minutesNeeded", "app" to appName)

    fun sameTerminal(
        t: TerminalRef,
        lang: String = ENGLISH,
    ) = tr(lang, "voice.sameTerminal", "terminal" to t.shortName)

    fun noRoute(
        from: TerminalRef,
        to: TerminalRef,
        lang: String = ENGLISH,
    ) = tr(lang, "voice.noRoute", "from" to from.shortName, "to" to to.shortName)

    fun noTimetable(
        t: TerminalRef,
        end: VoiceEnd,
        lang: String = ENGLISH,
    ) = tr(lang, if (end == VoiceEnd.From) "voice.noTimetableFrom" else "voice.noTimetableTo", "terminal" to t.shortName)

    /** What goes between two whole sentences: a space, or nothing after `。`. */
    private fun space(lang: String) = if (tr(lang, "punct.sentenceJoin").endsWith(" ")) " " else ""

    private fun VoiceDialog.withDemo(
        demo: Boolean,
        lang: String,
    ): VoiceDialog {
        if (!demo) return this
        val tail = space(lang) + tr(lang, "voice.demo")
        return VoiceDialog(full + tail, supporting + tail)
    }

    /**
     * full `{route}. {answer.spoken}[ {also}][ Demo timetable.]`; supporting
     * `{route}. {headline in words}.[ {also}][ Demo timetable.]`.
     * Flow: docs/flows/voice.md#say-the-answer
     */
    fun answerDialog(
        answer: Answer,
        from: TerminalRef,
        to: TerminalRef,
        demo: Boolean,
        also: String? = null,
        lang: String = ENGLISH,
    ): VoiceDialog {
        val route = routeLine(from, to, lang).spoken
        val tail = also?.let { space(lang) + it } ?: ""
        return VoiceDialog(
            sentences(lang, listOf(route, answer.spoken)) + tail,
            sentences(lang, listOf(route, firstSentence(lang, answer.spoken))) + tail,
        ).withDemo(demo, lang)
    }

    /** One row heard: `5:20 PM ferry, leave by 5:00 PM`, `7:10 AM ferry tomorrow, …`, `7:00 AM ferry on Mon, …`. */
    @Suppress("LongParameterList") // The fixture's inputs, and the language.
    fun rowSentence(
        departure: Instant,
        now: Instant,
        timeZone: String,
        clock: ClockFormat,
        spokenStatus: String,
        lang: String = ENGLISH,
    ): String {
        val date = localDate(departure, timeZone)
        val today = localDate(now, timeZone)
        val time = fullTime(departure, timeZone, clock, lang)
        return when (dayKind(date, today)) {
            DayKind.TODAY -> tr(lang, "voice.row", "time" to time, "status" to spokenStatus)
            DayKind.TOMORROW -> tr(lang, "voice.rowTomorrow", "time" to time, "status" to spokenStatus)
            else -> tr(lang, "voice.rowOn", "time" to time, "day" to dayLabel(date, today, lang), "status" to spokenStatus)
        }
    }

    /**
     * Next ferries from the answer's rows: full `{route}. {three rows}.`,
     * supporting `{route}. {first row}.`; no rows: the answer dialog.
     * Flow: docs/flows/voice.md#say-the-next-ferries
     */
    @Suppress("LongParameterList") // The fixture's inputs, and the language.
    fun nextFerriesDialog(
        answer: Answer,
        board: DepartureBoard,
        now: Instant,
        clock: ClockFormat,
        demo: Boolean,
        lang: String = ENGLISH,
    ): VoiceDialog {
        val said =
            answer.rows.take(SPOKEN_ROWS).mapNotNull { r ->
                board.sailings.firstOrNull { it.id == r.sailingId }?.let {
                    rowSentence(parseInstant(it.scheduledDeparture), now, board.timeZone, clock, r.spoken, lang)
                }
            }
        if (said.isEmpty()) return answerDialog(answer, board.from, board.to, demo, lang = lang)
        val route = routeLine(board.from, board.to, lang).spoken
        return VoiceDialog(sentences(lang, listOf(route) + said), sentences(lang, listOf(route, said.first()))).withDemo(demo, lang)
    }

    /**
     * One terminal named: the rider's usual other end ([remembered]) when it
     * is an option, else the most served (ties by name, code-unit order);
     * the others with sailings, most first, named in `also`.
     * Flow: docs/flows/voice.md#work-out-the-other-terminal
     */
    fun terminalChoice(
        fixed: TerminalRef,
        end: VoiceEnd,
        options: List<TerminalOption>,
        remembered: String?,
        lang: String = ENGLISH,
    ): TerminalPick {
        if (options.isEmpty()) return TerminalPick(null, emptyList(), null, noTimetable(fixed, end, lang))
        val ranked = options.sortedWith(compareByDescending<TerminalOption> { it.sailings }.thenBy { it.terminal.name })
        val pick = ranked.firstOrNull { it.terminal.id == remembered } ?: ranked.first()
        val others = ranked.filter { it !== pick && it.sailings > 0 }.map { it.terminal }
        return TerminalPick(pick.terminal, others, alsoSentence(fixed, end, others, lang), null)
    }

    private fun alsoSentence(
        fixed: TerminalRef,
        end: VoiceEnd,
        others: List<TerminalRef>,
        lang: String,
    ): String? {
        if (others.isEmpty()) return null
        val names = others.map { it.shortName }
        val list =
            if (names.size <= 2) {
                listOfWords(lang, names)
            } else {
                tr(lang, "list.andMore", "first" to names[0], "second" to names[1], "n" to names.size - 2)
            }
        val key = if (end == VoiceEnd.From) "voice.alsoGoTo" else "voice.alsoComeFrom"
        return tr(lang, key, "terminal" to fixed.shortName, "list" to list)
    }

    /**
     * `{route}. {text}`, ending with one `.`: a reminder's confirmation with the way it goes.
     * Flow: docs/flows/voice.md#say-the-alert-is-set
     */
    fun reminded(
        from: TerminalRef,
        to: TerminalRef,
        text: String,
        lang: String = ENGLISH,
    ): String = sentences(lang, listOf(routeLine(from, to, lang).spoken, text))

    /**
     * What `Remind me to leave` says for a chosen boat, dated [serviceDate], that [board] doesn't list. It is gone on
     * a date the board verifies, and before yesterday, since all of that date's boats have left. On any other date it
     * may still run, and the sentence is the date's own line.
     * Flow: docs/flows/voice.md#say-the-alert-is-set
     */
    fun missingSailing(
        board: DepartureBoard,
        serviceDate: String,
        now: Instant,
        lang: String = ENGLISH,
    ): String {
        val today = localDate(now, board.timeZone)
        val status = board.dates.firstOrNull { it.date == serviceDate }?.status
        val verified = status == DateStatus.Service || status == DateStatus.NoService
        return if (verified || serviceDate < addDays(today, -1)) {
            tr(lang, "voice.sailingGone")
        } else {
            sentences(lang, listOfNotNull(dateLine(serviceDate, DateStatus.NotCovered, today, lang)))
        }
    }

    /**
     * Which armed alert "Cancel my boat alert" removes, what to ask first, and what to say once it is removed.
     * Flow: docs/flows/voice.md#cancel-an-alert
     */
    fun cancelChoice(
        alerts: List<VoiceAlert>,
        now: Instant,
        clock: ClockFormat,
        lang: String = ENGLISH,
    ): CancelChoice {
        val eligible =
            alerts
                .filter { it.scheduledDeparture.isAfter(now) }
                .sortedWith(compareBy<VoiceAlert> { it.scheduledDeparture }.thenBy { it.key })
        val a = eligible.firstOrNull() ?: return CancelChoice(null, null, tr(lang, "voice.noAlert"))
        val date = localDate(a.scheduledDeparture, a.timeZone)
        val today = localDate(now, a.timeZone)
        val rest = eligible.size - 1
        val more = if (rest == 0) "" else space(lang) + tr(lang, "voice.moreAlerts", "n" to rest)
        val params =
            mapOf(
                "time" to fullTime(a.scheduledDeparture, a.timeZone, clock, lang),
                "from" to a.from.shortName,
                "to" to a.to.shortName,
            )
        val alert =
            when (dayKind(date, today)) {
                DayKind.TODAY -> trMap(lang, "voice.alert", params)
                DayKind.TOMORROW -> trMap(lang, "voice.alertTomorrow", params)
                else -> trMap(lang, "voice.alertOn", params + ("day" to dayLabel(date, today, lang)))
            }
        return CancelChoice(a.key, tr(lang, "voice.removeAsk", "alert" to alert), tr(lang, "voice.removed", "alert" to alert) + more)
    }

    /**
     * `5:20 PM ferry` over `today · San Francisco → Alameda Seaplane · leave by 5:00 PM`.
     * A null [leaveBy] (no leave time) ends the second line at the route.
     */
    @Suppress("LongParameterList") // The fixture's inputs, one each.
    fun sailingEntity(
        departure: Instant,
        leaveBy: Instant?,
        now: Instant,
        timeZone: String,
        from: TerminalRef,
        to: TerminalRef,
        clock: ClockFormat,
        lang: String = ENGLISH,
    ): SailingEntityText {
        val today = localDate(now, timeZone)
        val depDate = localDate(departure, timeZone)
        val title = tr(lang, "voice.entityTitle", "time" to fullTime(departure, timeZone, clock, lang))
        val day = dayLabel(depDate, today, lang)
        val route = routeLine(from, to, lang).text
        if (leaveBy == null) return SailingEntityText(title, "$day · $route")
        val leaveDate = localDate(leaveBy, timeZone).takeIf { it != depDate }
        val leave = dayTime(fullTime(leaveBy, timeZone, clock, lang), leaveDate, today, lang)
        return SailingEntityText(title, tr(lang, "voice.entitySubtitle", "day" to day, "route" to route, "leave" to leave))
    }

    /**
     * Woodstock's next shuttle: the direction from the dock the rider is [at] when known, else both in the order shown.
     * Flow: docs/flows/voice.md#say-the-next-shuttle
     */
    fun shuttleDialog(
        directions: List<ShuttleDirection>,
        at: String?,
        demo: Boolean,
        lang: String = ENGLISH,
    ): VoiceDialog {
        val from = directions.firstOrNull { it.from.id == at }
        val said = (from?.let { listOf(it) } ?: directions).map { answerDialog(it.answer, it.from, it.to, demo = false, lang = lang) }
        val sp = space(lang)
        return VoiceDialog(said.joinToString(sp) { it.full }, said.joinToString(sp) { it.supporting }).withDemo(demo, lang)
    }
}
