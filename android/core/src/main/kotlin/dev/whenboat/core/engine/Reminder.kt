// "Catch this boat" planning and reconciling. Pure; pinned by
// service/fixtures/reminders/cases.json (`cases`, `reconcile`).
package dev.whenboat.core.engine

import dev.whenboat.core.model.DateStatus
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.Sailing
import dev.whenboat.core.model.SailingStatus
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.time.Instant

@Serializable
enum class ReminderSound {
    @SerialName("horn")
    Horn,

    @SerialName("quiet")
    Quiet,
}

enum class ReminderResult { Armed, TooLate, Cancelled, UnknownSailing }

data class ReminderText(
    val title: String? = null,
    val body: String? = null,
    val confirmation: String? = null,
    val summary: String? = null,
    val message: String? = null,
)

data class ReminderPlan(
    val result: ReminderResult,
    val key: String,
    val fireAt: Instant?,
    val alternatives: List<String>,
    val text: ReminderText,
    /** How long before the leave time [fireAt] is: [REMINDER_LEAD_MINUTES], or 0 at the leave time. */
    val leadMinutes: Int = 0,
)

/** What the rider asked for: this sailing, with these minutes, with this sound. */
data class ReminderRequest(
    val sailingId: String,
    val plan: Plan,
    val sound: ReminderSound,
)

/** An alert sounds this long before the leave time, so the rider still has time to get going. */
const val REMINDER_LEAD_MINUTES = 5

/** Up to this many later catchable sailings are offered when a reminder can't be armed. */
private const val MAX_ALTERNATIVES = 2

fun reminderKey(
    region: String,
    serviceDate: String,
    tripId: String,
    originId: String,
) = "$region|$serviceDate|$tripId|$originId"

/** A sailing as a reminder or a reminder sheet last saw it. */
data class SeenSailing(
    val sailingId: String,
    /** Null when it isn't known. */
    val serviceDate: String?,
    /** The timetable departure; null when no board has listed the sailing. */
    val scheduledDeparture: Instant?,
)

/** Up to [MAX_ALTERNATIVES] sailings the rider can still catch that depart after [seen]; none when its departure isn't known. */
fun alternativesAfter(
    board: DepartureBoard,
    now: Instant,
    plan: Plan,
    seen: SeenSailing,
): List<Evaluated> {
    val after = seen.scheduledDeparture ?: return emptyList()
    return catchable(board, now, plan)
        .filter { it.sailing.id != seen.sailingId && it.scheduled > after }
        .take(MAX_ALTERNATIVES)
}

/** What a reminder sheet says about its boat when the board doesn't list it, and the sailings it offers instead. */
data class UnlistedSailing(
    val message: String,
    val alternatives: List<Evaluated>,
)

/**
 * The words and offers of an open sheet whose boat, [seen], isn't on [board] ([sameSailing] finds none).
 * It is gone only on a date the board verifies. On any other date it may still run: the sheet says that
 * day's timetable is missing, and offers nothing in its place. Pinned by
 * service/fixtures/reminders/cases.json `sheetSailing`.
 * Flow: docs/flows/reminder.md#find-the-same-sailing
 */
fun unlistedSailing(
    board: DepartureBoard,
    now: Instant,
    plan: Plan,
    seen: SeenSailing,
    lang: String = ENGLISH,
): UnlistedSailing {
    val date = seen.serviceDate
    val status = board.dates.firstOrNull { it.date == date }?.status ?: DateStatus.NotCovered
    return if (date == null || status == DateStatus.Service || status == DateStatus.NoService) {
        UnlistedSailing(tr(lang, "reminder.gone"), alternativesAfter(board, now, plan, seen))
    } else {
        UnlistedSailing(dateLine(date, status, localDate(now, board.timeZone), lang).orEmpty(), emptyList())
    }
}

