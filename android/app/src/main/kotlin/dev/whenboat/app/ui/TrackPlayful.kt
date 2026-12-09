// The tap on the rail (docs/design/track-continuum.md §5, §6): what a tap
// lands on, what it does to the caption and where the caption sits, where the
// accessibility elements go, and the tapped glyph's wobble and splash (motion
// spec §17.1): it bobs faster and rocks a little for 2 s while its caption
// shows, with one light haptic and a quiet splash. The wobble changes nothing
// the rail says; the caption does the telling. Pure, like TrackModel: the
// numbers are the fixtures' (`continuum.json` and `cases.json`
// `motion.playful`), and nothing here reads a clock.
package dev.whenboat.app.ui

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.setValue
import dev.whenboat.core.engine.ReminderSound
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.sin

// ---- The tap (spec §17.1) ------------------------------------------------------------

/** A tapped glyph's bob runs this many times faster: a 2.4 s period instead of 6 s. */
const val TAP_BOB_RATE = 2.5f

/** It rocks ± this many degrees about its waterline center, added to the wave's tilt. */
const val TAP_ROCK_DEGREES = 3f

/** One rock, seconds (a sine). */
const val TAP_ROCK_PERIOD = 0.8f

/** A wobble comes up to full strength over this (a repeat tap rises from wherever it had eased to), so nothing jumps. */
const val TAP_ATTACK = 0.15f

/** The wobble holds until this long after the tap, then eases back over [TAP_EASE]: 2 s in all. */
const val TAP_HOLD = 1.4f
const val TAP_EASE = 0.6f

/** The splash plays at most once in this long; a faster tap still wobbles, silently. */
const val SPLASH_MIN_INTERVAL_MS = 1_000L

/** The splash is played at this much of the asset's level. */
const val SPLASH_GAIN = 0.3f

/** No splash this soon after a leave alert sounded. */
const val SPLASH_ALERT_QUIET_MS = 3_000L

/**
 * The wobble's strength [age] seconds after the tap: up from [from] (what it
 * had at the tap; 0 for a first one) to 1 over [TAP_ATTACK], 1 while it holds,
 * an ease-out to 0, then nothing.
 */
fun tapEnvelope(
    age: Float,
    from: Float = 0f,
): Float =
    when {
        age < 0f -> 0f
        age < TAP_ATTACK -> from + (1f - from) * age / TAP_ATTACK
        age <= TAP_HOLD -> 1f
        age >= TAP_HOLD + TAP_EASE -> 0f
        else -> ((TAP_HOLD + TAP_EASE - age) / TAP_EASE).let { it * it }
    }

/** The integral of [tapEnvelope] from the tap to [age] seconds after it: how long the wobble has run at full strength, in effect. */
fun tapArea(
    age: Float,
    from: Float = 0f,
): Float {
    val s = age.coerceIn(0f, TAP_HOLD + TAP_EASE)
    val rise = minOf(s, TAP_ATTACK)
    var area = from * rise + (1f - from) * rise * rise / (2f * TAP_ATTACK)
    if (s > TAP_ATTACK) area += minOf(s, TAP_HOLD) - TAP_ATTACK
    if (s > TAP_HOLD) {
        val left = 1f - (s - TAP_HOLD) / TAP_EASE
        area += TAP_EASE * (1f - left * left * left) / CUBE
    }
    return area
}

/**
 * One glyph's wobble. A tap starts 2 s of it; another tap restarts the 2 s
 * from the current pose (the rock and the bob carry on where they are, so
 * nothing jumps, queues or grows). Its x is never touched: x belongs to the
 * timetable.
 */
@Stable
class Wobble {
    /** Seconds since the last tap; past [TAP_HOLD] + [TAP_EASE] it is at rest. */
    var age by mutableFloatStateOf(Float.POSITIVE_INFINITY)
        private set

    /** The rock's clock: it runs on through a repeat tap. */
    var rockT by mutableFloatStateOf(0f)
        private set

    /** Seconds the glyph's bob has run ahead of the ambient's: the faster rate, integrated, so the phase is continuous. */
    var ahead by mutableFloatStateOf(0f)
        private set

    /** The clock of a bob that has no ambient under it (Wave motion off, Battery Saver, the buoy), at the tapped rate. */
    var ownT by mutableFloatStateOf(0f)
        private set

    val active: Boolean get() = age < TAP_HOLD + TAP_EASE

    /** The strength it had at the latest tap: a repeat tap rises from there. */
    private var from by mutableFloatStateOf(0f)

    val envelope: Float get() = tapEnvelope(age, from)

    /** Degrees to add to the wave's tilt. */
    val rock: Float get() = TAP_ROCK_DEGREES * envelope * sin(2 * PI.toFloat() * rockT / TAP_ROCK_PERIOD)

    fun tap() {
        val level = envelope
        if (!active) {
            rockT = 0f
            ownT = 0f
        }
        from = level
        age = 0f
    }

