// The hold on the closest terminal (docs/domain/commute-model.md
// "Hysteresis: nearHold"): one-shot fixes jitter, so between close terminals
// location needs two precise fixes agreeing at least 20 s apart before it
// shows one, and again to switch. In memory only, never restored. Pinned by
// service/fixtures/near/cases.json `nearHold` and `located`.
package dev.whenboat.core.engine

import java.time.Duration
import java.time.Instant

/** A terminal one fix named, waiting for a second fix at least 20 s after [at]. */
data class NearChallenger(
    val terminal: String,
    val at: Instant,
)

/**
 * What location last said. [terminal] null with a [challenger] is a close pick
 * waiting for its second fix; null with [candidates] is a rider between
 * terminals. [confirmed] is false for a terminal carried from an earlier
 * visit. [demo] follows the fix that last confirmed the terminal.
 */
data class NearHold(
    val terminal: String?,
    val candidates: List<String>,
    val lastAt: Instant?,
    val confirmed: Boolean,
    val challenger: NearChallenger?,
    val demo: TravelDemo,
)

sealed interface NearCall {
    /** The main screen became visible. */
    data class Show(
        val now: Instant,
    ) : NearCall

    /** A fix was taken and [nearestTerminal] gave [result]. */
    data class Fix(
        val result: Nearest,
    ) : NearCall
}

/** What [chooseTrip] is given: the held terminal or the candidates. */
data class Located(
    val terminal: String?,
    val candidates: List<String>,
    val confirmed: Boolean,
    val demo: TravelDemo,
)

/** A hold that names nothing and waits for nothing is no hold. */
private fun NearHold.orNone(): NearHold? = takeUnless { terminal == null && candidates.isEmpty() && challenger == null }

private fun shown(
    held: NearHold?,
    now: Instant,
): NearHold? {
    val lastAt = held?.lastAt
    val kept = held?.terminal != null && lastAt != null && now <= lastAt.plus(Duration.ofMinutes(NearTuning.HOLD_KEEP_MINUTES))
    // A new visit: the terminal is carried, unconfirmed, until the first decisive fix.
    return held?.takeIf { kept }?.copy(confirmed = false, challenger = null)
}

private fun spaced(
    c: NearChallenger,
    obs: Instant,
) = obs >= c.at.plusSeconds(NearTuning.HOLD_CONFIRM_SECONDS)

/** An ambiguous fix: the rider is between [result]'s candidates. */
private fun ambiguous(
    held: NearHold?,
    result: Nearest,
): NearHold? {
    val between = NearHold(null, result.candidates, lastAt = null, confirmed = true, challenger = null, demo = result.demo)
    val x = held?.terminal
    val obs = result.observedAt
    val first = result.candidates.firstOrNull()
    val c = held?.challenger
    return when {
        held == null || x == null -> between

        x in result.candidates -> held.copy(candidates = result.candidates, challenger = null, demo = result.demo)

        // A carried terminal gives way at once.
        !held.confirmed -> between

        obs == null || first == null -> held

        // A confirmed one needs two fixes that place the rider elsewhere, at least 20 s apart.
        c != null && c.terminal in result.candidates -> if (spaced(c, obs)) between else held

        else -> held.copy(challenger = NearChallenger(first, obs))
    }
}

/** A decisive fix of [e] with no terminal held: nothing, a waiting challenger, or candidates only. */
private fun decisiveFromNone(
    held: NearHold?,
    e: String,
    obs: Instant,
    result: Nearest,
    applies: NearHold,
): NearHold {
    // Waiting keeps the candidates that were known.
    val known = held?.takeIf { it.candidates.isNotEmpty() }
    val waits =
        NearHold(
            terminal = null,
            candidates = known?.candidates ?: emptyList(),
            lastAt = null,
            confirmed = known?.confirmed ?: false,
            challenger = NearChallenger(e, obs),
            demo = known?.demo ?: result.demo,
        )
    val c = held?.challenger
    return when {
        c == null -> if (result.close) waits else applies

        // Any other terminal becomes the challenger, close or not.
        c.terminal != e -> waits

        spaced(c, obs) -> applies

        else -> held
    }
}

/** A decisive fix of [e], observed at [obs]: the rows of the spec's table, first match first. */
private fun decisive(
    held: NearHold?,
    e: String,
    obs: Instant,
    result: Nearest,
): NearHold {
    val applies = NearHold(e, listOf(e), obs, confirmed = true, challenger = null, demo = result.demo)
    val c = held?.challenger
    return when {
        held == null || held.terminal == null -> decisiveFromNone(held, e, obs, result, applies)

        held.terminal == e -> applies.copy(lastAt = maxOf(held.lastAt ?: obs, obs))

        // A carried terminal gives way at once to a far-apart one.
        !held.confirmed && !result.close -> applies

        // Otherwise two fixes of the other terminal, at least 20 s apart; the held terminal stays meanwhile.
        c == null || c.terminal != e -> held.copy(challenger = NearChallenger(e, obs))

        spaced(c, obs) -> applies

        else -> held
    }
}

private fun fixed(
    held: NearHold?,
    result: Nearest,
): NearHold? {
    val e = result.terminal
    val obs = result.observedAt
    val off = result.off
    return when {
        // About where you are, but naming no terminal: what is held stays and a challenger starts again.
        off?.aboutWhere == true -> held?.copy(challenger = null)?.orNone()

        // Says nothing about where you are, or an imprecise close fix (ambiguous or decisive): it counts for nothing.
        (off != null && off != NearOff.Ambiguous) || (result.close && !result.precise) -> held

        off == NearOff.Ambiguous -> ambiguous(held, result)

        e == null || obs == null -> held

        else -> decisive(held, e, obs, result)
    }
}

/**
 * The hold after a show or a fix. Pure and idempotent. A show more than 15
 * minutes after the last confirming fix, or with no terminal held, drops it;
 * otherwise the terminal is carried, unconfirmed. Pinned by near `nearHold`.
 * Flow: docs/flows/where-you-are.md#hold-the-terminal
 */
fun nearHold(
    held: NearHold?,
    call: NearCall,
): NearHold? =
    when (call) {
        is NearCall.Show -> shown(held, call.now)
        is NearCall.Fix -> fixed(held, call.result)
    }

/** `{ terminal, candidates, confirmed, demo }` when the hold has a terminal or candidates, else null. */
fun located(held: NearHold?): Located? =
    held?.takeIf { it.terminal != null || it.candidates.isNotEmpty() }?.let { Located(it.terminal, it.candidates, it.confirmed, it.demo) }
