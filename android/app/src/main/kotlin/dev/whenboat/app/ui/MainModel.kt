package dev.whenboat.app.ui

import dev.whenboat.app.Variant
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.here.HereRoute
import dev.whenboat.app.here.HereTravel
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.reminders.NoticeKind
import dev.whenboat.app.reminders.ReminderNotice
import dev.whenboat.app.settings.shownGettingThere
import dev.whenboat.app.settings.typedTime
import dev.whenboat.core.engine.Answer
import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.ArrivalCell
import dev.whenboat.core.engine.BROWSING_CAPTION
import dev.whenboat.core.engine.BoatLabel
import dev.whenboat.core.engine.BusyRow
import dev.whenboat.core.engine.BusyText
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.DateWindow
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.Here
import dev.whenboat.core.engine.Noun
import dev.whenboat.core.engine.PaceEstimate
import dev.whenboat.core.engine.ParkingText
import dev.whenboat.core.engine.PlaceLeg
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.RailCaption
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.RowKind
import dev.whenboat.core.engine.RowStatus
import dev.whenboat.core.engine.Spoken
import dev.whenboat.core.engine.TableCells
import dev.whenboat.core.engine.Track
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.TripEstimate
import dev.whenboat.core.engine.VehicleForm
import dev.whenboat.core.engine.alternativeLabel
import dev.whenboat.core.engine.arriveByLabel
import dev.whenboat.core.engine.buoyCaptionWidest
import dev.whenboat.core.engine.clockTime
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.continuum
import dev.whenboat.core.engine.countdownLayout
import dev.whenboat.core.engine.dayVehicle
import dev.whenboat.core.engine.evaluate
import dev.whenboat.core.engine.footnoteLine
import dev.whenboat.core.engine.fullTime
import dev.whenboat.core.engine.localDate
import dev.whenboat.core.engine.nextTextChange
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.rowDay
import dev.whenboat.core.engine.tableCells
import dev.whenboat.core.engine.tableDay
import dev.whenboat.core.engine.tr
import dev.whenboat.core.engine.track
import dev.whenboat.core.engine.vehicle
import dev.whenboat.core.engine.wayBack
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.Sailing
import java.time.Duration
import java.time.Instant

/** The design shows up to three upcoming boats under the answer panel. */
private const val UPCOMING_ROWS = 3

/** `12` + `min`: one number with its unit. */
data class Quantity(
    val number: String,
    val unit: String,
)

/**
 * The engine's `Leave here in 12 min` laid out as the design's three levels: the
 * lead `Leave here in`, then the huge number with its unit. Joining [lead] and the
 * quantities with single spaces gives back the engine's headline exactly.
 */
data class Countdown(
    val lead: String,
    val quantities: List<Quantity>,
) {
    val text: String get() = (listOf(lead) + quantities.map { "${it.number} ${it.unit}" }).joinToString(" ")
}

/**
 * Splits a countdown headline (`Leave here in 12 min`, `Leave here in 1 hr 15 min`,
 * `Leave here in 2 hr`) for layout. Anything else (`Leave now`, `Leave at 6:50`,
 * `No more boats today`) is null and renders as one headline line; so is
 * `Departs in 32 min` unless it is the whole answer ([departs]).
 */
fun countdown(
    headline: String,
    lang: String = ENGLISH,
    departs: Boolean = false,
): Countdown? {
    // :core countdownLayout reads the split from the catalog's own templates, so
    // `Sal de aquí en 12 min` splits too and `12 分鐘後從這裡出發` (number first) stays one line.
    val parts = countdownLayout(headline, lang, departs) ?: return null
    return Countdown(parts.lead, parts.figures.map { Quantity(it.number, it.unit) }).takeIf { it.text == headline }
}

data class RowUi(
    val sailingId: String,
    val departs: String,
    /**
     * `tomorrow`, `Sun`, `Mon Dec 14` (:core rowDay, pinned by the labels
     * fixtures) when the boat departs on another terminal-local day than
     * today; null for today. A time with no day label never describes another
     * day's boat.
     */
    val day: String? = null,
    /** `leave 5:00`, or the state in words: `past leave time`, `cancelled`, `skips this stop`, … */
    val leave: String,
    val selected: Boolean,
    /** `5:00 PM` when a reminder is armed for this sailing. */
    val reminderAt: String?,
    val spokenDeparture: String,
    val state: RowState = RowState.Catchable,
    /** How that reminder can actually arrive (only meaningful with [reminderAt]). */
    val reminderDelivery: ReminderDelivery = ReminderDelivery.OnTime,
    /**
     * `arrives 5:45` (:core arrivalLabel via RowStatus.arrival), shown after
     * [leave] with ` · `; null on a row the rider can't take, and in
     * Woodstock. Its heard form is already part of [spokenDeparture].
     */
    val arrival: String? = null,
    /** A tap shows this boat in the panel ([MainUiState.showable]); a tap on any other row does nothing. */
    val shows: Boolean = false,
    /** The row in the table's columns, and the day over it (`Today`, `Tomorrow`, `Mon Dec 14`). */
    val cells: TableCells,
    val tableDay: String,
    /** The boat likely to run it; its heard form is part of [spokenDeparture]. */
    val boat: BoatLabel? = null,
    /** The gate it leaves from, `Gate G`; part of [spokenDeparture]. */
    val gate: String? = null,
    /** `est. 5:30`, under the departure ([UiInputs.estimate]); its heard form is part of [spokenDeparture]. */
    val estimate: String? = null,
    /** How full the boat usually is; heard after [spokenDeparture]. */
    val busy: BusyRow? = null,
) {
    /** `reminder set for 5:00 PM`, `… for about 5:00 PM`, or that it can't sound; null without a reminder. */
    val spokenReminder: String? get() = reminderAt?.let { spokenReminder(it, reminderDelivery) }
}

