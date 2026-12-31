package dev.whenboat.app.ui

import dev.whenboat.core.engine.BoatLabel
import dev.whenboat.core.engine.BusyRow
import dev.whenboat.core.engine.ConnectionKind
import dev.whenboat.core.engine.ConnectionRow
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.EstimateKind
import dev.whenboat.core.engine.Evaluated
import dev.whenboat.core.engine.Here
import dev.whenboat.core.engine.ParkingRow
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.RowKind
import dev.whenboat.core.engine.RowStatus
import dev.whenboat.core.engine.TableCells
import dev.whenboat.core.engine.absoluteDate
import dev.whenboat.core.engine.addDays
import dev.whenboat.core.engine.busyNote
import dev.whenboat.core.engine.clockTime
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.connections
import dev.whenboat.core.engine.connectionsNote
import dev.whenboat.core.engine.dateLine
import dev.whenboat.core.engine.dayLabel
import dev.whenboat.core.engine.departedRow
import dev.whenboat.core.engine.estimateExpiry
import dev.whenboat.core.engine.evaluate
import dev.whenboat.core.engine.fullTime
import dev.whenboat.core.engine.localDate
import dev.whenboat.core.engine.nextMidnight
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.realtimeSegment
import dev.whenboat.core.engine.sentences
import dev.whenboat.core.engine.tr
import dev.whenboat.core.model.DateStatus
import dev.whenboat.core.model.DepartureBoard
import java.time.Instant

/** Row states from docs/design/components.md. Status is always a word, never colour alone. */
enum class RowState {
    Catchable,
    PastLeaveTime,
    Cancelled,
    SkipsStop,
    NoBoarding,
    NoDropOff,

    /** The operator's alert says it may not run: quiet, not struck through, never a button. */
    Suspended,
}

data class TimetableRowUi(
    val sailingId: String,
    val date: String,
    val departs: String,
    /** The day (`tomorrow`, `Sun`) of a boat that departs after midnight, on another day than its section's date. */
    val day: String? = null,
    /**
     * The engine's row words (`leave 5:00`, `past leave time`, `cancelled`, `skips this stop`, `no boarding here`,
     * `no drop-off at …`), with ` · est. 5:15` after a catchable row's fresh estimate; `departed` for the boat you're on.
     */
    val middle: String,
    val state: RowState,
    /** `5:00 PM` when a reminder is armed for this sailing. */
    val reminderAt: String?,
    val spoken: String,
    /** How that reminder can actually arrive (only meaningful with [reminderAt]). */
    val reminderDelivery: ReminderDelivery = ReminderDelivery.OnTime,
    /**
     * WhenBoat's connection line under the row, verbatim from `:core
     * connections` (`For the 8:00 ferry to San Francisco`); null without one.
     * Only the full timetable has it (docs/domain/connections.md); its heard
     * form is part of [spoken].
     */
    val connection: String? = null,
    /** The places [connection] names (catalog short names), kept whole when it wraps. */
    val connectionPlaces: List<String> = emptyList(),
    /**
     * `arrives 5:45` (:core arrivalLabel, row style), shown after [middle]
     * with ` · `; null on a boat the rider can't take, and in Woodstock. Its
     * heard form is part of [spoken].
     */
    val arrival: String? = null,
    /** A tap shows this boat in the main screen's panel ([MainUiState.showable]); a tap on any other row does nothing. */
    val shows: Boolean = false,
    /** The row in the table's columns. */
    val cells: TableCells,
    /** `est. 5:15`: a catchable row's fresh estimate, under its departure ([middle] has it too). */
    val estimate: String? = null,
    /** The boat likely to run it; its heard form is part of [spoken]. */
    val boat: BoatLabel? = null,
    /** The gate it leaves from, `Gate G`; part of [spoken]. */
    val gate: String? = null,
    /** How full the lot usually is when a rider who drives gets there for it; its words are part of [spoken]. */
    val parking: ParkingRow? = null,
    /** How full the boat usually is; its words are part of [spoken]. */
    val busy: BusyRow? = null,
    /** `Lot usually full from 8:10 AM`, over the first boat it is full for. */
    val lotFull: String? = null,
)