    fun advance(seconds: Float) {
        if (!active) return
        // The faster rate, integrated exactly, whatever the frame's length (Apple's `TapWobble.gained`).
        ahead += (TAP_BOB_RATE - 1f) * (tapArea(age + seconds, from) - tapArea(age, from))
        ownT += seconds * TAP_BOB_RATE
        rockT += seconds
        age += seconds
    }

    /** At rest at once (Remove animations turned on mid-wobble). */
    fun stop() {
        age = Float.POSITIVE_INFINITY
    }
}

/**
 * A glyph's bob, −1…1 (times [BOB] and its scale). With the ambient running
 * ([k] 1) it is the ambient's sine, [lag] behind, running faster while
 * [wobble] holds. With the ambient still ([k] 0: Wave motion off, Battery
 * Saver, or the buoy, which has no bob of its own) the tap still gets its
 * 2 s: a bob that starts from rest and fades with the wobble's envelope.
 */
fun bobOf(
    k: Float,
    bobT: Float,
    lag: Float,
    wobble: Wobble?,
): Float {
    val ambient = k * sin(2 * PI.toFloat() * (bobT + (wobble?.ahead ?: 0f) - lag) / BOB_PERIOD)
    if (wobble == null || !wobble.active) return ambient
    return ambient + (1f - k) * wobble.envelope * sin(2 * PI.toFloat() * wobble.ownT / BOB_PERIOD)
}

/**
 * Whether a tap may splash (spec §17.1): the rider's `Default sound` isn't
 * `Quiet alert`, the ringer is on (never on vibrate or silent) and Do Not
 * Disturb is off, the last splash was at least a second ago, and no leave
 * alert sounded in the last 3 s. [sinceSplashMs] and [sinceAlertMs] are null
 * when there has been none.
 */
fun splashAllowed(
    sound: ReminderSound,
    ringerNormal: Boolean,
    doNotDisturb: Boolean,
    sinceSplashMs: Long?,
    sinceAlertMs: Long?,
): Boolean =
    sound != ReminderSound.Quiet &&
        ringerNormal &&
        !doNotDisturb &&
        (sinceSplashMs == null || sinceSplashMs >= SPLASH_MIN_INTERVAL_MS) &&
        (sinceAlertMs == null || sinceAlertMs >= SPLASH_ALERT_QUIET_MS)

/** The integral of the ease's (1 − p)² is a cube over this. */
private const val CUBE = 3f

// ---- Taps and the caption (spec §5) --------------------------------------------------

/** Something a tap can land on: a drawn glyph (its sailing id) or the buoy ([BUOY_SPOT]), at its center, dp. */
data class TapSpot(
    val id: String,
    val x: Float,
)

const val BUOY_SPOT = "buoy"

/** What a tap [x] dp along the track lands on: the nearest spot within [TAP_REACH], across the whole foot's height; null is open water. */
fun tapped(
    x: Float,
    spots: List<TapSpot>,
): String? = spots.filter { abs(it.x - x) <= TAP_REACH }.minByOrNull { abs(it.x - x) }?.id

/** The caption after a tap that hit [hit] while [shown] showed: another glyph replaces it, the same one or open water dismisses it. */
fun captionAfterTap(
    shown: String?,
    hit: String?,
): String? = hit?.takeIf { it != shown }

/** Where a caption [w] wide sits under a glyph at [x] on a panel [width] wide: centred, clamped to the inset. */
fun captionLeft(
    x: Float,
    w: Float,
    width: Float,
): Float = (x - w / 2).coerceAtMost(width - CAPTION_INSET - w).coerceAtLeast(CAPTION_INSET)

/** An accessibility element's width along the rail, dp. */
const val ELEMENT_WIDTH = 48f

/**
 * Where each accessibility element sits (its center, dp) for glyphs at [xs]
 * on a foot [width] wide: on its glyph, nudged apart where glyphs are closer
 * than 48 dp so no element covers another (a covered element would lose part
 * of its 48 dp), and kept inside the foot. Taps don't use these: a tap goes to
 * the nearest glyph ([tapped]).
 */
fun elementCenters(
    xs: List<Float>,
    width: Float,
): List<Float> {
    if (xs.isEmpty()) return xs
    val half = ELEMENT_WIDTH / 2
    val order = xs.indices.sortedBy { xs[it] }
    val c = FloatArray(xs.size)
    var last = Float.NEGATIVE_INFINITY
    for (i in order) {
        c[i] = maxOf(xs[i], half, last + ELEMENT_WIDTH)
        last = c[i]
    }
    var next = Float.POSITIVE_INFINITY
    for (i in order.reversed()) {
        c[i] = minOf(c[i], width - half, next - ELEMENT_WIDTH)
        next = c[i]
    }
    // Too many for the width: then they share it evenly from the start.
    val step = (width - 2 * half) / maxOf(1, xs.size - 1)
    return if (c.min() >= half - ELEMENT_EPSILON) c.toList() else xs.indices.map { half + order.indexOf(it) * step }
}

private const val ELEMENT_EPSILON = 0.01f
