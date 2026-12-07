package dev.whenboat.app.ui

import dev.whenboat.core.engine.CONNECTIONS_NOTE
import dev.whenboat.core.engine.ConnectionKind
import dev.whenboat.core.engine.ConnectionRow
import dev.whenboat.core.engine.EstimateKind
import dev.whenboat.core.engine.Evaluated
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.RowStatus
import dev.whenboat.core.engine.absoluteDate
import dev.whenboat.core.engine.addDays
import dev.whenboat.core.engine.arrivalLabel
import dev.whenboat.core.engine.connections
import dev.whenboat.core.engine.dateLine
import dev.whenboat.core.engine.dayLabel
import dev.whenboat.core.engine.departedRow
import dev.whenboat.core.engine.estimateExpiry
import dev.whenboat.core.engine.evaluate
import dev.whenboat.core.engine.fullTime
import dev.whenboat.core.engine.localDate
import dev.whenboat.core.engine.nextMidnight
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.DateStatus
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.SailingStatus
import dev.whenboat.core.model.StopAccess
import java.time.Instant

/** Row states from docs/design/components.md. Status is always a word, never colour alone. */
enum class RowState {
    Catchable,
    PastLeaveTime,
    Cancelled,
    SkipsStop,
    NoBoarding,
    NoDropOff,
}

data class TimetableRowUi(
    val sailingId: String,
    val date: String,
    val departs: String,
    /** The day (`tomorrow`, `Sun`) of a boat that departs after midnight, on another day than its section's date. */
    val day: String? = null,
    /** `leave 5:00 PM`, `past leave time`, `cancelled`, `skips this stop`, `no boarding here`, `no drop-off at …`, `departed`. */
    val middle: String,
    val state: RowState,
    /** `5:00 PM` when a reminder is armed for this sailing. */
    val reminderAt: String?,
    /** Opens the reminder sheet: catchable sailings and armed ones. */
    val enabled: Boolean,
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
    /** `:core CONNECTIONS_NOTE`, once at the top of the list, when any listed row has a connection. */
    val connectionsNote: String? = null,
)

/** `Today`, `Tomorrow`, `Yesterday`, or null for other dates. */
fun relativeDay(
    date: String,
    today: String,
): String? =
    when (date) {
        today -> "Today"
        addDays(today, 1) -> "Tomorrow"
        addDays(today, -1) -> "Yesterday"
        else -> null
    }

/** `Today · Mon Dec 7` or `Wed Dec 9`; shown uppercase as a section header. */
fun sectionHeader(
    date: String,
    today: String,
): String = relativeDay(date, today)?.let { "$it · ${absoluteDate(date)}" } ?: absoluteDate(date)

/** The row state of an evaluated sailing (still in port: the caller drops departed ones). */
internal fun rowState(
    e: Evaluated,
    now: Instant,
): RowState {
    val s = e.sailing
    return when {
        s.status == SailingStatus.Cancelled -> RowState.Cancelled
        s.status == SailingStatus.Skipped -> RowState.SkipsStop
        s.boarding == StopAccess.None -> RowState.NoBoarding
        s.alighting == StopAccess.None -> RowState.NoDropOff
        !e.usable || e.leaveBy < now -> RowState.PastLeaveTime
        else -> RowState.Catchable
    }
}

/** `5:00 PM` and how it will arrive, when a reminder is armed for this sailing. */
private fun armedFor(
    e: Evaluated,
    inputs: UiInputs,
    time: (Instant) -> String,
): Pair<String?, ReminderDelivery> {
    val reminder = inputs.reminders.firstOrNull { it.sailingId == e.sailing.id } ?: return null to ReminderDelivery.OnTime
    return time(Instant.ofEpochMilli(reminder.fireAt)) to reminderDelivery(reminder, inputs.silencedSounds, inputs.backgroundRestricted)
}

/** The timetable arrival (commute-model.md section 4), from the engine verbatim; never on Woodstock's rows. */
private fun arrivalOn(
    e: Evaluated,
    board: DepartureBoard,
    inputs: UiInputs,
) = arrivalLabel(e.sailing, inputs.now, board.timeZone, inputs.clock).takeIf { inputs.arrivals }