/** One service date: `TODAY · MON DEC 7`, then its rows or the engine's dateLine saying why there are none. */
data class TimetableSection(
    val date: String,
    val header: String,
    val message: String?,
    val rows: List<TimetableRowUi>,
    /** Some boat on this date departs after now. */
    val hasUpcoming: Boolean,
    /** It had boats, and every one of them has left. */
    val allDeparted: Boolean = false,
    /** A row's usual level is invented: mark the section Demo. */
    val demoParking: Boolean = false,
    /** `How full: from past Wednesdays, not live`, where a row has a level. */
    val howFull: String? = null,
    /** Those counts are invented: mark the line Demo. */
    val demoBusy: Boolean = false,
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
    /** The next instant a row can change state (a leave-by or a departure passes), the banner changes, or local midnight. */
    val nextChange: Instant? = null,
    /** The advisory banner above the list (never part of the rows). */
    val advisory: AdvisoryUi? = null,
    /** :core [connectionsNote] in the engine's language, once at the top of the list, when any listed row has a connection. */
    val connectionsNote: String? = null,
    /** :core [realtimeSegment]: the credit for delays and cancellations, under the title while the board carries them. */
    val realtimeCredit: FootnoteLink? = null,
)

/** `Today`, `Tomorrow`, `Yesterday`, or null for other dates. */
fun relativeDay(
    date: String,
    today: String,
    words: ChromeWords = ChromeWords.English,
): String? =
    when (date) {
        today -> words.today
        addDays(today, 1) -> words.tomorrow
        addDays(today, -1) -> words.yesterday
        else -> null
    }

/** `Today · Mon Dec 7` or `Wed Dec 9`; shown uppercase as a section header. */
fun sectionHeader(
    date: String,
    today: String,
    words: ChromeWords = ChromeWords.English,
    lang: String = ENGLISH,
): String = relativeDay(date, today, words)?.let { "$it · ${absoluteDate(date, lang)}" } ?: absoluteDate(date, lang)

/** `5:00 PM` and how it will arrive, when a reminder is armed for this sailing. */
private fun armedFor(
    e: Evaluated,
    inputs: UiInputs,
    time: (Instant) -> String,
): Pair<String?, ReminderDelivery> {
    val reminder = inputs.reminders.firstOrNull { it.sailingId == e.sailing.id } ?: return null to ReminderDelivery.OnTime
    return time(Instant.ofEpochMilli(reminder.fireAt)) to reminderDelivery(reminder, inputs.silencedSounds, inputs.backgroundRestricted)
}

/**
 * The row state a row of the engine's [kind] is drawn in. Location's reach
 * classes (`leave now · might make it`, `can't walk there in time`) are past
 * their leave time too, as on the main screen; the timetable has them when it
 * lists the main screen's own pair ([MainUiState.here]).
 */
private fun rowState(kind: RowKind): RowState =
    when (kind) {
        // No time to the terminal: a boat the rider can still choose, shown with its arrival instead of a leave time.
        RowKind.Leave, RowKind.NoLeaveTime -> RowState.Catchable

        RowKind.Cancelled -> RowState.Cancelled

        RowKind.SkipsStop -> RowState.SkipsStop

        RowKind.NoBoarding -> RowState.NoBoarding

        RowKind.NoDropOff -> RowState.NoDropOff

        RowKind.Suspended -> RowState.Suspended

        RowKind.PastLeaveTime, RowKind.MightMakeIt, RowKind.CantMakeIt, RowKind.Departed -> RowState.PastLeaveTime
    }

/** A sailing still in port, the engine's row words for it, and its connection line if it has one. */
private data class Listed(
    val sailing: Evaluated,
    val words: RowStatus,
    val link: ConnectionRow?,
    val parking: ParkingRow? = null,
    val lotFull: String? = null,
)

/**
 * One listed sailing. Its words are the engine's row status for it
 * ([Listed.words]: `:core Answer.rows` for the day's board, the fixtures' `rows`), so every
 * shown time is the row style with no day period, `5:20  leave 5:00 · arrives
 * 5:45`, as on the main screen, Apple and the web; what TalkBack hears, and
 * the armed reminder, carry the day period.
 */
