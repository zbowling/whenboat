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
        s.status == SailingStatus.Cancelled -> RowKind.Cancelled to tr(lang, "row.cancelled")
        s.status == SailingStatus.Skipped -> RowKind.SkipsStop to tr(lang, "row.skips")
        s.boarding == StopAccess.None -> RowKind.NoBoarding to tr(lang, "row.noBoarding")
        s.alighting == StopAccess.None -> RowKind.NoDropOff to tr(lang, "row.noDropOff", "to" to board.to.shortName)
        reach == Reach.Tight -> RowKind.MightMakeIt to tr(lang, "row.mightMake")
        reach == Reach.Cannot -> RowKind.CantMakeIt to tr(lang, "row.cannot.${loc.modeWord}")
        e.leaveBy < now -> RowKind.PastLeaveTime to tr(lang, "row.pastLeave")
        else -> RowKind.Leave to tr(lang, "row.leave", "time" to clockTime(e.leaveBy, tz, clock))
    }
}

/** Rule 2's words for [m] (the missed sailing's note): also the reminder sheet's cannot line ([sheetCannotLine]). */
internal fun AnswerContext.missedNote(m: Evaluated): String {
    val ferry = vehicle(lang, Noun.FERRY, VehicleForm.THE_TIME, t(m.scheduled))
    val key =
        when (loc.reach(m)) {
            Reach.Tight -> "note.mightMake"
            Reach.Cannot -> "note.cannot.${loc.modeWord}"
            null -> if (loc.usesHere(m)) "note.pastLeave" else "note.pastUsualLeave"
        }
    val note = tr(lang, key, "ferry" to ferry)
    return if (m.estimate == EstimateKind.Fresh && m.predicted != null && m.predicted != m.scheduled) {
        tr(lang, "note.estimated", "note" to note, "time" to t(m.predicted))
    } else {
        note
    }
}

/**
 * Each sailing still in port, in board order, with its status as shown and as heard (`leave by 5:00 PM`).
 * Flow: docs/flows/answer.md#list-the-rows
 */
internal fun AnswerContext.rows(): List<RowStatus> =
    all.filter { it.retainUntil > now }.map { e ->
        val noLeave = plan.untimed || (loc.tooFar != null && loc.departsToday(e))
        if (e.usable && noLeave) {
            // Too far, or no time to the terminal: boats say when they arrive, never when to leave.
            val arrival = arrivalLabel(e.sailing, now, tz, clock, lang = lang)
            return@map RowStatus(e.sailing.id, RowKind.TooFar, arrival?.text.orEmpty(), arrival?.spoken.orEmpty(), e.leaveBy)
        }
        val (kind, text) = rowWords(e)
        val spoken =
            if (kind == RowKind.Leave) {
                tr(lang, "row.spoken.leave", "time" to fullTime(e.leaveBy, tz, clock, lang))
            } else {
                said(lang, text)
            }
        val arrival = if (kind == RowKind.CantMakeIt) null else arrivalLabel(e.sailing, now, tz, clock, lang = lang)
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
 * Flow: docs/flows/answer.md#show-the-boat-youre-on
 */
fun departedRow(
    board: DepartureBoard,
    now: Instant,
    clock: ClockFormat,
    lang: String = ENGLISH,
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
            }.mapNotNull { e -> arrivalLabel(e.sailing, now, board.timeZone, clock, lang = lang)?.let { e to it } }
            .maxWithOrNull(compareBy(catchableOrder) { it.first }) ?: return null
    val departed = tr(lang, "row.departed")
    return RowStatus(e.sailing.id, RowKind.Departed, departed, departed, e.effectiveDeparture, arrival.text, arrival.spoken)
}

/** The footnote's segments, and whether the current band shows in the text (its expiry is then a text change). */
internal class Footnote(
    val segments: List<FootnoteSegment>,
    val bandShows: Boolean,
    /** The commute model's travel basis the plan segment names; null for a commute-era plan. */
    val basis: TravelBasis? = null,
)

