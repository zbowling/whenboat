// The answer panel's track as the main screen draws it (DRAFT spec
// docs/design/studies/motion/spec-draft.md, revision 2, §2–§9). Pure: the
// engine's Track (which boats, how many whole minutes each is from the pier,
// which is likely boarding) turned into what the foot draws at a width. Each
// boat is a sailing in the timetable, never a vessel's position; nothing here
// reads a clock.
package dev.whenboat.app.ui

import dev.whenboat.core.engine.BoatReach
import dev.whenboat.core.engine.BoatRole
import dev.whenboat.core.engine.TRACK_DOCK_INSET
import dev.whenboat.core.engine.Track
import dev.whenboat.core.engine.TrackBoardingGlyph
import dev.whenboat.core.engine.TrackMode
import dev.whenboat.core.engine.TrackVariant
import dev.whenboat.core.engine.trackLayout
import java.time.Duration
import java.time.Instant
import kotlin.math.abs
import kotlin.math.atan
import kotlin.math.floor

/** The track under the shown answer, with what the view needs to animate it honestly. */
data class TrackUi(
    val track: Track,
    /** The pair it is for: a different pair cross-fades the boats, never sails them off. */
    val routeKey: String,
    /** The clock provider's instant the track (and the answer) was computed at. */
    val at: Instant,
    /**
     * The earlier of the answer's nextTextChange and track.nextChange: the
     * shown answer is valid until then, and the ambient settles once an update
     * is [VALID_GRACE] late (spec §7). Null: nothing will change.
     */
    val validUntil: Instant?,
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
        /** Tilt follows a quarter of the wave's slope: at most about 2° (spec §7). */
        const val TILT = 0.25
    }
}

/** How a boat on the track is drawn (spec §2.4). */
enum class BoatLook {
    /** The mark, solid: the one boat the number is for (WhenBoat `ink` with its dash; Woodstock yellow), or the resting boat. */
    Solid,

    /** The mark as an `ink2` outline on `panel`: a sailing you're past your leave time for. */
    Outline,

    /**
     * Woodstock's later-sailing mark: the whole mark again, small (70 %) and
     * as an `ink2` outline with no fill, so it reads as "the next one coming"
     * (owner feedback 2026-12-06: a hull alone read as a half-drawn boat).
     */
    Later,
}

/** One boat the foot should show, where the timetable puts it. */
data class FootBoat(
    /** The sailing id: the same boat changes its look, never becomes a new one. */
    val id: String,
    /** Its center, dp from the panel's leading edge. */
    val x: Float,
    val look: BoatLook,
    /** A confident `Can't walk…`: the outline is dashed. */
    val dashed: Boolean,
    /** When it sails off (retainUntil); the resting boat never does. */
    val departsAt: Instant,
    /** Seconds its bob runs behind the solid boat's, so two boats never move in lockstep. */
    val bobLag: Float,
    /** The engine's whole minutes from the pier: one fewer is a minute step (a glide); anything else is never a glide. */
    val minutes: Int = 0,
)

/** What the foot shows at one width, from the engine's track and layout. */
data class FootTarget(
    /** `countdown`: the pier, the buoy and the ambient. `rest`: only the v3 resting boat, still. */
    val countdown: Boolean,
    val boats: List<FootBoat>,
    /** The buoy's center (your leave-by), or null when it isn't drawn. */
    val buoyX: Float?,
    val xDock: Float,
    /**
     * What maps minutes to x (the engine's windowMinutes and leaveMarkMinutes):
     * when either changes (a location estimate, a timing edit), every boat's
     * place is remapped, and that is shown as a cross-fade, never a glide.
     */
    val scale: TrackScale,
    val routeKey: String,
    val at: Instant,
    /** `Likely boarding` (no time), at the berth; null when no boat is likely boarding. */
    val label: String?,
    /** The engine's glyph drawn before [label] (a warning sign); null exactly when [label] is. */
    val glyph: TrackBoardingGlyph? = null,
    /** The boat that just left, lingering on its way out (spec §17.2); null when none is drawn. */
    val linger: FootLinger? = null,
    /** Every sailing the timetable says has just left (the engine's `track.departing`): none of them sails off. */
    val departing: Set<String> = emptySet(),
)

// ---- Poses (owner decision 2026-12-06, the glyph board's rules) ---------------------
// Where the buoy and the boats sit is the engine's layout (the boat's bow at the buoy at
// `Leave now`, the buoy clear of the docked boat). The view adds the departing fade.

/** A departing boat fades out over this distance past the berth: it never passes opaque behind the pier. */
const val SAIL_OFF_FADE = 12f

/** A departing boat's opacity [past] dp beyond the berth: 1 − past / 12, gone after 12. */
fun sailOffAlpha(past: Float): Float = (1f - past / SAIL_OFF_FADE).coerceIn(0f, 1f)

/** The track's minutes-to-x mapping, as far as the engine sets it. */
data class TrackScale(
    val windowMinutes: Int,
    val leaveMarkMinutes: Int?,
)

/**
 * Whether a boat whose place changed glides there (the 1.2 s minute step):
 * only when its minutes dropped or rose by exactly one on an unchanged scale.
 * More than a minute at once (back from the background, new data), or the same
 * minutes on a new scale (the buoy moved), cross-fades in place instead:
 * nothing crosses the track faster than the timetable does (spec §1). The same
 * rule as Apple's `TrackScene.glides`.
 */
fun glides(
    fromMinutes: Int,
    toMinutes: Int,
    from: TrackScale,
    to: TrackScale,
): Boolean = from == to && abs(toMinutes - fromMinutes) == 1

/**
 * Whether the panel's width changed between two targets (rotation, split
 * screen, a resized window): everything is then put in its new place at once,
 * with no glide, ghost or fade across the resized panel (spec §8). The same
 * rule as Apple's relayout in `TrackScene.apply`.
 */