private fun row(
    listed: Listed,
    board: DepartureBoard,
    date: String,
    inputs: UiInputs,
): TimetableRowUi {
    val (e, listedWords, link) = listed
    val parking = listed.parking
    val words = listedWords.withoutArrivalWords(inputs.arrivals)
    val shown = { at: Instant -> clockTime(at, board.timeZone, inputs.clock) }
    val heard = { at: Instant -> fullTime(at, board.timeZone, inputs.clock, inputs.lang) }
    val st = rowState(words.kind)
    // A fresh estimate that differs from the timetable is named after a catchable row's leave time.
    val predicted =
        e.predicted?.takeIf {
            st == RowState.Catchable && words.kind != RowKind.NoLeaveTime && e.estimate == EstimateKind.Fresh && it != e.scheduled
        }

    fun estimated(note: String): String? = predicted?.let { tr(inputs.lang, "note.estimated", "note" to note, "time" to shown(it)) }
    val boat = inputs.boat(e.sailing)
    val gate = inputs.gate(e.sailing, st)
    val (reminderAt, delivery) = armedFor(e, inputs, heard)
    // A boat past midnight departs on another day than its section's date: it says which (`tomorrow`, `Wed`).
    val departs = localDate(e.scheduled, board.timeZone)
    val today = localDate(inputs.now, board.timeZone)
    val day = if (departs == date) null else dayLabel(departs, today, inputs.lang)
    val said =
        listOfNotNull(
            spokenSailing(heard(e.scheduled), departs, today, day, inputs.lang),
            gate,
            words.spoken + predicted?.let { ", ${inputs.words.estimated(heard(it))}" }.orEmpty(),
            words.arrivalSpoken.takeIf { inputs.arrivals },
            boat?.spoken,
            parking?.label,
        ).joinToString(", ")
    val busy = inputs.busy(e.sailing, board.from.id, board.to.id)?.row
    val spoken = rowSpoken(said, link?.spoken, reminderAt?.let { spokenReminder(it, delivery, inputs.words) }, busy, inputs.lang)
    return TimetableRowUi(
        sailingId = e.sailing.id,
        date = date,
        departs = shown(e.scheduled),
        day = day,
        middle = estimated(words.text) ?: words.text,
        state = st,
        reminderAt = reminderAt,
        spoken = spoken,
        reminderDelivery = delivery,
        connection = link?.label,
        connectionPlaces = link.places(inputs),
        arrival = words.arrival.takeIf { inputs.arrivals },
        cells = inputs.cells(words, e.sailing, board.timeZone),
        estimate = estimated("")?.removePrefix(ROW_DOT),
        boat = boat,
        gate = gate,
        parking = parking,
        busy = busy,
        lotFull = listed.lotFull,
    )
}

/** The places a connection line names (catalog short names), kept whole when it wraps. */
private fun ConnectionRow?.places(inputs: UiInputs): List<String> =
    this?.connections.orEmpty().mapNotNull { inputs.snapshot.terminal(it.terminal)?.shortName }

/**
 * The boat you're on (:core departedRow) as the first row of its date: the
 * engine's `departed` and its arrival, quiet like `past leave time`, never a
 * button (no leave-by, no reminder), heard `5:20 PM ferry, departed, arrives
 * at 5:45 PM`. The same row Apple's and the web's timetables show
 * (commute-model.md "The boat you're on"). It keeps its connection line
 * ([link]): which ferry a shuttle meets is a timetable fact, wanted most by
 * the rider who just boarded it (connections.md, "Departed rows"). Woodstock
 * lists it too, without the arrival it shows nowhere: `6:10  departed`, then
 * its line.
 */
private fun departedRowUi(
    onBoard: OnBoard,
    date: String,
    inputs: UiInputs,
    link: ConnectionRow?,
): TimetableRowUi {
    val (board, row) = onBoard
    val sailing = board.sailings.first { it.id == row.sailingId }
    val boat = inputs.boat(sailing)
    val scheduled = parseInstant(sailing.scheduledDeparture)
    val departs = localDate(scheduled, board.timeZone)
    val today = localDate(inputs.now, board.timeZone)
    val day = if (departs == date) null else dayLabel(departs, today, inputs.lang)
    val said =
        listOfNotNull(
            spokenSailing(fullTime(scheduled, board.timeZone, inputs.clock, inputs.lang), departs, today, day, inputs.lang),
            row.spoken,
            row.arrivalSpoken.takeIf { inputs.arrivals },
            boat?.spoken,
        ).joinToString(", ")
    val busy = inputs.busy(sailing, board.from.id, board.to.id)?.row
    return TimetableRowUi(
        sailingId = row.sailingId,
        date = date,
        departs = clockTime(scheduled, board.timeZone, inputs.clock),
        day = day,
        middle = row.text,
        state = RowState.PastLeaveTime,
        reminderAt = null,
        spoken = rowSpoken(said, link?.spoken, null, busy, inputs.lang),
        connection = link?.label,
        connectionPlaces = link.places(inputs),
        arrival = row.arrival.takeIf { inputs.arrivals },
        cells = inputs.cells(row, sailing, board.timeZone),
        boat = boat,
        busy = busy,
    )
}