/** How an armed reminder can actually be delivered. */
enum class ReminderDelivery {
    /** Exact alarm on an enabled channel. */
    OnTime,

    /** Android only accepted an inexact alarm. */
    About,

    /** Notifications (or this alert's channel) are off: it can't be heard. */
    NotificationsOff,

    /** Battery use is restricted: Android holds the alarm until the app is opened, so it can't sound on time. */
    Restricted,
}

data class NoticeUi(
    val key: String,
    /** Removed: the engine's message. Moved: the engine's confirmation (`Boat horn set for 4:57 PM`). */
    val message: String,
    /** (sailing id, `Use the 6:05 PM ferry`): the engine's alternativeLabel, relative to now. */
    val alternatives: List<Pair<String, String>>,
    val kind: NoticeKind = NoticeKind.Removed,
    /** Moved: the engine's summary (`San Francisco → … · alert at 4:57 PM`). */
    val detail: String? = null,
    /** Moved: `4:57 PM`, and how the moved alert can actually arrive. */
    val at: String? = null,
    val delivery: ReminderDelivery = ReminderDelivery.OnTime,
)

data class MainUiState(
    val hasData: Boolean,
    val demo: Boolean,
    val fromName: String = "",
    val toName: String = "",
    val caption: String = BROWSING_CAPTION,
    val answer: Answer? = null,
    /**
     * The next boat's answer: [answer], unless the rider picked another boat.
     * Trip memory, the timetable's centring and Woodstock's Lock Screen
     * countdown read it, so looking at a later boat changes none of them.
     */
    val nextAnswer: Answer? = answer,
    /**
     * `Show 5:20 ferry`, from a picked boat to the one the answer would choose: the time's boat with a time set, else
     * [nextAnswer]'s. Null when there is no other boat to leave for.
     */
    val back: Spoken? = null,
    /** The sailings a tap shows in the panel: every catchable one, the one already there included. */
    val showable: Set<String> = emptySet(),
    /** The answer's headline split into lead + number + unit, or null for a one-line headline. */
    val countdown: Countdown? = null,
    /** `5:00 PM` when a reminder is armed for the answer's sailing. */
    val reminderAt: String? = null,
    val reminderDelivery: ReminderDelivery = ReminderDelivery.OnTime,
    /**
     * The boat likely to run the panel's ferry, a tap from Live boats; null when none is known.
     * Flow: docs/flows/likely-boat.md#name-it-on-the-answer
     */
    val boat: BoatLabel? = null,
    /** Changes only when the answer switches to a different sailing (drives the cross-fade). */
    val answerKey: String = "none",
    val spoken: String = "",
    /**
     * The answer panel's TalkBack label: the engine's track.panelSpoken, which
     * is [spoken] with `The 5:20 PM ferry is likely boarding` before the zone
     * note while a boat is likely boarding (motion spec §4.6), else [spoken].
     */
    val panelSpoken: String = spoken,
    /** [panelSpoken] where the panel comes before the route: with the soonest arrival when a time can't be met. */
    val panelFirstSpoken: String = panelSpoken,
    /** The panel's rail: every boat on the timetable in the window, the buoy, the captions (null: the v3 static foot). */
    val track: TrackUi? = null,
    val rows: List<RowUi> = emptyList(),
    /**
     * The boat you're on (:core Answer.departed): one quiet row above [rows],
     * `5:20  departed · arrives 5:45`, until its timetable arrival. Plain text
     * (no reminder); null when there is none, and always in Woodstock.
     */
    val departed: RowUi? = null,
    val footnote: String = "",
    /** The footnote as TalkBack reads it: the engine's spoken forms (`Walk 15 minutes, plus 5 minutes' margin. …`). */
    val footnoteSpoken: String = "",
    /** Footnote segments that are links: `© OpenStreetMap contributors` → its copyright page. */
    val footnoteLinks: List<FootnoteLink> = emptyList(),
    val notices: List<NoticeUi> = emptyList(),
    /** The advisory banner above the answer panel (never part of the answer). */
    val advisory: AdvisoryUi? = null,
    val hasCommute: Boolean = false,
    val browsingAwayFromCommute: Boolean = false,
    val route: RouteContext? = null,
    val board: DepartureBoard? = null,
    /** The single instant the visible text can next change (local midnight at the latest). */
    val nextChange: Instant? = null,
    /** With `Estimate from my location` on: the route's location side (what a fix is looked up for). */
    val hereRoute: HereRoute? = null,
    /** The `here` the answer was computed with (in memory only), for the reminder sheet's default. */
    val here: Here? = null,
    /** The commute model (docs/domain/commute-model.md): the route is a trip the engine chose, not a commute. */
    val tripModel: Boolean = false,
    /** The engine's caption as heard (`Near you`), or null. */
    val spokenCaption: String? = null,
    /** `Not your trip? Tap to change.`: until the rider's first pick or the third visit. */
    val hint: Boolean = false,
    /**
     * The `Getting there` row under the route (docs/design/mode-picker.md):
     * shown exactly when Settings shows `Getting there` (location in use,
     * precise), else null. The choice the answer uses: `Custom time`
     * for a FROM the rider reaches their own way, else the setting.
     */
    val gettingThere: GettingThere? = null,
    /**
     * Location could be on and isn't: the `Getting there` row shows with only
     * `Custom time` usable, beside `Turn on location`.
     * Flow: docs/flows/time-to-terminal.md#invite-the-rider-to-turn-location-on
     */
    val locationOff: Boolean = false,
    /** FROM's typed time (`Time to …`), null when it has none of its own: the row's `Custom time` asks for one. */
    val fromMinutes: Int? = null,
    /** The rider's own minutes from the saved place they leave from, in use or not; null when they gave none. */
    val placeMinutes: Int? = null,
    /** The estimate from here a look may remember (hi and floor minutes and a mode: never where). */
    val est: TripEstimate? = null,
    /** The band the pace footer in Settings shows (`From here now: 21 min → 17 min.`). */
    val paceEffect: PaceEstimate? = null,
    /** The journey line above FROM and FROM's spoken value (commute-model.md "The journey line"); null: today's route. */
    val journey: JourneyUi? = null,
    /**
     * The directions button for FROM (docs/design/directions.md): at the end
     * of the journey line, or next to FROM's name without one. Null when the
     * travel table has no point for FROM: no button.
     */
    val directions: DirectionsUi? = null,
    /** The parking line under the answer, for a rider who drives to FROM (docs/flows/parking.md). */
    val parking: ParkingText? = null,
    /** How full the panel's boat usually is (docs/flows/how-full.md). */
    val busy: BusyText? = null,
    /** The panel's boat on this route: another one closes what was opened for it. */
    val ferry: String = "",
    /** Both ends of the trip (docs/design/arrive-by.md); null: this route has neither. */
    val ends: MainEnds? = null,
    /** The plan a leave alert starts from: [route]'s, or the rider's minutes behind an answer that shows no time. */
    val leavePlan: Plan? = route?.plan,
    /** The minutes learned from the rider's trips from TO, for `Your usual time` after the ferry. */
    val usualAfter: Int? = null,
    /** `Arrive by 9:00`, with the day when it isn't today. */
    val arriveBy: Spoken? = null,
    /** The rows' third column says when the rider is there, not when the boat arrives. */
    val there: Boolean = false,
) {
    /**
     * The plan the answer leaves by for (from, to) while this shows that pair, for the reminder sheet: null with no
     * time to the terminal, so the sheet starts from the default minutes, never from none.
     */
    fun planShown(
        from: String,
        to: String,
    ): Plan? = leavePlan?.takeIf { !it.untimed && route?.from?.id == from && route.to.id == to }

    /** The rider leaves (from, to) from a place they set or says nothing: where they are now isn't about that trip. */
    fun startsElsewhere(
        from: String,
        to: String,
    ): Boolean = ends?.from?.followsRider == false && route?.from?.id == from && route.to.id == to

    /** From a saved place. */
    fun leavesFromPlace(
        from: String,
        to: String,
    ): Boolean = ends?.from is FromEnd.Place && startsElsewhere(from, to)

    /** The answer starts from where the rider is, not from a saved place or a cleared start. */
    val startsHere: Boolean get() = ends?.from?.followsRider != false

    /** Both ends' sheets have nothing to show: this trip has neither end. */
    val noEnds: Boolean get() = hasData && ends == null
}

