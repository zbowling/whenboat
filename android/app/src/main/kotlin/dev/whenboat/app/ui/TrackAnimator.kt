// How the track moves (docs/design/track-continuum.md): one GlyphAnim per boat
// and the buoy, taken from the engine's targets by the rules in TrackModel.kt.
// x belongs to the timetable, the buoy to the mode.
package dev.whenboat.app.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationVector1D
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.EaseInOut
import androidx.compose.animation.core.EaseOut
import androidx.compose.animation.core.Easing
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancelChildren
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.time.Instant
import kotlin.math.PI
import kotlin.math.cos

private const val DRAW_ON_MS = 700
internal const val MARKERS_IN_MS = 400
internal const val MARKERS_DELAY_MS = 300
private const val PIER_MS = 250

/** A minute step: `cubic-bezier(.45, 0, .55, 1)`. */
@Suppress("MagicNumber")
private val StepEasing = CubicBezierEasing(.45f, 0f, .55f, 1f)

/** The buoy's slide: sine ease-in-out, the curve continuumLookDelay inverts. */
private val SineInOut = Easing { HALF - HALF * cos(PI.toFloat() * it) }

private const val HALF = 0.5f

@Stable
internal class GlyphAnim(
    first: FootGlyph,
    alpha: Float,
) {
    val id = first.id

    /** Its center: x belongs to the timetable, never to the ambient or the mode. */
    val x = Animatable(first.x)

    /** Its own fade in and out (entering, leaving, a plan change). */
    val alpha = Animatable(alpha)

    /** The engine's opacity: 1, or a departed boat's 0.55 then 0.32. */
    val opacity = Animatable(first.opacity)

    /** The look it is cross-fading from and to ([mix] 0 → 1). */
    var from by mutableStateOf(first.look)
    var to by mutableStateOf(first.look)
    val mix = Animatable(1f)

    /** Where the look it fades from stays, when the change moves its center (a bead becoming a hull); null: with [x]. */
    var fromX by mutableStateOf<Float?>(null)

    var departed by mutableStateOf(first.departed)
    var departsAt: Instant = first.departsAt

    /** The target it was last given: the next decides a glide, a slide or a cross-fade. */
    var glyph: FootGlyph = first

    /** A fade out in progress; it is removed when done. */
    var leaving: Job? = null

    /** A catch-up: the old place fades as the new one fades in. */
    var ghostX by mutableFloatStateOf(first.x)
    val ghost = Animatable(0f)

    /** The tap's 2 s: its bob and its rock, never its x. */
    val wobble = Wobble()

    /** Where it is drawn at the clock provider's [now]: a departed boat drifts out under the pier. */
    fun drawnX(now: Instant): Float = x.value + if (departed) departedDrift(departsAt, now) else 0f
}