/** The boat you're on and the day board it is on. */
private typealias OnBoard = Pair<DepartureBoard, RowStatus>

/**
 * The boat you're on across the listed dates (a boat past midnight is on
 * yesterday's day board): :core departedRow on each, then the latest of them
 * in the engine's own order (effective departure, scheduled departure, id), so
 * a tie across two day boards picks the boat the main screen shows. Null
 * without one. In Woodstock too, whose main screen has no such row.
 */
private fun boatYoureOn(
    inputs: UiInputs,
    route: BrowseRoute,
    dates: List<String>,
): OnBoard? =
    dates
        .mapNotNull { d -> inputs.snapshot.dayBoard(route.from, route.to, d, inputs.now) }
        .mapNotNull { b -> departedRow(b, inputs.now, inputs.clock, inputs.lang)?.let { b to it } }
        .maxWithOrNull(
            compareBy<OnBoard>(
                // A departed row's leaveBy is its effective departure.
                { it.second.leaveBy },
                { (b, r) -> b.sailings.firstOrNull { it.id == r.sailingId }?.let { parseInstant(it.scheduledDeparture) } },
                { it.second.sailingId },
            ),
        )

/**
 * The row's one TalkBack line. A connection is heard after the time and status
 * and before the reminder (connections.md, Screen readers): `7:42 AM ferry,
 * leave by 7:32 AM. For the 8:00 AM ferry to San Francisco … Reminder set for
 * 7:32 AM.` How full the boat usually is comes before both, as a sentence of its
 * own (`Usually busier`). With none of them the row is one phrase.
 */
internal fun rowSpoken(
    said: String,
    connection: String?,
    reminder: String?,
    busy: BusyRow?,
    lang: String,
): String =
    if (busy != null) {
        sentences(lang, listOfNotNull(said, busy.spoken, connection, reminder?.replaceFirstChar { it.uppercase() }))
    } else if (connection == null) {
        listOfNotNull(said, reminder).joinToString(", ")
    } else {
        listOfNotNull(said, connection, reminder?.replaceFirstChar { it.uppercase() }).joinToString(". ", postfix = ".")
    }

/**
 * Each sailing's connection on [date] (docs/domain/connections.md): the
 * region's rule for this pair, over ferry boards built from the same cached
 * day files, so it works offline. Worked out on the whole day's [shown]
 * board, departed boats included, as the rule needs; the timetable then shows
 * it on the rows it lists. Empty for a pair no rule shows, so towards Alameda
 * (off in v1) gets none. Nothing in it depends on the clock: it changes only
 * with the data.
 */
private fun connectionsOn(
    inputs: UiInputs,
    route: BrowseRoute,
    shown: DepartureBoard,
    date: String,
): Map<String, ConnectionRow> {
    val snapshot = inputs.snapshot
    val rule = inputs.connections.firstOrNull { it.shown.from == route.from && it.shown.to == route.to } ?: return emptyMap()
    val ferries =
        rule.ferryTerminals.mapNotNull { t ->
            when (rule.kind) {
                ConnectionKind.ToFerry -> snapshot.dayBoard(rule.hub, t, date, inputs.now)
                ConnectionKind.FromFerry -> snapshot.dayBoard(t, rule.hub, date, inputs.now)
            }
        }
    return connections(shown, ferries, rule, inputs.clock, inputs.lang).filter { it.label != null }.associateBy { it.sailingId }
}

/** What the rows are worked out with: the plan, and the location the main screen used for this pair (else none). */
private data class RowBasis(
    val plan: Plan,
    val here: Here?,
)

/**
 * The main screen's plan (a pace from here included) and location when
 * [main] shows this pair, else the typed plan (or no time at all) and no location.
 */
