// The answer panel's track as the main screen draws it: the stable rail
// (docs/design/track-continuum.md, approved 2026-12-08). Pure: the engine's
// Rail (which sailings, their roles, looks, minutes and captions) and its
// layout turned into what the foot draws at a width, and how the foot moves
// from one to the next. The wave is a ruler of time: each boat is a sailing in
// the timetable, never a vessel's position, and a mode switch moves only the
// buoy. Nothing here reads a clock.
package dev.whenboat.app.ui

import dev.whenboat.core.engine.CONTINUUM_SLIDE_MIN_POINTS
import dev.whenboat.core.engine.GlyphLook
import dev.whenboat.core.engine.Rail
import dev.whenboat.core.engine.RailCaption
import dev.whenboat.core.engine.RailMark
import dev.whenboat.core.engine.RailRole
import dev.whenboat.core.engine.TRACK_BERTH_INSET
import dev.whenboat.core.engine.TRACK_BOW_TO_CENTER
import dev.whenboat.core.engine.TRACK_LINGER_MINUTES
import dev.whenboat.core.engine.TrackBoarding
import dev.whenboat.core.engine.TrackBoardingGlyph
import dev.whenboat.core.engine.TrackMode
import dev.whenboat.core.engine.continuumLayout
import dev.whenboat.core.engine.continuumLightHop
import dev.whenboat.core.engine.continuumLookDelay
import java.time.Duration
import java.time.Instant
import kotlin.math.abs
import kotlin.math.atan
import kotlin.math.floor
import kotlin.math.roundToInt

/** The rail under the shown answer, with what the view needs to animate it honestly. */
data class TrackUi(
    val rail: Rail,
    /** The resting `⚠ Likely boarding` label at the berth (the engine's track.boarding), or null. */
    val boarding: TrackBoarding?,
    /**
     * The pair, the window W and the plan's own minutes (margin, the typed
     * time): a change is a plan change, and the whole rail cross-fades
     * (spec §3.1). A mode switch never changes it: it moves only the buoy.
     */
    val railKey: String,
    /** The clock provider's instant the rail (and the answer) was computed at. */
    val at: Instant,
    /**
     * The earlier of the answer's nextTextChange and the rail's nextChange:
     * the shown answer is valid until then, and the ambient settles once an
     * update is [VALID_GRACE] late. Null: nothing will change.
     */
    val validUntil: Instant?,
    /**
     * Every caption the lane is sized for (spec §5): the engine's
     * captionWidest, and the buoy's in every mode the picker offers. A tap, a
     * mode switch or a minute step then never moves the rows.
     */
    val laneCaptions: List<RailCaption> = rail.captionWidest,
)

/** How late the update at [TrackUi.validUntil] may be before the ambient settles. */
val VALID_GRACE: Duration = Duration.ofSeconds(2)

/** Whether the shown answer is still current at the clock provider's [now]: the ambient runs only then. */
fun TrackUi.currentAt(now: Instant): Boolean = validUntil == null || now < validUntil.plus(VALID_GRACE)

/**
 * The v3 wave (tokens.md): a 390 × 34 box stretched to the panel's width, the
 * line `M0 22 C40 22 60 14 100 14 S160 22 200 22 …`. It is periodic every 200
 * units, trough (y 22) at 0 and crest (y 14) at 100, so it can drift; phase 0
 * is the v3 path.
 */
object WaveShape {
    const val WIDTH = 390f
    const val HEIGHT = 34f
    const val PERIOD = 200f
    const val HALF = 100f
    const val TROUGH = 22f
    const val CREST = 14f

    /** The first control point's x and the second's, on each half of a period. */
    const val C1 = 40f
    const val C2 = 60f

    private const val BISECT = 18

    /** A cubic Bézier's middle weights: 3(1 − t)²t and 3(1 − t)t². */
    private const val CUBIC = 3

    private fun bx(t: Float): Float {
        val m = 1 - t
        return CUBIC * m * m * t * C1 + CUBIC * m * t * t * C2 + t * t * t * HALF
    }

    /** The line's y (box units, 0 at the top) at [u] box units, at phase 0. */
    fun y(u: Float): Float {
        val m = ((u % PERIOD) + PERIOD) % PERIOD
        val rising = m < HALF
        val local = if (rising) m else m - HALF
        var lo = 0f
        var hi = 1f
        repeat(BISECT) {
            val mid = (lo + hi) / 2
            if (bx(mid) < local) lo = mid else hi = mid
        }
        val t = (lo + hi) / 2
        val mt = 1 - t
        val y0 = if (rising) TROUGH else CREST
        val y1 = if (rising) CREST else TROUGH
        return y0 * mt * mt * mt + CUBIC * y0 * mt * mt * t + CUBIC * y1 * mt * t * t + y1 * t * t * t
    }
}

