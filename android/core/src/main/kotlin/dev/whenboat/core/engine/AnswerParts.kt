// What the engine adds to an answer besides its lines: the main screen's row
// status, the footnote's segments and the location side of nextTextChange
// (docs/domain/leave-time.md "Spoken answer, footnote and rows"; docs/domain/
// travel-time.md "The footnote", "nextTextChange (adds)"). Pinned by every
// scenario's rows, footnoteSegments, footnoteSpoken and nextChange.
package dev.whenboat.core.engine

import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.SailingStatus
import dev.whenboat.core.model.StopAccess
import java.time.Duration
import java.time.Instant

/** A row's kind and words, by the first rule that matches. */
private fun AnswerContext.rowWords(e: Evaluated): Pair<RowKind, String> {
    val s = e.sailing
    val reach = loc.reach(e)
    return when {
        s.status == SailingStatus.Cancelled -> RowKind.Cancelled to "cancelled"
        s.status == SailingStatus.Skipped -> RowKind.SkipsStop to "skips this stop"
        s.boarding == StopAccess.None -> RowKind.NoBoarding to "no boarding here"
        s.alighting == StopAccess.None -> RowKind.NoDropOff to "no drop-off at ${board.to.shortName}"
        reach == Reach.Tight -> RowKind.MightMakeIt to "leave now · might make it"
        reach == Reach.Cannot -> RowKind.CantMakeIt to "can't ${loc.modeWord} there in time"
        e.leaveBy < now -> RowKind.PastLeaveTime to "past leave time"
        else -> RowKind.Leave to "leave ${clockTime(e.leaveBy, tz, clock)}"
    }
}

/** Rule 2's words for [m] (the missed sailing's note): also the reminder sheet's cannot line ([sheetCannotLine]). */
internal fun AnswerContext.missedNote(m: Evaluated): String {
    val est =
        if (m.estimate == EstimateKind.Fresh && m.predicted != null &&
            m.predicted != m.scheduled
        ) {
            " · est. ${t(m.predicted)}"
        } else {
            ""
        }
    val ferry = "${t(m.scheduled)} ferry"
    val note =
        when (loc.reach(m)) {
            Reach.Tight -> "Might make the $ferry if you leave now"
            Reach.Cannot -> "Can't ${loc.modeWord} to the $ferry in time"
            null -> if (loc.usesHere(m)) "Past your leave time for the $ferry" else "Past your usual leave time for the $ferry"
        }
    return note + est
}

/** Each sailing still in port, in board order, with its status as shown and as heard (`leave by 5:00 PM`). */
internal fun AnswerContext.rows(): List<RowStatus> =
    all.filter { it.retainUntil > now }.map { e ->
        val (kind, text) = rowWords(e)
        val spoken = if (kind == RowKind.Leave) "leave by ${fullTime(e.leaveBy, tz, clock)}" else text.replace(" · ", ", ")
        val arrival = if (kind == RowKind.CantMakeIt) null else arrivalLabel(e.sailing, now, tz, clock)
        RowStatus(e.sailing.id, kind, text, spoken, e.leaveBy, arrival?.text, arrival?.spoken)
    }

/**
 * The boat you're on (docs/domain/commute-model.md "The boat you're on"): the
 * latest usable sailing on [board] that is no longer in port (`retainUntil ≤
 * now`) and hasn't reached its timetable arrival, with an [arrivalLabel]:
 * `departed` and its arrival (`departed · arrives 5:45`). Null when there is
 * none. A boat still in port (a fresh later estimate keeps it there) has its
 * own row instead, never both. No leave-by, reach class or reminder; it never
 * changes the answer. Pinned by labels `departedRows` and every scenario's
 * `departed`.
 */