/** Flow: docs/flows/reminder.md#plan-the-alert */
fun planReminder(
    board: DepartureBoard,
    request: ReminderRequest,
    now: Instant,
    clock: ClockFormat,
    lang: String = ENGLISH,
): ReminderPlan {
    val tz = board.timeZone
    val s =
        board.sailings.firstOrNull { it.id == request.sailingId }
            ?: return ReminderPlan(
                ReminderResult.UnknownSailing,
                key = "",
                fireAt = null,
                alternatives = emptyList(),
                text = ReminderText(message = tr(lang, "reminder.gone")),
            )
    val key = reminderKey(board.region, s.serviceDate, s.tripId, board.from.id)
    val e = evaluate(s, now, request.plan)
    val alternatives =
        alternativesAfter(board, now, request.plan, SeenSailing(s.id, s.serviceDate, e.scheduled)).map { it.sailing.id }
    val dep = fullTime(e.scheduled, tz, clock, lang)
    // An alert that would already be due sounds at the leave time instead.
    val early = e.leaveBy.minusSeconds(REMINDER_LEAD_MINUTES * SECONDS_PER_MINUTE)
    val lead = if (early > now) REMINDER_LEAD_MINUTES else 0
    val fireAt = if (lead > 0) early else e.leaveBy
    return when {
        s.status != SailingStatus.Scheduled -> {
            ReminderPlan(ReminderResult.Cancelled, key, fireAt = null, alternatives, ReminderText(message = cancelledMessage(dep, lang)))
        }

        e.leaveBy <= now -> {
            ReminderPlan(ReminderResult.TooLate, key, e.leaveBy, alternatives, ReminderText(message = tr(lang, "reminder.leaveNow")))
        }

        else -> {
            ReminderPlan(
                result = ReminderResult.Armed,
                key = key,
                fireAt = fireAt,
                alternatives = emptyList(),
                text = armedText(board, e, request.plan, request.sound, AlertWhen(e.leaveBy, fireAt, lead > 0), clock, lang),
                leadMinutes = lead,
            )
        }
    }
}

private fun cancelledMessage(
    departure: String,
    lang: String,
) = tr(lang, "reminder.cancelled", "time" to departure)

/**
 * An armed reminder's line in the apps' Settings (`reminder.line`):
 * `San Francisco → Alameda Seaplane, 5:20 PM ferry · alert 5:00 PM`
 * (Spanish `…, inicio de viaje a la 1:00 p. m. · alerta a las 12:40 p. m.`).
 * Both times carry their day period on a 12-hour clock (TypeScript's `reminderLine`).
 */
@Suppress("LongParameterList") // The route, both instants, the zone, clock and language.
fun reminderLine(
    from: String,
    to: String,
    departure: Instant,
    fireAt: Instant,
    timeZone: String,
    clock: ClockFormat,
    lang: String = ENGLISH,
): String =
    tr(
        lang,
        "reminder.line",
        "from" to from,
        "to" to to,
        "time" to fullTime(departure, timeZone, clock, lang),
        "alert" to fullTime(fireAt, timeZone, clock, lang),
    )

/** When an alert sounds, for which leave time, and whether that is still ahead as it shows ([soon]). */
private data class AlertWhen(
    val leaveBy: Instant,
    val fireAt: Instant,
    val soon: Boolean,
)

/** `Get ready to leave for the ferry` while the leave time is ahead, else `Time to leave for the ferry`. */
private fun alertTitle(
    soon: Boolean,
    lang: String,
) = tr(lang, if (soon) "reminder.soonTitle" else "reminder.title")

/** Title, body, confirmation and summary of an alert for [e]: `Leave by 5:00 PM …` while that is ahead, else `Leave now …`. */
@Suppress("LongParameterList") // The alert's sailing, minutes, sound, instants, clock and language.
private fun armedText(
    board: DepartureBoard,
    e: Evaluated,
    plan: Plan,
    sound: ReminderSound,
    at: AlertWhen,
    clock: ClockFormat,
    lang: String,
): ReminderText {
    val tz = board.timeZone
    val dep = fullTime(e.scheduled, tz, clock, lang)
    val fire = fullTime(at.fireAt, tz, clock, lang)
    val route = mapOf("from" to board.from.shortName, "to" to board.to.shortName, "time" to dep)
    val body =
        if (at.soon) {
            trMap(lang, "reminder.soonBody", route + ("leave" to fullTime(at.leaveBy, tz, clock, lang)))
        } else {
            trMap(lang, "reminder.body", route)
        }
    return ReminderText(
        title = alertTitle(at.soon, lang),
        // Flow: docs/flows/suspensions.md#say-it-in-the-reminder
        body = if (e.sailing.suspension != null) tr(lang, "reminder.mayNotRun", "body" to body) else body,
        confirmation = tr(lang, if (sound == ReminderSound.Horn) "reminder.hornSet" else "reminder.quietSet", "time" to fire),
        summary =
            trMap(
                lang,
                "reminder.summary",
                route + mapOf("access" to plan.accessMinutes, "margin" to plan.marginMinutes, "alert" to fire),
            ),
    )
}