fun relaid(
    from: FootTarget,
    to: FootTarget,
): Boolean = abs(to.xDock - from.xDock) > RELAID_DP

private const val RELAID_DP = 0.5f

/** The resting boat's id: the v3 boat in `rest`, which means nothing. */
const val REST_BOAT = "rest"

/**
 * The boats, buoy and label for [ui] on a foot [widthDp] wide. Only the glyphs
 * the engine's layout draws at that width are listed (a lower-priority boat
 * within 44 dp of one drawn isn't); WhenBoat never draws the next boat, and
 * Woodstock draws it as its later-sailing mark.
 */
fun footTarget(
    ui: TrackUi,
    widthDp: Float,
    variant: TrackVariant,
): FootTarget {
    val t = ui.track
    val layout = trackLayout(t, widthDp.toDouble(), variant)
    val xDock = (widthDp - TRACK_DOCK_INSET).toFloat()
    if (t.mode == TrackMode.Rest) return restTarget(ui, widthDp)
    val placed = layout.boats.associateBy { it.sailingId }
    val boats =
        t.boats.mapNotNull { b ->
            val at = placed[b.sailingId]?.takeIf { it.drawn } ?: return@mapNotNull null
            val look = lookOf(b.role)
            val lag = bobLag(look)
            val dashed = b.role == BoatRole.PastLeave && b.reach == BoatReach.Cannot
            FootBoat(b.sailingId, at.x.toFloat(), look, dashed, b.departsAt, lag, b.minutesToDock)
        }
    val buoyX = layout.buoyX?.toFloat()
    return FootTarget(
        countdown = true,
        boats = boats,
        buoyX = buoyX,
        xDock = xDock,
        scale = TrackScale(t.windowMinutes, t.leaveMarkMinutes),
        routeKey = ui.routeKey,
        at = ui.at,
        label = t.boarding?.label,
        glyph = t.boarding?.glyph,
        linger = footLinger(t, boats, buoyX, xDock),
        departing = t.departing.map { it.sailingId }.toSet(),
    )
}

/**
 * The foot at rest: the v3 resting boat (`ink`, at the berth, which means
 * nothing), no pier, no buoy, no label. It is what `rest` draws, and what any
 * track draws once its answer is no longer current ([TrackUi.currentAt] false:
 * the update at validUntil is more than 2 s late), so a stalled timer never
 * leaves a boat at the pier under `Likely boarding` beside a stale number
 * (spec §7, "Settle and resume").
 */
fun restTarget(
    ui: TrackUi,
    widthDp: Float,
): FootTarget =
    FootTarget(
        countdown = false,
        boats = listOf(FootBoat(REST_BOAT, (widthDp - TRACK_DOCK_INSET).toFloat(), BoatLook.Solid, false, Instant.MAX, 0f)),
        buoyX = null,
        xDock = (widthDp - TRACK_DOCK_INSET).toFloat(),
        scale = TrackScale(ui.track.windowMinutes, ui.track.leaveMarkMinutes),
        routeKey = ui.routeKey,
        at = ui.at,
        label = null,
    )

/**
 * How long after its departure a boat that just left still sails off; one gone
 * longer (back from the background) is simply gone. The same 10 s as Apple's
 * `TrackScene.sailOffWindow` (fixtures `motion.SAIL_OFF_WINDOW_SECONDS`).
 * Since spec §17.2 a boat that left turns into the lingering outline instead
 * ([FootTarget.linger]) or, when none is drawn for it (the next boat is
 * already in at the berth), fades where it is: nothing in
 * [FootTarget.departing] sails off. It is also how long after a departure the
 * turn still plays.
 */
val SAIL_OFF_WINDOW: Duration = Duration.ofSeconds(SAIL_OFF_SECONDS)

const val SAIL_OFF_SECONDS = 10L

/** Whether a boat that left the track at [at] departed just now (it sails off) rather than leaving the board (it fades). */
fun departedJustNow(
    departsAt: Instant,
    at: Instant,
): Boolean = !at.isBefore(departsAt) && Duration.between(departsAt, at) < SAIL_OFF_WINDOW

/**
 * Whether the ambient ("the clock is running", spec §7) may run: the track
 * counts down, motion isn't removed, the rider hasn't turned Wave motion off,
 * the foot is on screen with nothing over it, Battery Saver is off, and the
 * shown answer is still current. [allowed] is everything the activity knows
 * (Wave motion, no sheet or dialog, not Battery Saver).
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

/** How a boat that is no longer drawn goes (spec §6, §17.2). */
enum class Leaving {
    /** It departed just now and lingers: it cross-fades in place into the mirrored outline (the turn). */
    Turn,

    /**
     * It departed and the timetable still has it on the water, but no outline is drawn for it (the next boat
     * is in beside the berth) or the turn's moment has passed: it fades where it is. It never sails off.
     */
    Departed,

    /** It departed just now and the track has no `departing` for it: the old sail-off, gone within 12 dp. */
    SailOff,

    /** It left the board (cancelled, skips the stop): it fades where it is. */
    Board,

    /** Another pair or mode is shown: everything cross-fades. */
    Swap,
}

/** How the boat [id] (departing at [departsAt]) leaves when the foot goes to [t]; [swap] is a flip, a route change or rest. */
fun leaving(
    id: String,
    departsAt: Instant,
    t: FootTarget,
    swap: Boolean,
): Leaving =
    when {
        swap -> Leaving.Swap
        t.linger?.id == id && departedJustNow(departsAt, t.at) -> Leaving.Turn
        id in t.departing -> Leaving.Departed
        departedJustNow(departsAt, t.at) -> Leaving.SailOff
        else -> Leaving.Board
    }