fun departedRow(
    board: DepartureBoard,
    now: Instant,
    clock: ClockFormat,
): RowStatus? {
    val bare = Plan(accessMinutes = 0, marginMinutes = 0)
    val (e, arrival) =
        board.sailings
            .asSequence()
            .map { evaluate(it, now, bare) }
            .filter {
                it.usable && it.retainUntil <= now && it.sailing.scheduledArrival
                    ?.let(::parseInstant)
                    ?.isAfter(now) == true
            }.mapNotNull { e -> arrivalLabel(e.sailing, now, board.timeZone, clock)?.let { e to it } }
            .maxWithOrNull(compareBy(catchableOrder) { it.first }) ?: return null
    return RowStatus(e.sailing.id, RowKind.Departed, "departed", "departed", e.effectiveDeparture, arrival.text, arrival.spoken)
}

/** The footnote's segments, and whether the current band shows in the text (its expiry is then a text change). */
internal class Footnote(
    val segments: List<FootnoteSegment>,
    val bandShows: Boolean,
)

/** The hold behind the answer's primary when it uses the from-here basis: the plan segment is then its label. */
private fun AnswerContext.heldForPlan(): Held? = loc.held?.takeIf { primary?.let { p -> loc.usesHere(p) } == true }

/**
 * At most one location segment beside a typed plan: the current band's bare
 * label when a reach class shows, else `no estimate from here` near departure
 * when an attempt gave none (not denied, approximate or notEstimated) and
 * nothing is held.
 */
private fun AnswerContext.locationSegment(): FootnoteSegment? {
    val band = loc.band?.takeIf { loc.reachShown }
    val here = loc.here ?: return null
    return when {
        band != null -> {
            val label = bandLabel(band.loMinutes, band.hiMinutes, here.mode, null, tz, clock)
            FootnoteSegment(FootnoteKind.Here, label.text, label.spoken)
        }

        loc.near && here.status == HereStatus.Off && here.offReason?.saysNoEstimate == true && loc.held == null -> {
            noEstimateSegment()
        }

        else -> {
            null
        }
    }
}

/**
 * The footnote: the plan (the held label when the answer's primary uses the
 * from-here basis, else the typed plan), at most one location segment, the
 * operator placeholder, the attribution with any band label, then the demo
 * markers (location first).
 */
internal fun AnswerContext.footnote(): Footnote {
    val demo = loc.here?.demo ?: TravelDemo()
    val held = heldForPlan()
    // The answer's sailing's line allowance, as the plan segment names it.
    val line = primary?.lineMinutes ?: 0
    val planSegment = held?.let { bandPlanSegment(loc.heldLabel(it, clock), plan.marginMinutes, line) } ?: footnotePlan(plan, line)
    val location = locationSegment().takeIf { held == null }
    val bandLabelShown = held != null || location?.text?.let { it != noEstimateSegment().text } == true
    val located = held != null || location != null
    val segments =
        listOfNotNull(
            planSegment,
            location,
            operatorSegment(),
            attributionSegment().takeIf { bandLabelShown },
            demoLocationSegment().takeIf { demo.location && located },
            demoTableSegment().takeIf { demo.table && bandLabelShown },
        )
    // The current band shows while a reach class does, or while the held label is its own (`from here`).
    val ownLabel = held != null && loc.band != null && held.band == loc.band
    return Footnote(segments, loc.reachShown || ownLabel)
}

/**
 * When the location state can change the text without new data: the band's
 * expiry while it shows, and, while not near, the instant the typed primary
 * comes near (`effectiveDep − 90 min`). Hold changes are events, not times.
 */
internal fun AnswerContext.hereChanges(footnote: Footnote): List<Instant> {
    val here = loc.here ?: return emptyList()
    val expiry =
        loc.band
            ?.takeIf { footnote.bandShows }
            ?.observedAt
            ?.plus(TravelTuning.maxAge(here.mode))
            ?.plusMillis(1)
    val comesNear =
        loc.typedPrimary
            ?.takeIf { !loc.near && loc.departsToday(it) }
            ?.effectiveDeparture
            ?.minus(Duration.ofMinutes(TravelTuning.HERE_HORIZON_MINUTES))
    return listOfNotNull(expiry, comesNear)
}