// ---- Reconcile: new data for an armed reminder --------------------------------

/** A reminder as it was armed: its dated sailing, its alert instant and the rider's saved minutes and sound. */
data class SavedReminder(
    val key: String,
    val sailingId: String,
    val serviceDate: String,
    val tripId: String,
    val fromId: String,
    val toId: String,
    /** The timetable departure saved when it was armed. */
    val scheduledDeparture: Instant,
    /** The alert instant saved so far (it only ever moves earlier). */
    val fireAt: Instant,
    val accessMinutes: Int,
    val marginMinutes: Int,
    val sound: ReminderSound,
    /** How long before the leave time [fireAt] is; 0 for a reminder saved before the lead existed. */
    val leadMinutes: Int = 0,
) {
    val plan: Plan get() = Plan(accessMinutes, marginMinutes)

    val seen: SeenSailing get() = SeenSailing(sailingId, serviceDate, scheduledDeparture)

    /** The leave time the saved alert is for. */
    val leaveBy: Instant get() = fireAt.plusSeconds(leadMinutes * SECONDS_PER_MINUTE)
}

enum class ReconcileKind {
    /** Nothing changes: no alert, no re-arm, no confirmation. */
    Keep,

    /** Replace the OS request with the earlier [Reconciled.fireAt]; show the confirmation once the OS accepted it. */
    MoveEarlier,

    /** Deliver the alert once, now ([Reconciled.fireAt] is now). */
    FireNow,

    /** End it and tell the rider ([ReconcileText.message]), offering the alternatives. */
    Remove,

    /** The boat has left: end it silently, never `Leave now`. */
    Departed,
}

data class ReconcileText(
    val title: String? = null,
    val body: String? = null,
    val confirmation: String? = null,
    val summary: String? = null,
    val message: String? = null,
    /** `Use the 6:05 PM ferry`, one per alternative, in order. */
    val alternatives: List<String> = emptyList(),
)

/**
 * The same sailing under a new trip id (a new timetable version renamed it):
 * the reminder now carries these. Re-keying is silent: no message, no new
 * alert; an OS request identified by the old key is replaced by an identical
 * one under [key] at the same alert instant.
 */
data class Rekey(
    val tripId: String,
    val sailingId: String,
    val key: String,
)

data class Reconciled(
    val action: ReconcileKind,
    /** The alert instant after reconciling; null once removed or ended. */
    val fireAt: Instant?,
    /** Sailing ids the rider may pick instead (only on [ReconcileKind.Remove]). */
    val alternatives: List<String>,
    val text: ReconcileText,
    /** Non-null when the board lists the reminder's sailing only under a new trip id. */
    val rekey: Rekey? = null,
)

/**
 * Brings one armed reminder in line with a board built from new data for its
 * pair (docs/domain/leave-time.md, "Reconcile"), with the reminder's saved
 * minutes and sound. Pure. Before the rules, a sailing the board no longer
 * lists by trip id (on a date it verifies) is found by its service date and
 * scheduled departure: exactly one match re-keys the reminder ([Reconciled.rekey])
 * and the rules run on it; none or several run without a sailing. The first
 * matching rule wins: departed, keep while the board doesn't verify the date,
 * remove when the sailing is gone or cancelled (or skips the stop), fire now
 * when the alert is due under the new leave time but still ahead, move
 * earlier, otherwise keep. Never later, never twice. Pinned by
 * service/fixtures/reminders/cases.json `reconcile`.
 * Flow: docs/flows/reminder.md#reconcile-with-new-data
 */