/**
 * The wave on a foot [width] dp wide, drifted [phase] units toward the pier
 * (rightward; the box is stretched horizontally only, so one unit of height is
 * one dp).
 */
class WaveAt(
    private val width: Float,
    private val phase: Float,
) {
    private val unitsPerDp = WaveShape.WIDTH / width

    /** The line's y in dp from the wave box's top, at [x] dp. */
    fun y(x: Float): Float = WaveShape.y(x * unitsPerDp - phase)

    /** The tilt a boat at [x] takes: 0.25 × the local slope, in degrees (bow up on a rising slope). */
    fun tilt(x: Float): Float = (TILT * Math.toDegrees(atan(((y(x + 1) - y(x - 1)) / 2).toDouble()))).toFloat()

    companion object {
        /** Tilt follows a quarter of the wave's slope: at most about 2°. */
        const val TILT = 0.25
    }
}

/** How a glyph on the rail is drawn (spec §4, the looks table). */
enum class FootLook {
    /** The mark, solid: your boat, the one the number is for (WhenBoat `ink` with its dash; Woodstock yellow), or the resting boat. */
    Solid,

    /** The mark as an `ink2` outline on `panel`: a later option, or the boat waiting at the rail's start. */
    Outline,

    /** Woodstock's later sailing: the whole mark again, small (70 %), an `ink2` outline with no fill. */
    Later,

    /** The same outline, dashed: not for you any more (past your leave time, likely boarding, departed). */
    Dashed,

    /** A crowded later or parked boat: a small `ink2` dot in its own time place. */
    Bead,

    /** A crowded boat past your leave time: a small dashed ring in its own time place. */
    Ring,
}

/** One glyph the foot draws, where the engine's layout puts it. */
data class FootGlyph(
    /** The sailing id: the same boat changes its look across a mode switch, never becomes a new one. */
    val id: String,
    val look: FootLook,
    /** Its leading (pier-side) edge, dp from the panel's leading edge. */
    val bow: Float,
    /** Its center. */
    val x: Float,
    /** 1, or a departed boat's 0.55 then 0.32. */
    val opacity: Float = 1f,
    /** The engine's whole minutes from the pier: one fewer is a minute step (a glide). */
    val minutes: Int = 0,
    /** It has left: it sails on under the pier, drifts out and fades. */
    val departed: Boolean = false,
    val departsAt: Instant = Instant.MAX,
    /** The answer's boat: drawn in front of the others. */
    val primary: Boolean = false,
)

/** What the foot shows at one width, from the engine's rail and layout. */
data class FootTarget(
    /** `countdown`: the pier, the buoy, the rail and the ambient. `rest`: only the v3 resting boat, still. */
    val countdown: Boolean,
    /** Every drawn glyph, in the rail's (departure) order. */
    val glyphs: List<FootGlyph>,
    /** The buoy's center (your cut-off), or null when it isn't drawn. */
    val buoyX: Float?,
    /** The docked boat's bow: where the pier starts. */
    val xBerth: Float,
    val railKey: String,
    val at: Instant,
    /** `Likely boarding` (no time), at the berth; null when no boat is likely boarding. */
    val label: String? = null,
    /** The engine's glyph drawn before [label] (a warning sign); null exactly when [label] is. */
    val glyph: TrackBoardingGlyph? = null,
    /** The engine's captions and spoken sentences, in accessibility order, for the drawn glyphs and a drawn buoy only. */
    val marks: List<RailMark> = emptyList(),
    /** `Today's boats on the timetable. Their places aren't tracked.` */
    val groupLabel: String = "",
) {
    /** The docked boat's center. */
    val xDock: Float get() = xBerth - TRACK_BOW_TO_CENTER.toFloat()

    fun mark(id: String): RailMark? = marks.firstOrNull { it.id == id }
}

/** The resting boat's id: the v3 boat in `rest`, which means nothing. */
const val REST_BOAT = "rest"

private fun GlyphLook.foot(woodstock: Boolean): FootLook =
    when (this) {
        GlyphLook.Solid -> FootLook.Solid
        GlyphLook.Outline -> if (woodstock) FootLook.Later else FootLook.Outline
        GlyphLook.Dashed, GlyphLook.Gone -> FootLook.Dashed
        GlyphLook.Bead -> FootLook.Bead
        GlyphLook.Ring -> FootLook.Ring
    }

