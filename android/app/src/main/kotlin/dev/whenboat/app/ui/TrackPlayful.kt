// The track's playful touches (DRAFT motion spec §17,
// docs/design/studies/motion/spec-draft.md): a tapped boat or buoy bobs
// faster and rocks a little for 2 s, and a boat that has departed lingers for
// TRACK_LINGER_MINUTES as a dimmed, mirrored outline that pulls clear of the
// pier within seconds and then fades: on its way out the whole time, never a
// boat at the dock.
// Easter eggs: none carries information or changes what the track says about
// the timetable. Pure, like TrackModel: the numbers are the fixtures'
// `motion.playful` (TrackPlayfulTest checks them), and nothing here reads a
// clock. A lingering boat is a sailing that left, never a vessel's position.
package dev.whenboat.app.ui

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.setValue
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.TRACK_OVERLAP
import dev.whenboat.core.engine.TRACK_PASS_GAP
import dev.whenboat.core.engine.Track
import java.time.Duration
import java.time.Instant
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

/** The hit target: a square this many dp wide, centered on the glyph, inside the foot. */
const val TAP_TARGET = 44f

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

/** Something a tap can land on: a drawn boat (its sailing id) or the buoy ([BUOY_SPOT]), at its center in the foot, dp. */
data class TapSpot(
    val id: String,
    val x: Float,
    val y: Float,
)

const val BUOY_SPOT = "buoy"

/**
 * What a tap at ([x], [y]) dp in the foot lands on: the spot whose
 * [TAP_TARGET] square holds it, the nearer center where two overlap, or null
 * (a tap that hits nothing does nothing). The foot clips the squares: it only
 * hears taps inside itself.
 */
fun tapped(
    x: Float,
    y: Float,
    spots: List<TapSpot>,
): String? {
    val half = TAP_TARGET / 2

    fun distance(s: TapSpot) = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y)
    return spots.filter { abs(it.x - x) <= half && abs(it.y - y) <= half }.minByOrNull(::distance)?.id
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

// ---- The lingering departed boat (spec §17.2) ----------------------------------------

/** At its departure the boat cross-fades into the mirrored outline, in place, over this long. */
val LINGER_TURN: Duration = Duration.ofMillis(LINGER_TURN_MILLIS)

const val LINGER_TURN_MILLIS = 600L

/** Its center pulls this many dp out from the berth, where the buoy leaves room. */
const val LINGER_DRIFT = 18f

/** The pull-away, seconds: an ease-out, most of it in the first two. */
const val LINGER_DRIFT_SECONDS = 4f

/** The pull-away as a duration: the foot draws every frame until it is over. */
val LINGER_PULL: Duration = Duration.ofSeconds(LINGER_DRIFT_SECONDS.toLong())

/** The most it is ever drawn at: a boat that has left never looks like one in port. */
const val LINGER_OPACITY = 0.55f

/** It fades out over the last 60 s and is gone at lingerUntil. */
val LINGER_FADE: Duration = Duration.ofSeconds(LINGER_FADE_SECONDS)

const val LINGER_FADE_SECONDS = 60L

/** A departed boat with no lingering outline drawn for it (another boat is beside the berth) fades in place, ms. */
const val LINGER_HIDDEN_FADE_MS = 200

/** 0…1: how much of its drift the boat has made [seconds] after it left (ease-out cubic over [LINGER_DRIFT_SECONDS]). */
fun lingerOut(seconds: Float): Float {
    val p = (seconds / LINGER_DRIFT_SECONDS).coerceIn(0f, 1f)
    return 1f - (1f - p) * (1f - p) * (1f - p)
}

/** The boat that left, as the foot draws it: the engine's `track.departing` (the latest), with its room to drift. */
data class FootLinger(
    val id: String,
    val departedAt: Instant,
    /** Exclusive: it is gone at this instant. */
    val lingerUntil: Instant,
    /** The berth: where it was when it left. */
    val xDock: Float,
    /** How far out it goes: [LINGER_DRIFT], or less so it is never nearer than TRACK_PASS_GAP to the buoy. */
    val drift: Float,
)

/** Where the lingering boat is at an instant. */
data class LingerPose(
    /** Its center, dp: between the berth and [FootLinger.drift] out toward open water, never toward the pier. */
    val x: Float,
    /** [LINGER_OPACITY] until the last [LINGER_FADE], then down to 0 at lingerUntil: never a boat in port. */
    val alpha: Float,
    /** 0 → 1 over [LINGER_TURN]: how far the cross-fade into the mirrored outline has come. */
    val turn: Float,
)

/**
 * The boat to draw lingering, or null: the latest of the engine's
 * `departing`, unless it would be within TRACK_OVERLAP of a drawn boat
 * anywhere on its way (the next boat in at the berth: the lowest priority on
 * the track). [boats] are the drawn boats, [buoyX] the buoy's center.
 */
fun footLinger(
    track: Track,
    boats: List<FootBoat>,
    buoyX: Float?,
    xDock: Float,
): FootLinger? {
    val room = buoyX?.let { xDock - (it + TRACK_PASS_GAP.toFloat()) } ?: LINGER_DRIFT
    val drift = room.coerceIn(0f, LINGER_DRIFT)
    val overlap = TRACK_OVERLAP.toFloat()
    val beside = boats.any { it.x > xDock - drift - overlap && it.x < xDock + overlap }
    return track.departing
        .lastOrNull()
        ?.takeIf { !beside }
        ?.let { FootLinger(it.sailingId, it.departedAt, it.lingerUntil, xDock, drift) }
}

/**
 * Where [l] is at the clock provider's [now], or null outside its window: it
 * pulls out from the berth over its first [LINGER_DRIFT_SECONDS] (so open
 * water shows between it and the pier almost at once), is never drawn above
 * [LINGER_OPACITY], and fades over its last minute. Back from the background
 * it is wherever [now] puts it, with no replay. Under Remove animations
 * ([reduce]) it stands at its full drift, already turned and dimmed, and is
 * gone at once at lingerUntil.
 */
fun lingerPose(
    l: FootLinger,
    now: Instant,
    reduce: Boolean,
): LingerPose? {
    val window = Duration.between(l.departedAt, l.lingerUntil).toMillis().toFloat()
    val gone = Duration.between(l.departedAt, now).toMillis().toFloat()
    val left = window - gone
    return when {
        now < l.departedAt || now >= l.lingerUntil -> {
            null
        }

        reduce -> {
            LingerPose(l.xDock - l.drift, LINGER_OPACITY, 1f)
        }

        else -> {
            LingerPose(
                x = l.xDock - l.drift * lingerOut(gone / MILLIS),
                alpha = LINGER_OPACITY * (left / LINGER_FADE.toMillis()).coerceIn(0f, 1f),
                turn = (gone / LINGER_TURN.toMillis()).coerceIn(0f, 1f),
            )
        }
    }
}

private const val MILLIS = 1000f

/** The integral of the ease's (1 − p)² is a cube over this. */
private const val CUBE = 3f
