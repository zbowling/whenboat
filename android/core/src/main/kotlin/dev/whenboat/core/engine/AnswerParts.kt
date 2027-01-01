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
    val reach = loc.shownReach(e)
    return when {
        s.status == SailingStatus.Cancelled -> RowKind.Cancelled to tr(lang, "row.cancelled")
        s.status == SailingStatus.Skipped -> RowKind.SkipsStop to tr(lang, "row.skips")
        s.boarding == StopAccess.None -> RowKind.NoBoarding to tr(lang, "row.noBoarding")
        s.alighting == StopAccess.None -> RowKind.NoDropOff to tr(lang, "row.noDropOff", "to" to board.to.shortName)
        s.suspension != null -> RowKind.Suspended to tr(lang, "row.${s.suspension.state.name.lowercase()}")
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
        if (e.usable && plan.untimed) {
            // No time to the terminal: boats say when they arrive, never when to leave.
            val arrival = arrivalLabel(e.sailing, now, tz, clock, lang = lang)
            return@map RowStatus(e.sailing.id, RowKind.NoLeaveTime, arrival?.text.orEmpty(), arrival?.spoken.orEmpty(), e.leaveBy)
        }
        if (e.usable && loc.atGate(e)) {
            // At the terminal a boat of today says when it arrives and nothing else, also once its time has passed.
            val arrival = arrivalLabel(e.sailing, now, tz, clock, lang = lang)
            return@map RowStatus(e.sailing.id, RowKind.AtTerminal, arrival?.text.orEmpty(), arrival?.spoken.orEmpty(), e.leaveBy)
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
        plan.paced?.let { pacedFootnote(it) }
            ?: typedFootnote()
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
            realtimeSegment(board, lang),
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
    tooFarChanges() + locationChanges(footnote) + stillInPortChanges() +
        // The rider stops counting as at the terminal: today's rows then say when to leave again.
        listOfNotNull(halted.firstOrNull()?.leaveBy, plan.paced?.takeIf { it.atFrom }?.atUntil).map { it.plusMillis(1) }

/** The sailing rule 2 talks about in this answer: the missed boat while leaving, else a boat still in port. */
private fun AnswerContext.noted(): Evaluated? {
    val state = state()
    return late ?: if (state == AnswerState.Leave || state == AnswerState.LeaveNow) missed() else chance(state)
}

/** Whether a row shows a reach class; at the terminal a boat of today has none ([HereContext.shownReach]). */
private fun AnswerContext.reachInRows(): Boolean = all.any { loc.shownReach(it) != null }

/** Whether the panel's words about a boat past its leave time come from its reach class, also where its row has none. */
private fun AnswerContext.reachInPanel(): Boolean = (if (isPicked) late else noted())?.let(loc::reach) != null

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

/** Too far: the fix stops counting; or, not near yet, the typed boat comes near while the reason still holds. */
private fun AnswerContext.tooFarChanges(): List<Instant> {
    plan.away?.let { return listOfNotNull(it.tooFar?.until) }
    val away = plan.awayAt(now)
    val comesNear =
        loc.typedPrimary
            ?.takeIf { away != null && !loc.typedNear && loc.departsToday(it) }
            ?.effectiveDeparture
            ?.minus(Duration.ofMinutes(TravelTuning.HERE_HORIZON_MINUTES))
            ?.takeIf { away?.tooFar == null || it < away.tooFar.until }
    return listOfNotNull(comesNear)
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

/** Something on the screen comes from where the rider is: the footnote's own number, another way or a reach class. */
private fun AnswerContext.showsFromHere(travel: TravelBasis): Boolean =
    travel is TravelBasis.Estimate || travel is TravelBasis.DriveFloor || waysShown() || reachInRows() || reachInPanel()

/**
 * The commute model's footnote (commute-model.md "Footnote"): one number, the
 * one the answer's leave time used ([travelFootnote]; at the terminal the
 * usual time, never an estimate held on the way), then the boarding-line
 * note; the operator placeholder; the attribution and the demo markers when
 * the number, another way or a reach class came from the travel table. A
 * learned usual time did too, but it doesn't say where the rider is now.
 */
private fun AnswerContext.pacedFootnote(paced: PacedPlan): Footnote {
    val demo = loc.here?.demo ?: TravelDemo()
    // The boat the answer is about: today's primary, else a boat still in port.
    val p = primary?.takeIf { loc.departsToday(it) } ?: chance(state()) ?: primary
    val travel = if (!paced.atFrom && (p == null || loc.onBasis(p))) paced.travel else TravelBasis.Usual(paced.usual)
    val planSegment =
        travelFootnote(travel, plan.marginMinutes, plan.accessTo, tz, clock, lang)
            ?.let { FootnoteSegment(FootnoteKind.Plan, it.text, it.spoken) }
    val located = showsFromHere(travel)
    val tabled = located || (travel is TravelBasis.Usual && travel.time.source == UsualSource.Learned)
    val segments =
        listOfNotNull(
            planSegment,
            lineNote(),
            operatorSegment(),
            realtimeSegment(board, lang),
            attributionSegment(lang).takeIf { tabled },
            demoLocationSegment(lang).takeIf { demo.location && located },
            demoTableSegment(lang).takeIf { demo.table && tabled },
        )
    return Footnote(segments, bandShows = loc.band != null, basis = travel)
}

/**
 * The answer state `atTerminal` (commute-model.md "At the terminal"): with a
 * usable sailing leaving today after [now], a countdown to the boat, the next
 * one, the notes that give no leave time, today's rows with the arrival only, no
 * travel segment, no pace and no buffer.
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
    // Only for the reach class of a boat after midnight, which the track gives it too: no minutes here come from it.
    val reach = here.takeUnless { plan.paced?.suppressReach == true }
    val bare = plan.copy(line = null, paced = null)

    fun context(heard: Boolean) =
        AnswerContext(board, now, bare, clock, reach, heard = heard, lang = lang, picked = picked, atTerminal = true)
    val ctx = context(heard = false)
    val p = ctx.primary?.takeIf { ctx.loc.departsToday(it) } ?: return null
    val next = ctx.gateNext(p)
    val gate =
        atTerminalText(now, p.effectiveDeparture, p.scheduled, next, plan.accessTo, board.timeZone, clock, lang, gate = p.sailing.gate)
    val state = if (secondsUntil(p.leaveBy, now) < LEAVE_NOW_SECONDS) AnswerState.LeaveNow else AnswerState.Leave
    val zoneNote = zoneNote(deviceTimeZone, board.timeZone, now, lang, zoneNamer)
    val demo = here?.demo ?: TravelDemo()
    val band = here?.band?.takeIf { bandUsable(it, here.mode, now) }
    val departed = departedRow(board, now, clock, lang)
    val spoken =
        sentences(
            lang,
            listOf(gate.spoken.removeSuffix(tr(lang, "punct.sentenceEnd"))) +
                context(heard = true).gateNotes(p).map { said(lang, it) } +
                listOfNotNull(zoneNote),
        )
    return Answer(
        timeZone = board.timeZone,
        state = state,
        primary = Primary(p.sailing.id, p.leaveBy, secondsUntil(p.leaveBy, now), p.sailing),
        next = ctx.nextOption(p)?.let { NextOption(it.sailing.id, it.leaveBy, it.sailing) },
        missed = null,
        estimate = p.estimate,
        text = AnswerText(gate.headline, gate.detail, gate.next, ctx.gateNotes(p), zoneNote),
        estimateExpiries = board.sailings.mapNotNull { estimateExpiry(it, now) },
        hereChanges =
            listOfNotNull(
                gate.nextChange,
                band?.observedAt?.plus(TravelTuning.maxAge(here.mode))?.plusMillis(1),
                plan.paced?.atUntil?.plusMillis(1),
            ),
        rows = ctx.rows(),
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
                realtimeSegment(board, lang),
                attributionSegment(lang).takeIf { ctx.reachInRows() },
                demoLocationSegment(lang).takeIf { demo.location },
                demoTableSegment(lang).takeIf { demo.table },
            ),
        spoken = spoken,
        atTerminal = true,
        picked = ctx.isPicked,
    )
}