/**
 * The glyphs, buoy and label for [ui] on a foot [widthDp] wide: the engine's
 * [continuumLayout], time only, the same in every mode. Below 240 dp, or at
 * rest, it is the v3 resting boat. Woodstock draws a later boat as its
 * later-sailing mark and its own boat yellow (the role tokens).
 */
fun footTarget(
    ui: TrackUi,
    widthDp: Float,
    woodstock: Boolean,
): FootTarget {
    val rail = ui.rail
    val layout = continuumLayout(rail, widthDp.toDouble())
    if (layout.still || rail.mode == TrackMode.Rest) return restTarget(ui, widthDp)
    val boats = rail.boats.associateBy { it.sailingId }
    val glyphs =
        layout.glyphs.filter { it.drawn }.map { g ->
            val b = boats.getValue(g.sailingId)
            FootGlyph(
                id = g.sailingId,
                look = g.look.foot(woodstock),
                bow = g.bow.toFloat(),
                x = g.x.toFloat(),
                opacity = g.opacity.toFloat(),
                minutes = b.minutesToDock,
                departed = b.role == RailRole.Departed,
                departsAt = b.departsAt,
                primary = b.role == RailRole.Primary,
            )
        }
    val buoyX = layout.buoyX?.toFloat()
    val drawn = glyphs.map { it.id }.toSet() + listOfNotNull(BUOY_SPOT.takeIf { buoyX != null })
    return FootTarget(
        countdown = true,
        glyphs = glyphs,
        buoyX = buoyX,
        xBerth = layout.xBerth.toFloat(),
        railKey = ui.railKey,
        at = ui.at,
        label = ui.boarding?.label,
        glyph = ui.boarding?.glyph,
        marks = rail.marks.filter { it.id in drawn },
        groupLabel = rail.groupLabel,
    )
}

/**
 * The foot at rest: the v3 resting boat (`ink`, at the berth, which means
 * nothing), no pier, no buoy, no label, nothing to tap or hear. It is what
 * `rest` draws, and what any rail draws once its answer is no longer current
 * ([TrackUi.currentAt] false: the update at validUntil is more than 2 s
 * late), so a stalled timer never leaves a boat at the pier beside a stale
 * number.
 */
fun restTarget(
    ui: TrackUi,
    widthDp: Float,
): FootTarget {
    val xBerth = widthDp - TRACK_BERTH_INSET.toFloat()
    val xDock = xBerth - TRACK_BOW_TO_CENTER.toFloat()
    return FootTarget(
        countdown = false,
        glyphs = listOf(FootGlyph(REST_BOAT, FootLook.Solid, xBerth, xDock)),
        buoyX = null,
        xBerth = xBerth,
        railKey = ui.railKey,
        at = ui.at,
    )
}

// ---- How the foot moves from one target to the next (spec §4) ------------------------

/** What kind of change a new target is. */
enum class FootChange {
    /** A new width (rotation, split screen): everything in its place at once. */
    Place,

    /** Another pair, a plan change, or into or out of rest: the whole rail cross-fades (200 ms). */
    Swap,

    /** The buoy moved (a mode switch, a new estimate): it slides 600 ms and the looks change as it crosses each bow. No boat moves. */
    Slide,

    /** The clock: a minute step, a leave-by passing, a departure, a boat entering or leaving the window. */
    Time,
}

private const val RELAID_DP = 0.5f

/** What kind of change [next] is after [prev]. */
fun footChange(
    prev: FootTarget,
    next: FootTarget,
): FootChange {
    val a = prev.buoyX
    val b = next.buoyX
    return when {
        abs(next.xBerth - prev.xBerth) > RELAID_DP -> FootChange.Place
        next.railKey != prev.railKey || next.countdown != prev.countdown -> FootChange.Swap
        a != null && b != null && abs(b - a) > CONTINUUM_SLIDE_MIN_POINTS -> FootChange.Slide
        else -> FootChange.Time
    }
}

/** How a glyph's place changes. */
enum class XMove {
    /** It stays where it is: what every boat does on a mode switch. */
    Stay,

    /** The minute step, or the departure past the berth: a 1.2 s glide. */
    Glide,

    /** A catchable bow held at the buoy's float moves with the sliding buoy (600 ms, the same ease). */
    Slide,

    /** More than a minute at once (back from the background, new data), or a plan change: a cross-fade in place. */
    CatchUp,