private fun rowBasis(
    inputs: UiInputs,
    fromId: String,
    toId: String,
    main: MainUiState?,
): RowBasis {
    val answered = main?.route?.takeIf { it.from.id == fromId && it.to.id == toId }
    return if (answered != null) {
        RowBasis(answered.plan, main.here)
    } else {
        val line = inputs.lineFrom(fromId)
        val plan =
            if (inputs.settings.tripModel) {
                val side = tripSide(inputs.settings, fromId, inputs.trips, inputs.now, inputs.snapshot.timeZone)
                shownPlan(side, inputs.settings, line, inputs.trips)
            } else {
                planFor(inputs.settings, fromId, toId, inputs.now, inputs.snapshot.timeZone, line, inputs.trips).first
            }
        RowBasis(plan, null)
    }
}

private fun section(
    inputs: UiInputs,
    route: BrowseRoute,
    basis: RowBasis,
    date: String,
    today: String,
    onBoard: OnBoard? = null,
): TimetableSection {
    val (plan, here) = basis
    val board = inputs.snapshot.dayBoard(route.from, route.to, date, inputs.now)
    val evaluated = board?.sailings.orEmpty().map { evaluate(it, inputs.now, plan) }
    // The engine's row words for this day's board, with the main screen's plan and location for its own pair
    // (else the typed plan, no location): one per sailing still in port.
    val words =
        board
            ?.let { computeAnswer(it, inputs.now, plan, inputs.deviceZone, inputs.clock, here = here, lang = inputs.lang).rows }
            .orEmpty()
            .associateBy { it.sailingId }
    // Like the main list: a boat stays listed until it has really left (a fresh delay keeps it).
    val links = board?.let { connectionsOn(inputs, route, it, date) }.orEmpty()
    // The boat you're on first, when it is on this date's board.
    val departed =
        onBoard
            ?.takeIf { (_, r) ->
                board?.sailings?.any { it.id == r.sailingId } == true
            }?.let { departedRowUi(it, date, inputs, links[it.second.sailingId]) }
    val inPort = evaluated.mapNotNull { e -> words[e.sailing.id]?.let { Listed(e, it, links[e.sailing.id]) } }
    val lot =
        lotRows(
            inputs,
            route.from,
            plan,
            inPort.map { l ->
                l.sailing.scheduled.takeIf { l.words.kind.canShow }
            },
        )
    val rows =
        listOfNotNull(departed) +
            board
                ?.let { b ->
                    inPort.mapIndexed { i, l ->
                        val full = lot?.divider?.takeIf { it.first == i }?.second
                        row(l.copy(parking = lot?.rows?.get(i), lotFull = full), b, date, inputs)
                    }
                }.orEmpty()
    // The engine's one line for a date with nothing to list, from the pair's own status:
    // `No boats today`, `No boats on Sat`, `No verified timetable for tomorrow yet`.
    val message = dateLine(date, board?.dates?.firstOrNull { it.date == date }?.status ?: DateStatus.Unknown, today, inputs.lang)
    val upcoming = rows.isNotEmpty()
    return TimetableSection(
        date,
        sectionHeader(date, today, inputs.words, inputs.lang),
        message,
        rows,
        upcoming,
        allDeparted =
            evaluated.isNotEmpty() && rows.isEmpty(),
        demoParking = lot?.demo == true,
        howFull = busyNote(date, inputs.lang).takeIf { rows.any { it.busy != null } },
        demoBusy = inputs.busy?.synthetic == true,
    )
}

/** When a row next changes: a catchable leave-by passes, a listed boat leaves, or the boat you're on arrives. */
private fun nextRowChange(
    inputs: UiInputs,
    fromId: String,
    toId: String,
    plan: Plan,
    dates: List<String>,
): Instant? =
    dates
        .flatMap { d ->
            inputs.snapshot
                .dayBoard(fromId, toId, d, inputs.now)
                ?.sailings
                .orEmpty()
        }.map { evaluate(it, inputs.now, plan) }
        // A row changes when its deadline passes, when it leaves, and when its fresh estimate expires (`· est.` goes).
        .flatMap { listOfNotNull(it.leaveBy.plusMillis(1), it.retainUntil, estimateExpiry(it.sailing, inputs.now)) }
        .filter { it > inputs.now }
        .minOrNull()