/**
 * The app's row styling for the engine's row status (`:core` RowStatus.kind).
 * Location's `leave now · might make it` and `can't walk there in time` are
 * past their leave time too.
 */
private fun RowKind.state(): RowState =
    when (this) {
        // No time to the terminal: a boat the rider can still choose, shown with its arrival instead of a leave time.
        RowKind.Leave, RowKind.NoLeaveTime -> RowState.Catchable

        RowKind.PastLeaveTime, RowKind.MightMakeIt, RowKind.CantMakeIt -> RowState.PastLeaveTime

        RowKind.Cancelled -> RowState.Cancelled

        RowKind.SkipsStop -> RowState.SkipsStop

        RowKind.NoBoarding -> RowState.NoBoarding

        RowKind.NoDropOff -> RowState.NoDropOff

        RowKind.Suspended -> RowState.Suspended

        // The boat you're on (Answer.departed, never in Answer.rows): quiet like past leave time, never a button.
        RowKind.Departed -> RowState.PastLeaveTime
    }

/** [row] in the timetable's columns. */
internal fun UiInputs.cells(
    row: RowStatus,
    sailing: Sailing,
    timeZone: String,
): TableCells = tableCells(row.copy(arrival = row.arrival.takeIf { arrivals }), sailing, now, timeZone, clock, lang)

/**
 * The boat you're on, from :core Answer.departed: its departure time, the
 * engine's `departed` and its arrival, heard `5:20 PM ferry, departed,
 * arrives at 5:45 PM`. Never a button: it has no leave-by or reminder.
 */