private fun row(
    e: Evaluated,
    board: DepartureBoard,
    date: String,
    inputs: UiInputs,
    link: ConnectionRow?,
): TimetableRowUi {
    // The full day mixes morning and evening, so times carry the day period here.
    val t = { at: Instant -> fullTime(at, board.timeZone, inputs.clock) }
    val st = rowState(e, inputs.now)
    val predicted = e.predicted
    val estimate = if (e.estimate == EstimateKind.Fresh && predicted != null && predicted != e.scheduled) " · est. ${t(predicted)}" else ""
    val middle =
        when (st) {
            RowState.Catchable -> "leave ${t(e.leaveBy)}$estimate"
            RowState.PastLeaveTime -> "past leave time"
            RowState.Cancelled -> "cancelled"
            RowState.SkipsStop -> "skips this stop"
            RowState.NoBoarding -> "no boarding here"
            RowState.NoDropOff -> "no drop-off at ${board.to.shortName}"
        }
    val (reminderAt, delivery) = armedFor(e, inputs, t)
    // A boat past midnight departs on another day than its section's date: it says which (`tomorrow`, `Wed`).
    val departs = localDate(e.scheduled, board.timeZone)
    val day = if (departs == date) null else dayLabel(departs, localDate(inputs.now, board.timeZone))
    val arrival = arrivalOn(e, board, inputs)
    val said =
        listOfNotNull(
            "${t(e.scheduled)} ferry${spokenDay(day)}",
            if (st == RowState.Catchable) "leave by ${t(e.leaveBy)}${estimate.replace(" · est.", ", estimated")}" else middle,
            arrival?.spoken,
        ).joinToString(", ")
    val spoken = rowSpoken(said, link?.spoken, reminderAt?.let { spokenReminder(it, delivery) })
    return TimetableRowUi(
        sailingId = e.sailing.id,
        date = date,
        departs = t(e.scheduled),
        day = day,
        middle = middle,
        state = st,
        reminderAt = reminderAt,
        enabled = st == RowState.Catchable || reminderAt != null,
        spoken = spoken,
        reminderDelivery = delivery,
        connection = link?.label,
        connectionPlaces = link?.connections.orEmpty().mapNotNull { inputs.snapshot.terminal(it.terminal)?.shortName },
        arrival = arrival?.text,
    )
}

/**
 * The boat you're on (:core departedRow) as the first row of its date: the
 * engine's `departed` and its arrival, quiet like `past leave time`, never a
 * button (no leave-by, no reminder), heard `5:20 PM ferry, departed, arrives
 * at 5:45 PM`. The same row Apple's and the web's timetables show
 * (commute-model.md "The boat you're on").
 */
private fun departedRowUi(
    onBoard: OnBoard,
    date: String,
    inputs: UiInputs,
): TimetableRowUi {
    val (board, row) = onBoard
    val sailing = board.sailings.first { it.id == row.sailingId }
    val scheduled = parseInstant(sailing.scheduledDeparture)
    val t = { at: Instant -> fullTime(at, board.timeZone, inputs.clock) }
    val departs = localDate(scheduled, board.timeZone)
    val day = if (departs == date) null else dayLabel(departs, localDate(inputs.now, board.timeZone))
    return TimetableRowUi(
        sailingId = row.sailingId,
        date = date,
        departs = t(scheduled),
        day = day,
        middle = row.text,
        state = RowState.PastLeaveTime,
        reminderAt = null,
        enabled = false,
        spoken = listOfNotNull("${t(scheduled)} ferry${spokenDay(day)}", row.spoken, row.arrivalSpoken).joinToString(", "),
        arrival = row.arrival,
    )
}

/** The boat you're on and the day board it is on. */
private typealias OnBoard = Pair<DepartureBoard, RowStatus>

/**
 * The boat you're on across the listed dates (a boat past midnight is on
 * yesterday's day board): :core departedRow on each, the latest by departure,
 * then id. Null without one, and in Woodstock (no arrivals).
 */
private fun boatYoureOn(
    inputs: UiInputs,
    route: BrowseRoute,
    dates: List<String>,
): OnBoard? {
    if (!inputs.arrivals) return null
    return dates
        .mapNotNull { d -> inputs.snapshot.dayBoard(route.from, route.to, d, inputs.now) }
        .mapNotNull { b -> departedRow(b, inputs.now, inputs.clock)?.let { b to it } }
        .maxWithOrNull(compareBy<OnBoard>({ it.second.leaveBy }, { it.second.sailingId }))
}

/**
 * The row's one TalkBack line. A connection is heard after the time and status
 * and before the reminder (connections.md, Screen readers): `7:42 AM ferry,
 * leave by 7:32 AM. For the 8:00 AM ferry to San Francisco … Reminder set for
 * 7:32 AM.` Without one the row reads as it always has.
 */