fun reconcile(
    reminder: SavedReminder,
    board: DepartureBoard?,
    now: Instant,
    clock: ClockFormat,
    lang: String = ENGLISH,
): Reconciled {
    val sailing = board?.let { sameSailing(it, reminder.seen) }
    val renamed = sailing?.takeIf { it.id != reminder.sailingId }
    val rekey =
        if (board != null && renamed != null) {
            Rekey(renamed.tripId, renamed.id, reminderKey(board.region, renamed.serviceDate, renamed.tripId, board.from.id))
        } else {
            null
        }
    val subject = rekey?.let { reminder.copy(key = it.key, sailingId = it.sailingId, tripId = it.tripId) } ?: reminder
    return rules(subject, board, sailing?.let { evaluate(it, now, reminder.plan) }, now, clock, lang).copy(rekey = rekey)
}

/**
 * [seen] on [board]: by its id, else, on a date the board verifies, the one
 * sailing with its service date and scheduled departure. Null for none or several.
 * Flow: docs/flows/reminder.md#find-the-same-sailing
 */
fun sameSailing(
    board: DepartureBoard,
    seen: SeenSailing,
): Sailing? {
    val status = board.dates.firstOrNull { it.date == seen.serviceDate }?.status
    val verified = status == DateStatus.Service || status == DateStatus.NoService
    return board.sailings.firstOrNull { it.id == seen.sailingId }
        ?: board.sailings
            .filter { it.serviceDate == seen.serviceDate && parseInstant(it.scheduledDeparture) == seen.scheduledDeparture }
            .singleOrNull()
            ?.takeIf { verified }
}

/** Flow: docs/flows/reminder.md#reconcile-with-new-data */
@Suppress("LongParameterList") // The reminder, the data, the instant, the clock and the language.
private fun rules(
    reminder: SavedReminder,
    board: DepartureBoard?,
    e: Evaluated?,
    now: Instant,
    clock: ClockFormat,
    lang: String,
): Reconciled {
    val status = board?.dates?.firstOrNull { it.date == reminder.serviceDate }?.status
    return when {
        // 1. The boat has left (a fresh earlier estimate counts; the saved time when it isn't listed).
        now >= (e?.effectiveDeparture ?: reminder.scheduledDeparture) -> {
            Reconciled(ReconcileKind.Departed, fireAt = null, emptyList(), ReconcileText())
        }

        // 2. Missing data is never a cancellation.
        board == null || (status != DateStatus.Service && status != DateStatus.NoService) -> {
            keep(reminder)
        }

        // 3–4. Gone from a timetable that verifies its date, cancelled, or skips the stop.
        e == null || e.sailing.status != SailingStatus.Scheduled -> {
            removal(reminder, board, e, now, clock, lang)
        }

        else -> {
            deadline(reminder, board, e, now, clock, lang)
        }
    }
}

// ---- Delivery: the OS hands over a due alert ------------------------------------

enum class DeliverKind {
    /** Show the alert's title and body, stamped with the delivery instant. */
    Show,

    /** The boat has left: show nothing and end the reminder, however late the OS was. */
    Drop,

    /** Gone, cancelled or skips the stop: reconcile's removal message and alternatives, never the alert. */
    Remove,
}

data class Delivery(
    val action: DeliverKind,
    /** Sailing ids the rider may pick instead (only on [DeliverKind.Remove]). */
    val alternatives: List<String>,
    /**
     * [DeliverKind.Show]: the title, and the body when the board lists the
     * sailing (otherwise the body saved when it was armed). [DeliverKind.Remove]:
     * the message and alternatives.
     */
    val text: ReconcileText,
    val rekey: Rekey? = null,
)

/**
 * What to do when the OS delivers an armed alert (docs/domain/leave-time.md,
 * "Delivery"): [reconcile] at the delivery instant, with the newest board for
 * the reminder's pair (or none). Departed drops it silently, a removal shows
 * the removal and never the alert, anything else shows the alert. Pinned by
 * service/fixtures/reminders/cases.json `deliver`.
 * Flow: docs/flows/reminder.md#check-again-when-its-due
 */