internal fun departedRow(
    board: DepartureBoard,
    answer: Answer,
    inputs: UiInputs,
): RowUi? {
    val row = answer.departed?.takeIf { inputs.arrivals }
    val sailing = row?.let { r -> board.sailings.firstOrNull { it.id == r.sailingId } } ?: return null
    val scheduled = parseInstant(sailing.scheduledDeparture)
    val day = rowDay(scheduled, inputs.now, board.timeZone, inputs.lang)
    val boat = inputs.boat(sailing)
    val estimate = inputs.estimate(sailing)
    return RowUi(
        sailingId = row.sailingId,
        departs = clockTime(scheduled, board.timeZone, inputs.clock),
        day = day,
        leave = row.text,
        selected = false,
        reminderAt = null,
        spokenDeparture =
            inputs.spokenRow(spokenSailing(scheduled, day, inputs, board.timeZone), row, estimate, boat),
        state = row.kind.state(),
        arrival = row.arrival,
        cells = inputs.cells(row, sailing, board.timeZone),
        tableDay = tableDay(scheduled, inputs.now, board.timeZone, inputs.lang),
        boat = boat,
        estimate = estimate?.text,
        busy = inputs.busy(sailing, board.from.id, board.to.id)?.row,
    )
}

/**
 * Whether a tap shows a boat in the panel: any the rider can still catch, the
 * one already there included, and one past its leave time that is still in
 * port, unless it can't be reached.
 * Flow: docs/flows/answer.md#tap-a-row
 */
internal val RowKind.canShow: Boolean
    get() = this == RowKind.Leave || this == RowKind.NoLeaveTime || this == RowKind.MightMakeIt || this == RowKind.PastLeaveTime

/**
 * The boat the panel says when to leave for, or counts to at the terminal or
 * with no time to it: its row is the highlighted one. Null while the panel
 * says anything else (`No more boats today`, `Suspended`), whatever boat comes next.
 */
internal val Answer.leavingFor: String?
    get() = primary?.sailingId?.takeIf { state == AnswerState.Leave || state == AnswerState.LeaveNow || state == AnswerState.Untimed }

/** The sailings a tap shows in the panel. */
internal val Answer.showable: Set<String>
    get() = rows.filter { it.kind.canShow }.map { it.sailingId }.toSet()

/**
 * Up to three sailings still in port, in timetable order (as on Apple): the one
 * whose leave time just passed stays on top as `past leave time` while it
 * hasn't left, so the "Past your usual leave time" note has its row, and a
 * cancelled or skipped boat shows the word. The words, as shown and heard, are
 * the engine's row status ([Answer.rows]); this adds the time, day and reminder.
 * Flow: docs/flows/answer.md#list-the-rows
 */
internal fun rows(
    board: DepartureBoard,
    answer: Answer,
    inputs: UiInputs,
    there: ThereRows? = null,
): List<RowUi> {
    val tz = board.timeZone
    val clock = inputs.clock
    val now = inputs.now
    val armed = inputs.reminders.associateBy { it.sailingId }
    val sailings = board.sailings.associateBy { it.id }
    val leavingFor = answer.leavingFor
    val showable = answer.showable
    return (if (there == null) answer.rows.take(UPCOMING_ROWS) else there.around(answer.rows, answer.primary?.sailingId))
        .mapNotNull { listed ->
            val sailing = sailings[listed.sailingId] ?: return@mapNotNull null
            val gets = there?.get(listed.sailingId)
            val row =
                listed.withoutArrivalWords(inputs.arrivals).let { r ->
                    gets?.let { r.copy(arrival = "${it.time}$DOT_SEPARATOR${it.diff}", arrivalSpoken = it.spoken) } ?: r
                }
            val scheduled = parseInstant(sailing.scheduledDeparture)
            val reminder = armed[row.sailingId]
            // :core rowDay: the day it departs when that isn't today (`tomorrow`, `Mon`), null for today.
            val day = rowDay(scheduled, now, tz, inputs.lang)
            val boat = inputs.boat(sailing)
            val gate = inputs.gate(sailing, row.kind.state())
            val estimate = inputs.estimate(sailing)
            RowUi(
                sailingId = row.sailingId,
                departs = clockTime(scheduled, tz, clock),
                day = day,
                leave = row.text,
                selected = row.sailingId == leavingFor,
                reminderAt = reminder?.let { fullTime(Instant.ofEpochMilli(it.fireAt), tz, clock, inputs.lang) },
                spokenDeparture = inputs.spokenRow(spokenSailing(scheduled, day, inputs, tz), row, estimate, boat, gate),
                state = row.kind.state(),
                shows = row.sailingId in showable,
                reminderDelivery =
                    reminder?.let { reminderDelivery(it, inputs.silencedSounds, inputs.backgroundRestricted) } ?: ReminderDelivery.OnTime,
                arrival = row.arrival?.takeIf { inputs.arrivals },
                cells = inputs.cells(row, sailing, tz).let { c -> gets?.let { c.copy(arrives = ArrivalCell(it.time, it.diff)) } ?: c },
                tableDay = tableDay(scheduled, now, tz, inputs.lang),
                boat = boat,
                gate = gate,
                estimate = estimate?.text,
                busy = inputs.busy(sailing, board.from.id, board.to.id)?.row,
            )
        }
}