private fun rowSpoken(
    said: String,
    connection: String?,
    reminder: String?,
): String =
    if (connection == null) {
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
    val rule = snapshot.connectionRules.firstOrNull { it.shown.from == route.from && it.shown.to == route.to } ?: return emptyMap()
    val ferries =
        rule.ferryTerminals.mapNotNull { t ->
            when (rule.kind) {
                ConnectionKind.ToFerry -> snapshot.dayBoard(rule.hub, t, date, inputs.now)
                ConnectionKind.FromFerry -> snapshot.dayBoard(t, rule.hub, date, inputs.now)
            }
        }
    return connections(shown, ferries, rule, inputs.clock).filter { it.label != null }.associateBy { it.sailingId }
}

private fun section(
    inputs: UiInputs,
    route: BrowseRoute,
    plan: Plan,
    date: String,
    today: String,
    onBoard: OnBoard? = null,
): TimetableSection {
    val board = inputs.snapshot.dayBoard(route.from, route.to, date, inputs.now)
    val evaluated = board?.sailings.orEmpty().map { evaluate(it, inputs.now, plan) }
    // Like the main list: a boat stays listed until it has really left (a fresh delay keeps it).
    val links = board?.let { connectionsOn(inputs, route, it, date) }.orEmpty()
    // The boat you're on first, when it is on this date's board.
    val departed =
        onBoard
            ?.takeIf { (_, r) ->
                board?.sailings?.any { it.id == r.sailingId } == true
            }?.let { departedRowUi(it, date, inputs) }
    val rows =
        listOfNotNull(departed) +
            board
                ?.let { b -> evaluated.filter { it.retainUntil > inputs.now }.map { row(it, b, date, inputs, links[it.sailing.id]) } }
                .orEmpty()
    // The engine's one line for a date with nothing to list, from the pair's own status:
    // `No boats today`, `No boats on Sat`, `No verified timetable for tomorrow yet`.
    val message = dateLine(date, board?.dates?.firstOrNull { it.date == date }?.status ?: DateStatus.Unknown, today)
    val upcoming = rows.isNotEmpty()
    return TimetableSection(
        date,
        sectionHeader(date, today),
        message,
        rows,
        upcoming,
        allDeparted =
            evaluated.isNotEmpty() && rows.isEmpty(),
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

/**
 * The full timetable: one section per cached, verified service date from today
 * on. Yesterday's service date is included only while one of its boats (past
 * midnight) is still in port.
 */
fun timetableUiState(
    inputs: UiInputs,
    fromId: String,
    toId: String,
    focusDate: String?,
): TimetableUiState {
    val snapshot = inputs.snapshot
    val plan = planFor(inputs.settings, fromId, toId).first
    val today = snapshot.today(inputs.now)
    val route = BrowseRoute(fromId, toId)
    val dates = snapshot.browsableDates(inputs.now)
    val onBoard = boatYoureOn(inputs, route, dates.filter { it >= addDays(today, -1) && it <= today })
    val listed =
        dates
            .map { section(inputs, route, plan, it, today, onBoard) }
            .filter { (it.date >= today || it.hasUpcoming) && !it.allDeparted }
    // Nothing verified for today (an expired or unverified timetable) still gets
    // its one honest line, and the list says where the saved days stop.
    val sections =
        buildList {
            if (today !in dates) add(section(inputs, route, plan, today, today))
            addAll(listed)
            val after = dates.lastOrNull()?.let { addDays(it, 1) }
            if (after != null && after > today) add(section(inputs, route, plan, after, today))
        }.distinctBy { it.date }
            .sortedBy { it.date }
    val from = snapshot.terminal(fromId)
    val to = snapshot.terminal(toId)
    val focus = focusDate?.takeIf { d -> sections.any { it.date == d } } ?: sections.firstOrNull { it.date >= today }?.date ?: today
    val advisory = advisoryPick(snapshot, inputs.advisories, route, inputs.now, inputs.clock)
    return TimetableUiState(
        fromName = from?.name.orEmpty(),
        toName = to?.name.orEmpty(),
        subtitle = "${from?.shortName.orEmpty()} → ${to?.shortName.orEmpty()}",
        sections = sections,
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
        connectionsNote = CONNECTIONS_NOTE.takeIf { sections.any { s -> s.rows.any { it.connection != null } } },
    )
}