/** The boarding-line note when the answer's sailing is in a window (labels `lineNote`), else null. */
internal fun AnswerContext.lineNote(): FootnoteSegment? =
    primary?.takeIf { inLineWindow(plan.line, it.scheduled) }?.let { lineNoteSegment(lang) }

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
            val label = bandLabel(band.loMinutes, band.hiMinutes, here.mode, null, tz, clock, lang)
            FootnoteSegment(FootnoteKind.Here, label.text, label.spoken)
        }

        loc.near && here.status == HereStatus.Off && here.offReason?.saysNoEstimate == true && loc.held == null -> {
            noEstimateSegment(lang)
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
internal fun AnswerContext.footnote(): Footnote =
    if (plan.untimed) {
        untimedFootnote()
    } else {
        loc.tooFar?.let { tooFarFootnote(it) } ?: plan.paced?.let { pacedFootnote(it) }
            ?: typedFootnote()
    }

/** Too far: no leave time, so no travel number; the claim comes from the travel table. */
private fun AnswerContext.tooFarFootnote(far: TooFar): Footnote {
    val segments =
        listOfNotNull(
            operatorSegment(),
            attributionSegment(lang),
            demoLocationSegment(lang).takeIf { far.demo.location },
            demoTableSegment(lang).takeIf { far.demo.table },
        )
    return Footnote(segments, false, plan.paced?.let { TravelBasis.Usual(it.usual) })
}

/** The commute-era footnote: the plan, at most one location segment, then the rest. */
private fun AnswerContext.typedFootnote(): Footnote {
    val demo = loc.here?.demo ?: TravelDemo()
    val held = heldForPlan()
    val planSegment =
        held?.let { bandPlanSegment(loc.heldLabel(it, clock, lang), plan.marginMinutes, lang) } ?: footnotePlan(plan, lang)
    val location = locationSegment().takeIf { held == null }
    // Another way named from the travel table carries its attribution.
    val ways = waysShown()
    val bandLabelShown = held != null || location?.text?.let { it != noEstimateSegment(lang).text } == true || ways
    val located = held != null || location != null || ways
    val segments =
        listOfNotNull(
            planSegment,
            location,
            lineNote(),
            operatorSegment(),
            attributionSegment(lang).takeIf { bandLabelShown },
            demoLocationSegment(lang).takeIf { demo.location && located },
            demoTableSegment(lang).takeIf { demo.table && bandLabelShown },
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
internal fun AnswerContext.hereChanges(footnote: Footnote): List<Instant> =
    tooFarChanges() + locationChanges(footnote) + stillInPortChanges()

/** The sailing rule 2 talks about in this answer: the missed boat while leaving, else a boat still in port. */
private fun AnswerContext.noted(): Evaluated? {
    val state = state()
    return late ?: if (state == AnswerState.Leave || state == AnswerState.LeaveNow) missed() else chance(state)
}

/** Whether the answer names another way of getting there (its band is then a text source). */
internal fun AnswerContext.waysShown(): Boolean = catchingWays(noted()).isNotEmpty()

/**
 * A boat still in port: the answer changes when it leaves. Another way named:
 * when its band expires, its own leave-by passes or the boat leaves.
 */
private fun AnswerContext.stillInPortChanges(): List<Instant> {
    val m = noted()
    val leaves = (held ?: late ?: chance(state()))?.retainUntil
    val ways =
        catchingWays(m).flatMap { w ->
            listOf(
                w.observedAt.plus(TravelTuning.maxAge(w.mode)).plusMillis(1),
                m!!.effectiveDeparture.minus(Duration.ofMinutes((w.minutes + plan.marginMinutes).toLong())).plusMillis(1),
                m.retainUntil,
            )
        }
    return listOfNotNull(leaves) + ways
}

/** Too far: the fix stops counting; or, not near yet, the typed boat comes near while it still counts. */
private fun AnswerContext.tooFarChanges(): List<Instant> {
    val far = plan.tooFar ?: return emptyList()
    val comesNear =
        loc.typedPrimary
            ?.takeIf { now < far.until && !loc.typedNear && loc.departsToday(it) }
            ?.effectiveDeparture
            ?.minus(Duration.ofMinutes(TravelTuning.HERE_HORIZON_MINUTES))
            ?.takeIf { it < far.until }
    return listOfNotNull(if (loc.tooFar != null) far.until else comesNear)
}

private fun AnswerContext.locationChanges(footnote: Footnote): List<Instant> {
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

/**
 * The commute model's footnote (commute-model.md "Footnote"): one number, the
 * one the answer's leave time used ([travelFootnote]), then the boarding-line
 * note; the operator placeholder; the attribution and
 * the demo markers when the number came from the travel table.
 */
private fun AnswerContext.pacedFootnote(paced: PacedPlan): Footnote {
    val demo = loc.here?.demo ?: TravelDemo()
    // The boat the answer is about: today's primary, else a boat still in port.
    val p = primary?.takeIf { loc.departsToday(it) } ?: chance(state()) ?: primary
    val travel = if (p == null || loc.onBasis(p)) paced.travel else TravelBasis.Usual(paced.usual)
    val words = travelWords(travel, plan.accessTo, tz, clock, lang)
    val early = earlyWords(plan.marginMinutes, lang)
    val planSegment =
        words?.let {
            FootnoteSegment(FootnoteKind.Plan, it.text + early?.text.orEmpty(), it.spoken + early?.spoken.orEmpty())
        }
    val tabled = travel is TravelBasis.Estimate || travel is TravelBasis.DriveFloor || waysShown()
    val segments =
        listOfNotNull(
            planSegment,
            lineNote(),
            operatorSegment(),
            attributionSegment(lang).takeIf { tabled },
            demoLocationSegment(lang).takeIf { demo.location && tabled },
            demoTableSegment(lang).takeIf { demo.table && tabled },
        )
    return Footnote(segments, bandShows = loc.band != null, basis = travel)
}

/**
 * The answer state `atTerminal` (commute-model.md "At the terminal"): with a
 * usable sailing leaving today after [now], a countdown to the boat, the next
 * one, rows with the arrival only, no travel segment, no pace and no buffer.
 * Null when no boat leaves today: the ordinary answer then says so.
 */
@Suppress("LongParameterList", "LongMethod") // computeAnswer's inputs, and one answer built field by field.
internal fun gateAnswer(
    board: DepartureBoard,
    now: Instant,
    plan: Plan,
    deviceTimeZone: String,
    clock: ClockFormat,
    zoneNamer: ZoneNamer,
    here: Here?,
    lang: String = ENGLISH,
    picked: String? = null,
): Answer? {
    val bare = plan.copy(accessMinutes = 0, marginMinutes = 0, line = null, paced = null)
    val ctx = AnswerContext(board, now, bare, clock, lang = lang, picked = picked)
    val p = ctx.primary?.takeIf { ctx.loc.departsToday(it) } ?: return null
    val then = ctx.second?.takeIf { it.sailing.serviceDate == p.sailing.serviceDate }
    val next =
        then?.let { n ->
            GateNext(
                n.scheduled,
                n.sailing.scheduledArrival
                    ?.let(::parseInstant)
                    ?.takeIf { it > n.scheduled },
            )
        }
    val gate = atTerminalText(now, p.effectiveDeparture, p.scheduled, next, plan.accessTo, board.timeZone, clock, lang)
    val state = if (secondsUntil(p.leaveBy, now) < LEAVE_NOW_SECONDS) AnswerState.LeaveNow else AnswerState.Leave
    val notes = ctx.cancellationNotes(p)
    val zoneNote = zoneNote(deviceTimeZone, board.timeZone, now, lang, zoneNamer)
    val demo = here?.demo ?: TravelDemo()
    val band = here?.band?.takeIf { bandUsable(it, here.mode, now) }
    val departed = departedRow(board, now, clock, lang)
    val rows =
        ctx.rows().map { r ->
            // A boat the rider can take from the gate: the arrival is the row's whole status (`arrives 5:45`), no leave-by.
            if (r.kind == RowKind.Leave || r.kind == RowKind.PastLeaveTime) {
                r.copy(
                    kind = RowKind.Leave,
                    text = r.arrival.orEmpty(),
                    spoken = r.arrivalSpoken.orEmpty(),
                    arrival = null,
                    arrivalSpoken = null,
                )
            } else {
                r
            }
        }
    val spoken =
        sentences(
            lang,
            listOf(gate.spoken.removeSuffix(tr(lang, "punct.sentenceEnd"))) + notes.map { said(lang, it) } + listOfNotNull(zoneNote),
        )
    return Answer(
        timeZone = board.timeZone,
        state = state,
        primary = Primary(p.sailing.id, p.leaveBy, secondsUntil(p.leaveBy, now), p.sailing),
        next = then?.let { NextOption(it.sailing.id, it.leaveBy, it.sailing) },
        missed = null,
        estimate = p.estimate,
        text = AnswerText(gate.headline, gate.detail, gate.next, notes, zoneNote),
        estimateExpiries = board.sailings.mapNotNull { estimateExpiry(it, now) },
        hereChanges =
            listOfNotNull(
                gate.nextChange,
                band?.observedAt?.plus(TravelTuning.maxAge(here.mode))?.plusMillis(1),
                plan.paced?.atUntil?.plusMillis(1),
            ),
        rows = rows,
        departed = departed,
        departedUntil =
            departed?.let { d ->
                board.sailings
                    .firstOrNull { it.id == d.sailingId }
                    ?.scheduledArrival
                    ?.let(::parseInstant)
            },
        footnote =
            listOfNotNull(
                operatorSegment(),
                demoLocationSegment(lang).takeIf { demo.location },
                demoTableSegment(lang).takeIf { demo.table },
            ),
        spoken = spoken,
        atTerminal = true,
        picked = ctx.isPicked,
    )
}