/** No leave time: the status is the arrival, which a product without arrivals (Woodstock) leaves out. */
internal fun RowStatus.withoutArrivalWords(arrivals: Boolean): RowStatus =
    if (kind == RowKind.NoLeaveTime && !arrivals) copy(text = "", spoken = "") else this

/**
 * A row's sailing for TalkBack: `5:20 PM ferry`, then its day when that isn't
 * today (` tomorrow`, ` on Sun`, as alternativeLabel words it). Another
 * language takes the engine's own words for the sailing and its day
 * (`ferry.time`, `ferry.dayTomorrow`, `ferry.dayOn`).
 */
fun spokenSailing(
    time: String,
    departs: String,
    today: String,
    day: String?,
    lang: String = ENGLISH,
): String =
    when {
        lang == ENGLISH -> "$time ferry${spokenDay(day)}"
        day == null -> vehicle(lang, Noun.FERRY, VehicleForm.TIME, time)
        else -> dayVehicle(Noun.FERRY, time, departs, today, lang)
    }

/** [spokenSailing] for a main-screen row, whose [day] is :core rowDay's (null for today). */
private fun spokenSailing(
    scheduled: Instant,
    day: String?,
    inputs: UiInputs,
    timeZone: String,
): String =
    spokenSailing(
        fullTime(scheduled, timeZone, inputs.clock, inputs.lang),
        localDate(scheduled, timeZone),
        localDate(inputs.now, timeZone),
        day,
        inputs.lang,
    )

/** The day after `5:20 PM ferry` for TalkBack, worded as alternativeLabel does: ` tomorrow`, ` on Sun`. */
fun spokenDay(day: String?): String =
    when (day) {
        null -> ""
        "tomorrow" -> " tomorrow"
        else -> " on $day"
    }

/**
 * Whether an armed reminder can be heard ([silenced]: notifications off, or
 * its channel blocked) and whether Android accepted it as exact. Every place
 * that says "Reminder set" uses this, so none of them promises more than the
 * phone will do.
 */
fun reminderDelivery(
    r: ArmedReminder,
    silenced: Set<ReminderSound>,
    restricted: Boolean = false,
): ReminderDelivery =
    when {
        r.sound in silenced -> ReminderDelivery.NotificationsOff
        restricted -> ReminderDelivery.Restricted
        !r.exact -> ReminderDelivery.About
        else -> ReminderDelivery.OnTime
    }

/** A row's armed reminder as TalkBack reads it, after the departure and leave time. */
fun spokenReminder(
    at: String,
    delivery: ReminderDelivery,
    words: ChromeWords = ChromeWords.English,
): String =
    withTimeArticle(
        words.lang,
        when (delivery) {
            ReminderDelivery.OnTime -> words.reminderOnTime
            ReminderDelivery.About -> words.reminderAbout
            ReminderDelivery.NotificationsOff -> words.reminderNotificationsOff
            ReminderDelivery.Restricted -> words.reminderRestricted
        }.format(at),
        at,
    )

/**
 * Notices about reminders: removed ones with the alternatives the rider may
 * pick (named by the engine's alternativeLabel, relative to now; one that has
 * left, or no longer runs, isn't offered), and an alert a fresh earlier
 * estimate moved earlier (shown only while that reminder is still waiting to
 * sound).
 */
fun noticeUi(
    notices: List<ReminderNotice>,
    reminders: List<ArmedReminder>,
    snapshot: TimetableSnapshot,
    now: Instant,
    clock: ClockFormat,
    silenced: Set<ReminderSound> = emptySet(),
    restricted: Boolean = false,
    lang: String = ENGLISH,
): List<NoticeUi> =
    notices.mapNotNull { n ->
        when (n.kind) {
            NoticeKind.Moved -> {
                val r = reminders.firstOrNull { it.key == n.key } ?: return@mapNotNull null
                NoticeUi(
                    n.key,
                    n.message,
                    emptyList(),
                    NoticeKind.Moved,
                    n.detail,
                    fullTime(Instant.ofEpochMilli(r.fireAt), r.timeZone, clock, lang),
                    reminderDelivery(r, silenced, restricted),
                )
            }

            NoticeKind.Removed -> {
                val alts =
                    n.alternatives.mapNotNull { id ->
                        val date = id.split(":").getOrNull(1)
                        val s =
                            date
                                ?.let {
                                    snapshot.board(
                                        n.fromId,
                                        n.toId,
                                        DateWindow(it, 1),
                                        now,
                                    )
                                }?.sailings
                                ?.firstOrNull { it.id == id }
                                ?.takeIf { it.canStillLeave(now) }
                        s?.let { id to alternativeLabel(parseInstant(it.scheduledDeparture), now, snapshot.timeZone, clock, lang) }
                    }
                NoticeUi(n.key, n.message, alts)
            }
        }
    }

/** Whether a boat runs and has yet to leave, by a fresh earlier estimate or else the timetable. */
private fun Sailing.canStillLeave(now: Instant): Boolean =
    evaluate(this, now, Plan(accessMinutes = 0, marginMinutes = 0)).let { it.usable && it.effectiveDeparture > now }