fun deliver(
    reminder: SavedReminder,
    board: DepartureBoard?,
    now: Instant,
    clock: ClockFormat,
    lang: String = ENGLISH,
): Delivery {
    val r = reconcile(reminder, board, now, clock, lang)
    return when (r.action) {
        ReconcileKind.Departed -> {
            Delivery(DeliverKind.Drop, emptyList(), ReconcileText(), r.rekey)
        }

        ReconcileKind.Remove -> {
            Delivery(DeliverKind.Remove, r.alternatives, r.text, r.rekey)
        }

        else -> {
            val id = r.rekey?.sailingId ?: reminder.sailingId
            val e = board?.sailings?.firstOrNull { it.id == id }?.let { evaluate(it, now, reminder.plan) }
            // The words follow the leave time at this instant; one that moved earlier never goes back.
            val leaveBy = e?.let { minOf(it.leaveBy, reminder.leaveBy) } ?: reminder.leaveBy
            val soon = reminder.leadMinutes > 0 && leaveBy > now
            val at = AlertWhen(leaveBy, now, soon)
            val text = e?.let { armedText(board, it, reminder.plan, reminder.sound, at, clock, lang) }
            Delivery(DeliverKind.Show, emptyList(), ReconcileText(title = alertTitle(soon, lang), body = text?.body), r.rekey)
        }
    }
}

private fun keep(reminder: SavedReminder) = Reconciled(ReconcileKind.Keep, reminder.fireAt, emptyList(), ReconcileText())

/** Removed: the reason, and up to two catchable sailings departing after it, named by [alternativeLabel]. */
@Suppress("LongParameterList") // The reminder, the data, the instant, the clock and the language.
private fun removal(
    reminder: SavedReminder,
    board: DepartureBoard,
    e: Evaluated?,
    now: Instant,
    clock: ClockFormat,
    lang: String,
): Reconciled {
    val message =
        if (e == null) tr(lang, "reminder.gone") else cancelledMessage(fullTime(e.scheduled, board.timeZone, clock, lang), lang)
    val options = alternativesAfter(board, now, reminder.plan, reminder.seen)
    return Reconciled(
        ReconcileKind.Remove,
        fireAt = null,
        options.map { it.sailing.id },
        ReconcileText(message = message, alternatives = options.map { alternativeLabel(it.scheduled, now, board.timeZone, clock, lang) }),
    )
}

/**
 * Whether a removal's message still shows. It names a time and no day, so it ends with the day its boat
 * departs, and from the boat's timetable [departure] it stays only while it [offers] a boat still to leave.
 * Pinned by service/fixtures/reminders/cases.json `removalNotice`.
 * Flow: docs/flows/reminder.md#reconcile-with-new-data
 */
fun removalHolds(
    departure: Instant,
    offers: Int,
    now: Instant,
    timeZone: String,
): Boolean = localDate(now, timeZone) <= localDate(departure, timeZone) && (now < departure || offers > 0)

/** 5–6. The alert's new instant against the saved one: fire once now, move earlier, or keep. Never later. */
@Suppress("LongParameterList") // The reminder, the data, the instant, the clock and the language.
private fun deadline(
    reminder: SavedReminder,
    board: DepartureBoard,
    e: Evaluated,
    now: Instant,
    clock: ClockFormat,
    lang: String,
): Reconciled {
    val alertAt = e.leaveBy.minusSeconds(reminder.leadMinutes * SECONDS_PER_MINUTE)
    val soon = reminder.leadMinutes > 0 && e.leaveBy > now
    return when {
        // The alert is already due: sound it once, now, if the saved one is still ahead.
        alertAt <= now && reminder.fireAt > now -> {
            val text = armedText(board, e, reminder.plan, reminder.sound, AlertWhen(e.leaveBy, now, soon), clock, lang)
            Reconciled(ReconcileKind.FireNow, now, emptyList(), ReconcileText(title = text.title, body = text.body))
        }

        // Only a fresh earlier estimate moves the alert earlier; nothing moves it later.
        alertAt > now && alertAt < reminder.fireAt -> {
            val text = armedText(board, e, reminder.plan, reminder.sound, AlertWhen(e.leaveBy, alertAt, soon), clock, lang)
            Reconciled(
                ReconcileKind.MoveEarlier,
                alertAt,
                emptyList(),
                ReconcileText(text.title, text.body, text.confirmation, text.summary),
            )
        }

        else -> {
            keep(reminder)
        }
    }
}