    /** Placed at once: Remove animations, or a look change that moves its center (a bead becoming a hull). */
    Jump,
}

/** A look change: it starts [delayMs] in and cross-fades over [ms]. */
data class LookFade(
    val delayMs: Int,
    val ms: Int,
)

data class GlyphMotion(
    val x: XMove,
    /** Null: the look doesn't change. */
    val look: LookFade?,
    /** How long a change of opacity (a departed boat's second minute) takes. */
    val opacityMs: Int,
)

/** The buoy's slide on a mode switch, from [fromX] to [toX]: when the light hops (seconds after it starts). */
data class SlideBeat(
    val fromX: Float,
    val toX: Float,
    val hopSeconds: Double,
)

/**
 * The slide [prev] → [next] makes, or null when it isn't one. The light hops
 * in one beat (spec §4): at the crossing of whichever of the old and new lit
 * boats the buoy passes, else at the slide's midpoint.
 */
fun slideBeat(
    prev: FootTarget,
    next: FootTarget,
): SlideBeat? {
    val from = prev.buoyX
    val to = next.buoyX
    if (footChange(prev, next) != FootChange.Slide || from == null || to == null) return null
    val old =
        prev.glyphs
            .firstOrNull { it.primary }
            ?.bow
            ?.toDouble() ?: Double.NaN
    val new =
        next.glyphs
            .firstOrNull { it.primary }
            ?.bow
            ?.toDouble() ?: Double.NaN
    return SlideBeat(from, to, continuumLightHop(from.toDouble(), to.toDouble(), old, new))
}

private const val X_EPSILON = 0.01f

/** A bead's center is 3 behind its bow and a hull's 19: a look change between them moves the center. */
private fun FootGlyph.offset() = bow - x

/**
 * How the glyph [prev] becomes [next] in a [change] (spec §4). On a mode
 * switch no boat moves: only a catchable bow held at the buoy's float near the
 * pier slides with the buoy, and a glyph the buoy crosses changes its look
 * over 250 ms from 125 ms before the buoy reaches its bow (the lit boats
 * together, at [beat]'s hop). Under Remove animations ([reduce]) places jump
 * and looks cross-fade over 200 ms.
 */
fun glyphMotion(
    change: FootChange,
    prev: FootGlyph,
    next: FootGlyph,
    reduce: Boolean,
    beat: SlideBeat? = null,
): GlyphMotion {
    val opacityMs = if (reduce || change != FootChange.Time) REDUCED_FADE_MS else ROLE_FADE_MS
    return GlyphMotion(xMove(change, prev, next, reduce), lookFade(change, prev, next, reduce, beat), opacityMs)
}

private fun xMove(
    change: FootChange,
    prev: FootGlyph,
    next: FootGlyph,
    reduce: Boolean,
): XMove {
    val moved = abs(next.x - prev.x) > X_EPSILON
    val reshaped = next.look != prev.look && abs(next.offset() - prev.offset()) > X_EPSILON
    val stepped = next.minutes == prev.minutes - 1 || (next.departed && !prev.departed)
    return when {
        !moved -> XMove.Stay
        reduce || reshaped || change == FootChange.Place -> XMove.Jump
        change == FootChange.Swap -> XMove.CatchUp
        stepped -> XMove.Glide
        change == FootChange.Slide && next.minutes == prev.minutes -> XMove.Slide
        else -> XMove.CatchUp
    }
}

private fun lookFade(
    change: FootChange,
    prev: FootGlyph,
    next: FootGlyph,
    reduce: Boolean,
    beat: SlideBeat?,
): LookFade? =
    when {
        next.look == prev.look -> null
        change == FootChange.Place -> LookFade(0, 0)
        reduce || change == FootChange.Swap -> LookFade(0, REDUCED_FADE_MS)
        change == FootChange.Slide && beat != null -> LookFade(lookDelayMs(prev, next, beat), LOOK_FADE_MS)
        else -> LookFade(0, ROLE_FADE_MS)
    }

private const val MS = 1000.0

/** When a crossed glyph's look starts changing: the light's hop for the lit boats, else as the buoy reaches its bow. */
private fun lookDelayMs(
    prev: FootGlyph,
    next: FootGlyph,
    beat: SlideBeat,
): Int {
    val lit = prev.look == FootLook.Solid || next.look == FootLook.Solid
    val crossed = continuumLookDelay(beat.fromX.toDouble(), beat.toX.toDouble(), next.bow.toDouble())
    val seconds = if (lit) beat.hopSeconds else crossed ?: beat.hopSeconds
    return (seconds * MS).roundToInt()
}