/**
 * The earliest instant the screen can change without new data. nextTextChange
 * already includes the next terminal-local midnight and every instant a fresh
 * estimate on the board expires (an expiring earlier estimate can bring a boat
 * back); the track steps on the headline's minute grid and changes when a boat
 * reaches the pier, starts boarding or departs ([trackChange]); the commute's
 * direction and the banner change at their own instants.
 */
private fun nextChange(
    answer: Answer,
    trackChange: Instant?,
    route: RouteContext,
    advisory: AdvisoryPick,
    now: Instant,
    arrivals: List<Instant> = emptyList(),
): Instant? =
    (
        arrivals +
            listOfNotNull(
                nextTextChange(answer, now),
                trackChange,
                route.choice?.nextAutoChange,
                route.choice?.overrideExpiresAt,
                advisory.nextChange,
            )
    ).filter { it > now }
        .minOrNull()

/**
 * When the boat-you're-on row can change: the shown one reaches its timetable
 * arrival, or a boat leaves port and becomes it (`retainUntil`). Empty without
 * arrivals (Woodstock).
 */
private fun departedChanges(
    board: DepartureBoard,
    answer: Answer,
    plan: Plan,
    inputs: UiInputs,
): List<Instant> {
    if (!inputs.arrivals) return emptyList()
    val arrival =
        answer.departed?.let { d ->
            board.sailings
                .firstOrNull { it.id == d.sailingId }
                ?.scheduledArrival
                ?.let(::parseInstant)
        }
    return listOfNotNull(arrival) + board.sailings.map { evaluate(it, inputs.now, plan).retainUntil }
}

/** The rail's words name the route's vehicle: Woodstock's shuttle, else the ferry. */
private fun railNoun(): Noun = if (Variant.current == Variant.Woodstock) Noun.SHUTTLE else Noun.FERRY

/** Widest time the lane is sized for (the engine's captionWidest uses the same). */
private const val WIDEST_TIME = "12:58"

/**
 * What the answer would be in each mode the main screen's `Getting there` row
 * offers (docs/design/mode-picker.md), on the same pair: the rail's W comes
 * from the slowest of them, so a mode switch never rescales it, and the lane
 * is sized for every one of their buoy captions (track-continuum.md §3.1, §5).
 * Empty when the row isn't shown (location off or not precise, browsing, a
 * commute-era route) and in Woodstock: the plan's own then.
 */
private class Offered(
    val answer: Answer,
    val routed: Routed,
    val here: Here?,
    /** This way's `T_eff` for the window ([effectiveMinutes]). */
    val minutes: Int,
)

private fun offered(
    inputs: UiInputs,
    browse: BrowseRoute?,
    shown: RouteContext,
    /** The boat the panel shows in place of the next one. */
    boat: String?,
): List<Offered> {
    if (shown.trip == null || !inputs.trips.locationOn || Variant.current == Variant.Woodstock) return emptyList()
    return GettingThere.entries.mapNotNull { g ->
        val alt = inputs.copy(settings = inputs.settings.choosingGettingThere(g, shown.from.id))
        val r = routed(alt, browse)?.takeIf { it.route.from.id == shown.from.id && it.route.to.id == shown.to.id }
        r?.let {
            val here = it.travel?.second?.here
            val plan = it.route.plan
            val a =
                computeAnswer(it.board, inputs.now, plan, inputs.deviceZone, inputs.clock, here = here, lang = inputs.lang, picked = boat)
            Offered(a, it, here, effectiveMinutes(a, plan, inputs.now))
        }
    }
}

/** `T_eff` for [answer]: its boat's leave-by to its effective departure, else the plan's own. */
private fun effectiveMinutes(
    answer: Answer,
    plan: Plan,
    now: Instant,
): Int {
    val p = answer.primary ?: return plan.accessMinutes + plan.marginMinutes
    val departs = evaluate(p.sailing, now, plan).effectiveDeparture
    return -Math.floorDiv(-Duration.between(p.leaveBy, departs).toMillis(), MINUTE_MS).toInt()
}

private const val MINUTE_MS = 60_000L

/**
 * The panel's rail (docs/design/track-continuum.md): the same answer, board,
 * plan and location state, so the rail never disagrees with the words. The
 * engine's older track still gives the panel's spoken summary and the
 * resting `Likely boarding` label. Valid until the earlier of the text's and
 * the rail's next change.
 */
@Suppress("LongParameterList") // The shown answer and route, and every mode the row offers.
private fun trackUi(
    answer: Answer,
    board: DepartureBoard,
    route: RouteContext,
    inputs: UiInputs,
    here: Here?,
    modes: List<Offered>,
    /** From a saved place: its longest way, in place of [modes]. */
    slowestThere: Int?,
): Pair<TrackUi, Track> {
    val now = inputs.now
    val boats = track(answer, board, route.plan, now, inputs.clock, here, inputs.lang)
    val noun = railNoun()
    val slowest = modes.maxOfOrNull { it.minutes } ?: slowestThere
    val rail = continuum(answer, board, route.plan, now, inputs.clock, here, inputs.lang, noun, slowest)
    // Every buoy caption this plan can show (so a line window or a two-digit estimate never grows the lane on a
    // minute step), and the buoy's caption in every offered mode (the shown one's with no row), with the widest time.
    val buoyTitle = tr(inputs.lang, "track.buoy.title", "time" to WIDEST_TIME)
    val buoys =
        if (modes.isEmpty()) {
            listOf(rail)
        } else {
            modes.map { m ->
                continuum(m.answer, m.routed.board, m.routed.route.plan, now, inputs.clock, m.here, inputs.lang, noun, slowest)
            }
        }.mapNotNull { r -> r.marks.firstOrNull { it.id == BUOY_SPOT }?.let { RailCaption(buoyTitle, it.status) } }
    val typed = inputs.settings.typedTime(route.from.id)?.typedMinutes
    val ui =
        TrackUi(
            rail = rail,
            boarding = boats.boarding,
            railKey = "${route.from.id}|${route.to.id}|${rail.windowMinutes}|${route.plan.marginMinutes}|$typed",
            at = now,
            validUntil = listOfNotNull(nextTextChange(answer, now), boats.nextChange, rail.nextChange).filter { it > now }.minOrNull(),
            laneCaptions = rail.captionWidest + buoyCaptionWidest(route.plan, inputs.lang) + buoys,
        )
    return ui to boats
}

