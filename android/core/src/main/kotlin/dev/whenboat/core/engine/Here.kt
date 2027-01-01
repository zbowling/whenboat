// The in-memory location state the answer may take (docs/domain/travel-time.md
// "Engine rules"): the current band, the hold that keeps a leave-by from
// moving back and forth, and the reminder sheet's default. Never stored: a
// platform keeps it in process memory only. Pinned by
// service/fixtures/travel/cases.json `hold`, the `here-*` scenarios and
// reminders `sheet` / `remindTarget`.
package dev.whenboat.core.engine

import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.Sailing
import java.time.Duration
import java.time.Instant

enum class HereStatus { Pending, Off, Band }

/** What a hold is for: the route's from-terminal, the mode, and today's typed minutes `T`. */
data class HoldKey(
    val terminal: String,
    val mode: TravelMode,
    val accessMinutes: Int,
)

/** The basis a band set, never below `T`; [band] is the band that set (or last renewed) it. In memory only, redacted. */
data class Held(
    val key: HoldKey,
    val basisMinutes: Int,
    val band: Band,
) {
    override fun toString(): String = "Hold(redacted)"
}

/**
 * Location for one answer. [band] is to the route's from-terminal, [other] to
 * its other terminal (the other-end rule), [held] as [holdBasis] left it. In
 * memory only, redacted like its bands.
 */
data class Here(
    val mode: TravelMode,
    val status: HereStatus,
    val offReason: OffReason? = null,
    val band: Band? = null,
    val other: Band? = null,
    val held: Held? = null,
    val demo: TravelDemo = TravelDemo(),
    /**
     * The rider's other estimated ways from the same fix to the from-terminal
     * (leave-time.md "A boat still in port"): for each way other than [mode]
     * with a usable band, the minutes a tap on it would start from (the paced
     * upper bound, parking included for a drive). Empty: no other way is named.
     */
    val ways: List<OtherWay> = emptyList(),
) {
    /**
     * Off for [OffReason.Denied], [OffReason.Approximate] or
     * [OffReason.NotEstimated]: the switch-off case ("Off and fallbacks"), so
     * the answer is the typed one and a hold counts as none.
     */
    val notInUse: Boolean get() = status == HereStatus.Off && offReason?.saysNoEstimate == false

    override fun toString(): String = "Here(redacted)"
}

/** One of [Here.ways]: a way, its minutes and its band's fix time. In memory only, redacted. */
data class OtherWay(
    val mode: TravelMode,
    val minutes: Int,
    val observedAt: Instant,
) {
    override fun toString(): String = "OtherWay(redacted)"
}

enum class HoldEvent { Lookup, Show }

/**
 * `near` for [holdBasis]: the typed answer's primary (with `T`, as without
 * location) departs today, terminal-local, within the 90-minute horizon. The
 * same test the answer makes; platforms pass it with each lookup and show.
 */
fun nearDeparture(
    board: DepartureBoard,
    now: Instant,
    plan: Plan,
): Boolean = HereContext(board, now, plan, Here(TravelMode.Walk, HereStatus.Pending)).near

/** A band is usable while `now − observedAt ≤ maxAge(mode)`; the engine checks this itself. */
fun bandUsable(
    band: Band?,
    mode: TravelMode,
    now: Instant,
): Boolean = band != null && Duration.between(band.observedAt, now) <= TravelTuning.maxAge(mode)

/** `T` when the rider's own minutes fit the band, else the band's upper bound, never below `T`. */
fun holdCandidate(
    band: Band,
    accessMinutes: Int,
    ownMinutes: Boolean,
): Int =
    if (ownMinutes && band.loMinutes <= accessMinutes && accessMinutes <= band.hiMinutes) {
        accessMinutes
    } else {
        maxOf(accessMinutes, band.hiMinutes)
    }

/**
 * The hold after a [Lookup][HoldEvent.Lookup] (a lookup finished with [band],
 * or none) or a [Show][HoldEvent.Show] (the main screen became visible). Pure
 * and idempotent. A hold with another key counts as none. Near departure a
 * usable band records its candidate, or raises the hold to it (an equal one
 * renews the band, so a rider standing still keeps `from here`); a lower one
 * never replaces it. A show more than 15 min after the hold's band releases
 * it. Pinned by travel `hold`.
 * Not called by the app: a trip holds its time with [paceHold].
 */