/** How the buoy changes. */
enum class BuoyMove {
    /** Nothing to do. */
    Stay,

    /** Placed at once (a new width, a sub-point change, Remove animations with nothing to show). */
    Snap,

    /** A mode switch: a 600 ms slide, sine ease-in-out. */
    Slide,

    /** It appears, or (Remove animations) fades in at its new place: 200 ms. */
    FadeIn,

    /** It goes: 200 ms. */
    FadeOut,

    /** Another pair or plan: the old one fades where it was while the new one fades in. */
    CrossFade,
}

/** How the buoy goes from [from] to [to] in a [change]. */
fun buoyMove(
    change: FootChange,
    from: Float?,
    to: Float?,
    reduce: Boolean,
): BuoyMove =
    when {
        from == null && to == null -> BuoyMove.Stay
        change == FootChange.Place -> BuoyMove.Snap
        to == null -> BuoyMove.FadeOut
        from == null -> BuoyMove.FadeIn
        change == FootChange.Swap -> if (abs(to - from) > X_EPSILON) BuoyMove.CrossFade else BuoyMove.Stay
        change == FootChange.Slide -> if (reduce) BuoyMove.FadeIn else BuoyMove.Slide
        abs(to - from) > X_EPSILON -> BuoyMove.Snap
        else -> BuoyMove.Stay
    }

// ---- The view rules (continuum.json `motion`, pinned in TrackModelTest), ms ---------

const val BUOY_SLIDE_MS = 600
const val LOOK_FADE_MS = 250
const val REDUCED_FADE_MS = 200
const val ROLE_FADE_MS = 600
const val STEP_GLIDE_MS = 1200
const val ENTER_FADE_MS = 300
const val PLAN_FADE_MS = 200
const val CAPTION_MS = 4000L
const val CAPTION_FADE_MS = 200
const val CAPTION_REWORD_MS = 250
const val CAPTION_REWORD_FROM = 0.25f

/** A tap goes to the nearest glyph along the track within this many dp. */
const val TAP_REACH = 36f

/** The caption is centred under its glyph, clamped this far in from the panel's sides. */
const val CAPTION_INSET = 16f

/** The buoy's `panel` halo, dp: it is drawn in front of missed and departed boats. */
const val BUOY_HALO = 3f

/** The row of the captioned sailing gets this much `blue`. */
const val ROW_ECHO_ALPHA = 0.08f

/** A departed boat drifts this far out under the pier over its [TRACK_LINGER_MINUTES]. */
const val DEPARTED_DRIFT = 10f

private val DEPARTED_WINDOW_MS = Duration.ofMinutes(TRACK_LINGER_MINUTES.toLong()).toMillis().toFloat()

/** How far a boat that left at [departsAt] has drifted out under the pier at [now]: 0 … 10 dp over its 2 minutes. */
fun departedDrift(
    departsAt: Instant,
    now: Instant,
): Float {
    val ms = Duration.between(departsAt, now).toMillis().toFloat()
    return DEPARTED_DRIFT * (ms / DEPARTED_WINDOW_MS).coerceIn(0f, 1f)
}

// ---- The ambient ---------------------------------------------------------------------

/**
 * Whether the ambient ("the clock is running") may run: the rail counts
 * down, motion isn't removed, the rider hasn't turned Wave motion off, the
 * foot is on screen with nothing over it, Battery Saver is off, and the shown
 * answer is still current. [allowed] is everything the activity knows (Wave
 * motion, no sheet or dialog, not Battery Saver).
 */
@Suppress("LongParameterList") // Each is one of the spec's run conditions, named at the call site.
fun ambientRuns(
    countdown: Boolean,
    reduceMotion: Boolean,
    allowed: Boolean,
    resumed: Boolean,
    onScreen: Boolean,
    current: Boolean,
): Boolean = countdown && !reduceMotion && allowed && resumed && onScreen && current

/** One wavelength (200 units) a minute, toward the pier. */
const val WAVE_SECONDS = 60f
const val DRIFT_UNITS_PER_SECOND = WaveShape.PERIOD / WAVE_SECONDS

/** The drift's phase after [seconds] at amplitude [k] (0 still … 1 running), wrapped to one period. */
fun drifted(
    phase: Float,
    seconds: Float,
    k: Float,
): Float {
    val p = phase + seconds * k * DRIFT_UNITS_PER_SECOND
    return p - WaveShape.PERIOD * floor(p / WaveShape.PERIOD)
}