/** Every motion on the rail, from the engine's targets: x belongs to the timetable, the buoy to the mode. */
@Stable
internal class TrackAnimator(
    private val scope: CoroutineScope,
    first: FootTarget,
    reduce: Boolean,
    entrance: Boolean,
) {
    val glyphs = mutableStateListOf<GlyphAnim>()

    /** Every transition in flight is a child of this, so a new width or Remove animations can end them all. */
    private val motions = SupervisorJob(scope.coroutineContext[Job])
    private val fadeIn = entrance && first.countdown && !reduce

    /** The cold launch's entrance is still owed: this activity has shown no rail that counts down yet. */
    private var owed = entrance && !first.countdown

    /** The cold launch's staged entrance: the label fades in with the boats and the markers. */
    var entering by mutableStateOf(fadeIn)
        private set
    val reveal = Animatable(if (fadeIn) 0f else 1f)
    val pier = Animatable(if (first.countdown && !fadeIn) 1f else 0f)
    val buoyX = Animatable(first.buoyX ?: 0f)
    val buoy = Animatable(if (first.buoyX != null && !fadeIn) 1f else 0f)

    /** A plan change or another pair: the old buoy fades where it was while the new one fades in at its place. */
    var buoyGhostX by mutableFloatStateOf(first.buoyX ?: 0f)
    val buoyGhost = Animatable(0f)

    /** The buoy's tap: it borrows a bob for its 2 s. */
    val buoyWobble = Wobble()

    /** Some glyph is wobbling: the foot runs frames for it. */
    var wobbling by mutableStateOf(false)
        private set
    private var last = first

    init {
        first.glyphs.forEach { glyphs += GlyphAnim(it, if (fadeIn) 0f else 1f) }
        if (fadeIn) enter(first)
    }

    /** Starts one transition, as a child of [motions]. */
    private fun start(block: suspend CoroutineScope.() -> Unit): Job = scope.launch(motions, block = block)

    /**
     * The cold launch: the wave draws on, then the glyphs, buoy and pier fade
     * in where they are. Nothing glides in. [t]'s glyphs are already in
     * [glyphs] at alpha 0; the pier, buoy and wave start from nothing.
     */
    private fun enter(t: FootTarget) {
        entering = true
        val markers = tween<Float>(MARKERS_IN_MS, MARKERS_DELAY_MS, EaseOut)
        start {
            reveal.snapTo(0f)
            reveal.animateTo(1f, tween(DRAW_ON_MS, easing = EaseOut))
        }
        start {
            pier.snapTo(0f)
            pier.animateTo(1f, markers)
        }
        start {
            buoyGhost.snapTo(0f)
            buoy.snapTo(0f)
            val x = t.buoyX ?: return@start
            buoyX.snapTo(x)
            buoy.animateTo(1f, markers)
        }
        val ids = t.glyphs.map { it.id }.toSet()
        glyphs.filter { it.id in ids }.forEach { g -> start { g.alpha.animateTo(1f, markers) } }
    }

    /** A tap on the glyph [id] or the buoy ([BUOY_SPOT]): its 2 s of wobble, restarted by another tap. Never its x. */
    fun tap(id: String) {
        val w = if (id == BUOY_SPOT) buoyWobble else glyphs.firstOrNull { it.id == id && it.leaving == null }?.wobble
        w ?: return
        w.tap()
        wobbling = true
    }

    /** One frame of every wobble; false once none is left. */
    fun wobble(seconds: Float): Boolean {
        buoyWobble.advance(seconds)
        glyphs.forEach { it.wobble.advance(seconds) }
        wobbling = buoyWobble.active || glyphs.any { it.wobble.active }
        return wobbling
    }

    private fun to(
        a: Animatable<Float, AnimationVector1D>,
        value: Float,
        ms: Int,
        reduce: Boolean,
    ) {
        start { if (reduce) a.snapTo(value) else a.animateTo(value, tween(ms, easing = EaseInOut)) }
    }

    /** Moves to [t]; returns what kind of change it was (null: the same target). */
    fun update(
        t: FootTarget,
        reduce: Boolean,
    ): FootChange? {
        if (t == last) {
            if (reduce) finish()
            return null
        }
        val prev = last
        last = t
        val change = footChange(prev, t)
        if (change == FootChange.Place) {
            if (t.countdown) owed = false
            place(t)
        } else if (!entered(t, reduce)) {
            change(prev, t, change, reduce)
        }
        return change
    }

    /** The first rail that counts down after a foot at rest: the cold launch's entrance, when it is still owed. */
    private fun entered(
        t: FootTarget,
        reduce: Boolean,
    ): Boolean {
        val enters = t.countdown && owed && !reduce
        if (t.countdown) owed = false
        if (enters) {
            // The resting boat cross-fades out while the wave draws on.
            glyphs.filter { it.leaving == null }.forEach { leave(it) }
            t.glyphs.forEach { glyphs += GlyphAnim(it, 0f) }
            enter(t)
        }
        return enters
    }

    /** A minute, a mode switch, a departure, new data, a plan change, another pair, into or out of rest. */
    private fun change(
        prev: FootTarget,
        t: FootTarget,
        change: FootChange,
        reduce: Boolean,
    ) {
        if (reduce) start { reveal.snapTo(1f) }
        to(pier, if (t.countdown) 1f else 0f, PIER_MS, reduce)
        buoy(change, prev.buoyX, t.buoyX, reduce)
        val beat = slideBeat(prev, t)
        val wanted = t.glyphs.map { it.id }.toSet()
        for (g in t.glyphs) {
            val a = glyphs.lastOrNull { it.id == g.id }
            if (a == null) {
                val n = GlyphAnim(g, 0f)
                glyphs += n
                // A glyph appears where the timetable puts it (entering the window, new data, another pair).
                val ms = if (reduce || change == FootChange.Swap) PLAN_FADE_MS else ENTER_FADE_MS
                start { n.alpha.animateTo(1f, tween(ms, easing = EaseOut)) }
            } else {
                apply(a, g, glyphMotion(change, a.glyph, g, reduce, beat))
            }
        }
        glyphs.filter { it.id !in wanted && it.leaving == null }.forEach { leave(it) }
    }

    /** Everything where [t] puts it, at once: whatever was in flight ends, and nothing glides, ghosts or fades. */
    private fun place(t: FootTarget) {
        motions.cancelChildren()
        glyphs.clear()
        t.glyphs.forEach { glyphs += GlyphAnim(it, 1f) }
        start {
            reveal.snapTo(1f)
            pier.snapTo(if (t.countdown) 1f else 0f)
            buoyGhost.snapTo(0f)
            t.buoyX?.let { buoyX.snapTo(it) }
            buoy.snapTo(if (t.buoyX != null) 1f else 0f)
        }
    }

    private fun buoy(
        change: FootChange,
        from: Float?,
        x: Float?,
        reduce: Boolean,
    ) {
        when (buoyMove(change, from, x, reduce)) {
            BuoyMove.Stay -> {
                if (x != null) to(buoy, 1f, REDUCED_FADE_MS, reduce)
            }

            BuoyMove.Snap -> {
                start {
                    x?.let { buoyX.snapTo(it) }
                    buoy.snapTo(if (x != null) 1f else 0f)
                }
            }

            // A mode switch: only the buoy moves, 600 ms, sine ease-in-out.
            BuoyMove.Slide -> {
                start { buoyX.animateTo(x ?: buoyX.value, tween(BUOY_SLIDE_MS, easing = SineInOut)) }
                to(buoy, 1f, REDUCED_FADE_MS, reduce)
            }

            // It appears; or under Remove animations a mode switch fades it in at its new place (200 ms).
            BuoyMove.FadeIn -> {
                start {
                    buoyGhost.snapTo(0f)
                    buoyX.snapTo(x ?: buoyX.value)
                    buoy.snapTo(0f)
                    buoy.animateTo(1f, tween(REDUCED_FADE_MS, easing = EaseInOut))
                }
            }

            BuoyMove.FadeOut -> {
                start { buoy.animateTo(0f, tween(REDUCED_FADE_MS, easing = EaseInOut)) }
            }

            // Another pair or plan: a cross-fade, never a slide.
            BuoyMove.CrossFade -> {
                start {
                    buoyGhostX = buoyX.value
                    buoyGhost.snapTo(buoy.value)
                    buoyX.snapTo(x ?: buoyX.value)
                    buoy.snapTo(0f)
                    launch { buoyGhost.animateTo(0f, tween(PLAN_FADE_MS, easing = EaseInOut)) }
                    buoy.animateTo(1f, tween(PLAN_FADE_MS, easing = EaseInOut))
                }
            }
        }
    }

    private fun apply(
        a: GlyphAnim,
        g: FootGlyph,
        m: GlyphMotion,
    ) {
        a.leaving?.let { job ->
            // It was fading out (the clock went back, the crowding rule draws it again): back where it is.
            job.cancel()
            a.leaving = null
            start { a.alpha.animateTo(1f, tween(REDUCED_FADE_MS, easing = EaseInOut)) }
        }
        val oldX = a.x.value
        when (m.x) {
            XMove.Stay -> {}

            XMove.Jump -> {
                start { a.x.snapTo(g.x) }
            }

            // The minute step (or the departure past the berth): a 1.2 s glide, landing with the number.
            XMove.Glide -> {
                start { a.x.animateTo(g.x, tween(STEP_GLIDE_MS, easing = StepEasing)) }
            }

            // More than a minute at once, or a plan change: cross-fade to the current place, never a glide.
            XMove.CatchUp -> {
                a.ghostX = oldX
                start {
                    a.ghost.snapTo(a.alpha.value)
                    a.ghost.animateTo(0f, tween(PLAN_FADE_MS, easing = EaseInOut))
                }
                start {
                    a.x.snapTo(g.x)
                    a.alpha.snapTo(0f)
                    a.alpha.animateTo(1f, tween(PLAN_FADE_MS, easing = EaseInOut))
                }
            }
        }
        m.look?.let { f ->
            // The same boat, a new look: at the buoy's crossing on a mode switch, as the leave-by passes otherwise.
            a.from = a.to
            a.to = g.look
            a.fromX = if (m.x == XMove.Jump) oldX else null
            start {
                a.mix.snapTo(0f)
                if (f.delayMs > 0) delay(f.delayMs.toLong())
                if (f.ms > 0) a.mix.animateTo(1f, tween(f.ms, easing = EaseInOut)) else a.mix.snapTo(1f)
                a.fromX = null
            }
        }
        if (g.opacity != a.glyph.opacity) start { a.opacity.animateTo(g.opacity, tween(m.opacityMs, easing = EaseInOut)) }
        a.departed = g.departed
        a.departsAt = g.departsAt
        a.glyph = g
    }

    /** A glyph no longer drawn (it left the window, the crowding rule, another pair): it fades where it is. */
    private fun leave(a: GlyphAnim) {
        a.leaving =
            start {
                a.alpha.animateTo(0f, tween(PLAN_FADE_MS, easing = EaseInOut))
                glyphs.remove(a)
            }
    }

    /** Remove animations turned on: everything at its end state at once. */
    private fun finish() {
        glyphs.filter { it.leaving != null }.forEach {
            it.leaving?.cancel()
            glyphs.remove(it)
        }
        // No wobble under Remove animations: one in flight stops where the water is.
        buoyWobble.stop()
        glyphs.forEach { it.wobble.stop() }
        start {
            reveal.snapTo(1f)
            pier.snapTo(pier.targetValue)
            buoyX.snapTo(buoyX.targetValue)
            buoy.snapTo(buoy.targetValue)
            buoyGhost.snapTo(0f)
            glyphs.forEach { g ->
                g.x.snapTo(g.glyph.x)
                g.alpha.snapTo(1f)
                g.opacity.snapTo(g.glyph.opacity)
                g.mix.snapTo(1f)
                g.fromX = null
                g.ghost.snapTo(0f)
            }
        }
    }
}