fun holdBasis(
    held: Held?,
    key: HoldKey,
    event: HoldEvent,
    now: Instant,
    ownMinutes: Boolean = false,
    near: Boolean = false,
    band: Band? = null,
): Held? {
    val current = held?.takeIf { it.key == key }
    return when (event) {
        HoldEvent.Show -> {
            current?.takeIf { now <= it.band.observedAt.plus(Duration.ofMinutes(TravelTuning.HOLD_KEEP_MINUTES)) }
        }

        HoldEvent.Lookup -> {
            if (!near || band == null || !bandUsable(band, key.mode, now)) {
                current
            } else {
                val candidate = holdCandidate(band, key.accessMinutes, ownMinutes)
                if (current == null || candidate >= current.basisMinutes) Held(key, candidate, band) else current
            }
        }
    }
}

/** The reminder sheet's travel stepper default, and the caption that says why when location set it. */
data class SheetAccess(
    val minutes: Int,
    /** Empty unless the hold set the default: the held label, the attribution, the demo markers. */
    val caption: List<FootnoteSegment>,
)

/**
 * The reminder sheet's default minutes for [sailing]: the armed minutes, else
 * `T`, raised to the hold only for a sailing today within the horizon while
 * the typed answer is near. It only ever moves an alert earlier than the sheet
 * would without location. Pinned by reminders `sheet`.
 * Flow: docs/flows/reminder.md#start-from-the-right-minutes
 */
@Suppress("LongParameterList", "ReturnCount") // The spec's inputs with the board and clock; the commute model's own function.
fun sheetAccessMinutes(
    board: DepartureBoard,
    sailing: Sailing,
    plan: Plan,
    here: Here?,
    armedMinutes: Int?,
    now: Instant,
    clock: ClockFormat,
    lang: String = ENGLISH,
): SheetAccess {
    val location = HereContext(board, now, plan, here)
    plan.paced?.let { return pacedSheetAccess(location, sailing, it, armedMinutes, clock, lang) }
    val e = evaluate(sailing, now, plan)
    // Armed minutes are whatever the rider kept.
    val base = armedMinutes ?: plan.accessMinutes
    val held = location.held
    val b =
        held
            ?.basisMinutes
            ?.takeIf {
                location.near &&
                    it > plan.accessMinutes &&
                    location.departsToday(e) &&
                    e.effectiveDeparture <= now.plus(Duration.ofMinutes(TravelTuning.HERE_HORIZON_MINUTES))
            }
    if (held == null || b == null || b <= base) return SheetAccess(base, emptyList())
    val label = location.heldLabel(held, clock, lang)
    val caption =
        listOfNotNull(
            FootnoteSegment(FootnoteKind.Here, label.text, label.spoken),
            attributionSegment(lang),
            demoLocationSegment(lang).takeIf { here?.demo?.location == true },
            demoTableSegment(lang).takeIf { here?.demo?.table == true },
        )
    return SheetAccess(b, caption)
}

/**
 * The sheet's default with the commute model (commute-model.md "The reminder
 * sheet": travel-time.md's rule kept exactly): the armed minutes, else `T`,
 * raised to a band-based basis above `T` for
 * a sailing today within the horizon while near, and beyond the walk table to
 * the drive floor for every one of today's sailings, as the rows use it
 * (pace/cases.json `rowTravel`), so an alert set here fires at the row's
 * leave-by. A basis below `T` never lowers it, and at the terminal nothing
 * raises it: a hold from the way there is ignored.
 */
@Suppress("LongParameterList") // sheetAccessMinutes' inputs, with the commute model's plan.
private fun pacedSheetAccess(
    location: HereContext,
    sailing: Sailing,
    paced: PacedPlan,
    armedMinutes: Int?,
    clock: ClockFormat,
    lang: String,
): SheetAccess {
    val plan = location.plan
    val now = location.now
    val e = evaluate(sailing, now, plan)
    val base = armedMinutes ?: plan.accessMinutes
    val applies = !paced.atFrom && location.departsToday(e)
    val fromBand =
        location.near && paced.fromBand && paced.basis > plan.accessMinutes &&
            e.effectiveDeparture <= now.plus(Duration.ofMinutes(TravelTuning.HERE_HORIZON_MINUTES))
    val floor = paced.travel is TravelBasis.DriveFloor
    val b = paced.basis.takeIf { applies && (fromBand || floor) }
    val label = travelWords(paced.travel, plan.accessTo, location.tz, clock, lang)
    if (b == null || b <= base || label == null) return SheetAccess(base, emptyList())
    val demo = location.here?.demo
    return SheetAccess(
        b,
        listOfNotNull(
            FootnoteSegment(FootnoteKind.Here, label.text, label.spoken),
            attributionSegment(lang),
            demoLocationSegment(lang).takeIf { demo?.location == true },
            demoTableSegment(lang).takeIf { demo?.table == true },
        ),
    )
}