/** The boats the main screen's panel can show, when it shows [route] itself; null on another trip. */
private fun MainUiState?.showableOn(route: BrowseRoute): Set<String>? =
    this?.takeIf { it.route?.from?.id == route.from && it.route.to.id == route.to }?.showable

/** The main screen's own trip shows what its panel can. A tap on another trip's boat goes to that trip. */
private fun TimetableRowUi.canShow(showable: Set<String>?): Boolean = showable?.contains(sailingId) ?: (state == RowState.Catchable)

/** The credit for the delays and cancellations [route]'s rows show, or null on a board without them. */
private fun realtimeCredit(
    inputs: UiInputs,
    route: BrowseRoute,
    today: String,
): FootnoteLink? {
    val board = inputs.snapshot.dayBoard(route.from, route.to, today, inputs.now) ?: return null
    return realtimeSegment(board, inputs.lang)?.let { footnoteLinks(listOf(it)).firstOrNull() }
}

/**
 * The full timetable: one section per cached, verified service date from today
 * on. Yesterday's service date is included only while one of its boats (past
 * midnight) is still in port.
 *
 * Opened on the pair the main screen shows ([main]), its rows are worked out
 * with that screen's plan (a pace from here included) and its location, so a
 * row reads as it does there (`5:26  leave now · might make it`, never `past
 * leave time` beside it), as Apple's timetable lists the main screen's own
 * state. Another pair gets the typed plan and no location.
 */
fun timetableUiState(
    inputs: UiInputs,
    fromId: String,
    toId: String,
    focusDate: String?,
    main: MainUiState? = null,
): TimetableUiState {
    val snapshot = inputs.snapshot
    val basis = rowBasis(inputs, fromId, toId, main)
    val plan = basis.plan
    val today = snapshot.today(inputs.now)
    val route = BrowseRoute(fromId, toId)
    val dates = snapshot.browsableDates(inputs.now)
    val onBoard = boatYoureOn(inputs, route, dates.filter { it >= addDays(today, -1) && it <= today })
    val listed =
        dates
            .map { section(inputs, route, basis, it, today, onBoard) }
            .filter { (it.date >= today || it.hasUpcoming) && !it.allDeparted }
    // Nothing verified for today (an expired or unverified timetable) still gets
    // its one honest line, and the list says where the saved days stop.
    val sections =
        buildList {
            if (today !in dates) add(section(inputs, route, basis, today, today))
            addAll(listed)
            val after = dates.lastOrNull()?.let { addDays(it, 1) }
            if (after != null && after > today) add(section(inputs, route, basis, after, today))
        }.distinctBy { it.date }
            .sortedBy { it.date }
    val from = snapshot.terminal(fromId)
    val to = snapshot.terminal(toId)
    val focus = focusDate?.takeIf { d -> sections.any { it.date == d } } ?: sections.firstOrNull { it.date >= today }?.date ?: today
    val advisory = advisoryPick(snapshot, inputs.advisories, route, inputs.now, inputs.clock, inputs.words, inputs.lang)
    val showable = main.showableOn(route)
    return TimetableUiState(
        fromName = from?.name.orEmpty(),
        toName = to?.name.orEmpty(),
        subtitle = "${from?.shortName.orEmpty()} → ${to?.shortName.orEmpty()}",
        sections = sections.map { s -> s.copy(rows = s.rows.map { it.copy(shows = it.canShow(showable)) }) },
        focusDate = focus,
        plan = plan,
        demo = snapshot.synthetic,
        nextChange =
            listOfNotNull(
                nextRowChange(
                    inputs,
                    fromId,
                    toId,
                    plan,
                    dates.filter {
                        it >= addDays(today, -1) && it <= addDays(today, 1)
                    },
                ),
                nextMidnight(inputs.now, snapshot.timeZone),
                onBoard?.let { (b, r) ->
                    b.sailings
                        .firstOrNull { it.id == r.sailingId }
                        ?.scheduledArrival
                        ?.let(::parseInstant)
                },
                advisory.nextChange,
            ).filter { it > inputs.now }
                .minOrNull(),
        advisory = advisory.ui,
        realtimeCredit = realtimeCredit(inputs, route, today),
        connectionsNote = connectionsNote(inputs.lang).takeIf { sections.any { s -> s.rows.any { it.connection != null } } },
    )
}