/** The route, its board, and with the commute model the in-memory state's travel for it. */
private class Routed(
    val route: RouteContext,
    /** The plan at the usual time, with nothing from where the rider is. */
    val usual: Plan,
    val board: DepartureBoard,
    val travel: Pair<HereRoute?, HereTravel?>?,
)

private fun routed(
    inputs: UiInputs,
    browse: BrowseRoute?,
): Routed? {
    val resolved = resolveRoute(inputs.snapshot, inputs.settings, browse, inputs.now, inputs.driver, inputs.trips)
    val board = resolved?.let { inputs.snapshot.mainBoard(it.from.id, it.to.id, inputs.now) }
    if (resolved == null || board == null) return null
    // The commute model: the in-memory state's paced plan replaces the usual time's (this screen only).
    val travel = if (resolved.trip != null) tripTravel(inputs, resolved, board) else null
    val paced = travel?.second?.takeUnless { resolved.plan.untimed }
    val route =
        paced
            ?.let { resolved.copy(plan = resolved.plan.copy(paced = it.paced, tooFar = it.tooFar, unplaced = it.unplaced)) }
            ?: resolved
    return Routed(route, resolved.plan, board, travel)
}

@Suppress("CyclomaticComplexMethod", "LongMethod") // One state, field by field; each `?.` is a field that may be absent.
fun mainUiState(
    inputs: UiInputs,
    browse: BrowseRoute?,
): MainUiState {
    val snapshot = inputs.snapshot
    val now = inputs.now
    val routed =
        routed(inputs, browse)
            ?: return MainUiState(hasData = false, demo = snapshot.synthetic, hasCommute = inputs.settings.commutes.isNotEmpty())
    val board = routed.board
    val travel = routed.travel
    val set = inputs.ends?.takeIf { routed.route.trip != null }?.on(routed.route)
    val from = set?.let { inputs.fromEnd(it, routed.route.from.id) }
    val route = from?.let { routed.route.copy(plan = leavingPlan(it, routed.route.plan)) } ?: routed.route
    // From a saved place, or with nothing set, nothing from where the rider is now is about this trip.
    val followsRider = from?.followsRider != false
    // Location only with the switch on (and only on this screen): otherwise here = null, the typed answer.
    val located = if (travel != null) travel.first to travel.second?.here else hereOf(inputs, route, board)
    val here = located.second.takeIf { followsRider }
    val nextAnswer =
        computeAnswer(board, now, route.plan, inputs.deviceZone, inputs.clock, here = here, lang = inputs.lang)
    val both = if (set != null && from != null) endsAnswer(inputs, set, from, route, board, here) else null
    val arrive = both?.ends?.arrive
    // The rider's pick, or a sounded alert's boat, until it leaves or can't be reached; otherwise the next boat's answer.
    val answer =
        both?.answer ?: inputs
            .panelBoat(route)
            ?.let { computeAnswer(board, now, route.plan, inputs.deviceZone, inputs.clock, here = here, lang = inputs.lang, picked = it) }
            ?: nextAnswer
    val boat = if (arrive == null) inputs.panelBoat(route) else answer.primary?.sailingId
    // The ways the row offers from here say nothing about a trip that starts elsewhere.
    val ways = if (followsRider) offered(inputs, browse, route, boat) else emptyList()
    val placeMinutes = (from as? FromEnd.Place)?.let { set.ends.ownMinutes(it.place.id, route.from.id, PlaceLeg.To) }
    val slowest =
        (from as? FromEnd.Place)?.slowest(route.from.id, set.tableAt(route.from.id), inputs.settings.pace, placeMinutes)
    val (trackUi, boats) = trackUi(answer, board, route, inputs, here, ways, slowest?.let { it + routed.usual.marginMinutes })
    val journey = travel?.takeIf { followsRider }?.let { journeyUi(inputs, route, answer, it.first, it.second) }
    val there = ThereRows.of(arrive, answer)
    val footnote = answer.footnoteWith(both?.ends, inputs.lang)
    val armedForAnswer = answer.primary?.let { p -> inputs.reminders.firstOrNull { it.sailingId == p.sailingId } }
    // The parking line is for a rider who drives, from the place they chose too.
    val parking = parkingLine(inputs.leavingFrom(from, route.from.id), route, answer)
    val back =
        wayBack(answer, both?.ends?.untapped ?: nextAnswer, now, inputs.clock, inputs.lang)
            .takeIf { both?.ends?.picked ?: answer.picked }
    val advisory =
        advisoryPick(snapshot, inputs.advisories, BrowseRoute(route.from.id, route.to.id), now, inputs.clock, inputs.words, inputs.lang)
    return MainUiState(
        hasData = true,
        demo = snapshot.synthetic,
        fromName = route.from.name,
        toName = route.to.name,
        caption = caption(route, inputs.clock, board.timeZone, inputs.lang),
        answer = answer,
        nextAnswer = nextAnswer,
        back = back,
        showable = answer.showable,
        countdown = countdown(answer.text.headline, inputs.lang, departs = answer.state == AnswerState.Untimed),
        reminderAt =
            armedForAnswer?.let {
                fullTime(Instant.ofEpochMilli(it.fireAt), board.timeZone, inputs.clock, inputs.lang)
            },
        reminderDelivery =
            armedForAnswer?.let { reminderDelivery(it, inputs.silencedSounds, inputs.backgroundRestricted) } ?: ReminderDelivery.OnTime,
        boat = answer.primary?.let { inputs.boat(it.sailing) },
        answerKey = listOfNotNull(answer.state, answer.primary?.sailingId, arrive?.problem?.title?.text).joinToString("|"),
        spoken = answer.spoken,
        panelSpoken = arrive?.spokenAround(boats.panelSpoken, inputs.lang) ?: boats.panelSpoken,
        panelFirstSpoken = arrive?.spokenAround(boats.panelSpoken, inputs.lang, soonest = true) ?: boats.panelSpoken,
        track = trackUi,
        rows = rows(board, answer, inputs, there),
        // With a time the list starts one boat before the answer's.
        departed = departedRow(board, answer, inputs).takeIf { there == null },
        footnote = footnoteLine(footnote, operatorFootnote(snapshot, board, answer, now, inputs.lang)),
        footnoteSpoken = footnoteSpoken(footnote, operatorFootnote(snapshot, board, answer, now, inputs.lang), inputs.lang),
        footnoteLinks = footnoteLinks(footnote),
        notices =
            noticeUi(
                inputs.notices,
                inputs.reminders,
                snapshot,
                now,
                inputs.clock,
                inputs.silencedSounds,
                inputs.backgroundRestricted,
                inputs.lang,
            ),
        advisory = advisory.ui,
        hasCommute = inputs.settings.commutes.isNotEmpty(),
        browsingAwayFromCommute = browse != null && inputs.settings.commutes.isNotEmpty(),
        route = route,
        board = board,
        nextChange =
            nextChange(
                answer,
                listOfNotNull(boats.nextChange, trackUi.rail.nextChange).minOrNull(),
                route,
                advisory,
                now,
                departedChanges(board, answer, route.plan, inputs) +
                    listOfNotNull(
                        journey?.takeIf { it.line != null }?.until,
                        nextTextChange(nextAnswer, now).takeIf { answer.picked || !followsRider },
                        both?.ends?.let { nextTextChange(it.untapped, now) },
                        both?.ends?.time?.at,
                        parking?.nextChange,
                    ),
            ),
        hereRoute = located.first,
        here = here,
        tripModel = route.trip != null,
        spokenCaption = route.tripChoice?.spokenCaption,
        hint = route.trip != null && inputs.trips.hint,
        // With location off no way of getting there has an estimate: only a time of the rider's own is in use.
        gettingThere =
            if (inputs.trips.locationOff) {
                GettingThere.Other.takeIf { inputs.settings.typedTime(route.from.id)?.typedMinutes != null }
            } else {
                route.trip?.setting?.takeIf { inputs.trips.locationOn }
            },
        locationOff = route.trip != null && inputs.trips.locationOff,
        fromMinutes = inputs.settings.typedTime(route.from.id)?.typedMinutes,
        placeMinutes = placeMinutes,
        est = travel?.second?.est,
        paceEffect = travel?.second?.effect,
        journey = journey,
        parking = parking,
        ferry = listOfNotNull(route.from.id, route.to.id, answer.primary?.sailingId).joinToString("|"),
        busy = answer.primary?.let { inputs.busy(it.sailing, route.from.id, route.to.id) },
        // The way of getting to FROM as the mode row shows it (its own, else the default; `other` where the rider
        // reaches it their own way), as every platform reads it for directions.
        directions =
            ((from as? FromEnd.Place)?.mode ?: inputs.settings.shownGettingThere(route.from.id)).wire.let { way ->
                // A fresh fix with no estimate in the rider's way (too far, across the water): no button.
                if (journey?.hidesDirections(way) == true) {
                    null
                } else {
                    directionsUi(inputs.driver, route.from.id, route.from.name, way, inputs.lang)
                }
            },
        ends = both?.ends,
        usualAfter = set?.let { inputs.learnedMinutes(route.to.id) },
        arriveBy = both?.ends?.time?.let { arriveByLabel(it.at, now, board.timeZone, inputs.clock, inputs.lang) },
        // With no minutes from a place, or no start at all, the usual ones: nothing from where the rider is.
        leavePlan = route.plan.takeUnless { it.untimed } ?: if (followsRider) routed.route.plan else routed.usual,
        there = there != null,
    )
}