/**
 * The reminder sheet's cannot line (docs/domain/travel-time.md, "Off and
 * fallbacks", Reminders: "The sheet shows the cannot line"). For a sailing
 * whose main-screen row says `can't walk there in time` (or drive): rule 2's
 * words for it, with the sheet's day periods (`Can't walk to the 5:20 PM ferry
 * in time`, and ` · est. 5:28 PM` for a fresh estimate that moved it). Null for
 * any other sailing, or without [here]. The sheet shows it instead of `Time to
 * leave now`, which would contradict the row, and keeps it when the rider's
 * own minutes (a taxi) arm the alert. Too far to walk or bike from here, every
 * boat still to leave today gets the footnote's reason instead (`Too far to
 * walk from here`). Pinned by service/fixtures/reminders `sheetCannot`.
 */
@Suppress("LongParameterList", "ReturnCount") // The answer's inputs, and which sailing; too far has its own words.
fun sheetCannotLine(
    board: DepartureBoard,
    sailingId: String,
    plan: Plan,
    here: Here?,
    now: Instant,
    clock: ClockFormat,
    lang: String = ENGLISH,
): String? {
    planNow(board, now, plan).away?.tooFar?.let { far ->
        val e = board.sailings.firstOrNull { it.id == sailingId }?.let { evaluate(it, now, plan) }
        val ahead = e != null && e.effectiveDeparture > now && HereContext(board, now, plan, null).departsToday(e)
        return if (ahead) tr(lang, "answer.tooFar.${far.mode.wire}") else null
    }
    val ctx = here?.let { AnswerContext(board, now, plan, clock, it, heard = true, lang = lang) } ?: return null
    val cannot = ctx.rows().any { it.sailingId == sailingId && it.kind == RowKind.CantMakeIt }
    return ctx.all
        .firstOrNull { it.sailing.id == sailingId }
        ?.takeIf { cannot }
        ?.let { ctx.missedNote(it) }
}

/** The sailing the tile and the `Remind me` shortcut open the sheet for, with its default minutes. */
data class RemindTarget(
    val sailing: Sailing,
    val minutes: Int,
)

/**
 * The first usable sailing, in departure order, whose leave-by under the
 * sheet's own default ([sheetAccessMinutes]) is still ahead; without location
 * the typed choice, as before. [armedMinutes] gives a sailing's armed minutes,
 * if any. Pinned by reminders `remindTarget`.
 * Flow: docs/flows/reminder.md#start-from-the-right-minutes
 */
fun remindTarget(
    board: DepartureBoard,
    plan: Plan,
    here: Here?,
    now: Instant,
    clock: ClockFormat,
    armedMinutes: (Sailing) -> Int? = { null },
): RemindTarget? =
    board.sailings
        .map { evaluate(it, now, plan) }
        .filter { it.usable }
        .sortedWith(catchableOrder)
        .firstNotNullOfOrNull { e ->
            val minutes = sheetAccessMinutes(board, e.sailing, plan, here, armedMinutes(e.sailing), now, clock).minutes
            val leaveBy = e.effectiveDeparture.minus(Duration.ofMinutes((minutes + plan.marginMinutes).toLong()))
            RemindTarget(e.sailing, minutes).takeIf { leaveBy >= now }
        }

/**
 * The location state a pair's answer takes, where [applies] is
 * `locationApplies(from, to)`. Unchanged when it applies, with the switch off
 * (null) or off for a reason that says nothing. Otherwise the pair has no
 * table to its gates: off for [OffReason.NoTable], with no band, other end or
 * hold, so near departure it reads `no estimate from here` like any terminal
 * without a table, and a band to another operator's gates is never used.
 * Pinned by operators/cases.json `pairHere`.
 * Not called by the app: it makes no estimate for a pair [locationApplies] is false for (`HereModel.kt`).
 */
fun pairHere(
    here: Here?,
    applies: Boolean,
): Here? =
    if (applies || here == null || here.notInUse) {
        here
    } else {
        Here(here.mode, HereStatus.Off, OffReason.NoTable, demo = here.demo)
    }
