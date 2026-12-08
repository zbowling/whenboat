// The answer panel's foot as a track (DRAFT motion spec, revision 2:
// docs/design/studies/motion/spec-draft.md). Study C "Little voyage",
// trimmed as §16 recommends, with study B's outline boats and study A's
// fade-in-place at the switch. The pier and the buoy are the owner's picks of
// 2026-12-06: Dock 1 "Plank pier to shore" and Buoy 1 "Lamp buoy". Time runs
// left to right: each boat is a sailing in the timetable, stepping once a
// minute toward the pier on the frame the number changes; a lamp buoy marks
// your leave-by, and the boat's bow reaches it at `Leave now`; a boat likely
// boarding waits at the berth over its label, then pulls away and fades
// before it reaches the pier. While the answer is current the wave drifts
// toward the pier and the boats bob a little: the clock is running, never a
// boat's position. Decorative: TalkBack hears the panel's track.panelSpoken.
// Playful touches (spec §17, TrackPlayful.kt): a tapped boat or buoy wobbles
// for 2 s with a light haptic and a quiet splash, and a boat that has departed
// lingers as a mirrored outline, bow away from the pier, drifting out and
// fading: it has left, and nothing about it says it can still be caught.
package dev.whenboat.app.ui

import android.view.HapticFeedbackConstants
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationVector1D
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.EaseIn
import androidx.compose.animation.core.EaseInOut
import androidx.compose.animation.core.EaseOut
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.withInfiniteAnimationFrameNanos
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.isSpecified
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathNode
import androidx.compose.ui.graphics.vector.VectorGroup
import androidx.compose.ui.graphics.vector.VectorPath
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.graphics.vector.toPath
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onVisibilityChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.preferredFrameRate
import androidx.compose.ui.res.vectorResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import dev.whenboat.app.R
import dev.whenboat.app.Variant
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.capped
import dev.whenboat.core.engine.TRACK_DOCK_INSET
import dev.whenboat.core.engine.TRACK_MIN_WIDTH
import dev.whenboat.core.engine.TrackBoardingGlyph
import dev.whenboat.core.engine.TrackVariant
import dev.whenboat.core.engine.tr
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancelChildren
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import java.time.Duration
import java.time.Instant
import kotlin.math.roundToInt

// ---- Geometry (spec §2.1, §3, §4.4), dp ------------------------------------------

/** The label's top, in the wave's box (6 dp under the lowest the drifting wave reaches). */
private val LABEL_TOP = 28.dp

/** Under the label's lane. */
private val LANE_BOTTOM = 5.dp

/** The wave's box height (tokens.md: 390 × 34). */
private val WAVE_BOX = 34.dp

/** The panel's text inset: the label never runs left of it. */
private const val TEXT_INSET = 22f

/** The docked boat's bow is this far ahead of its center (the mark's bow is at 97 of its 100 units). */
private const val BOW = 19f

/** Where a departing boat heads: its center this far past the panel's trailing edge. It is gone 12 dp past the berth. */
private const val OFF_STAGE = 24f

/**
 * The widest label the engine can give, `Likely boarding` in both clocks (owner, 2026-12-07: no time),
 * in the engine's language (`track.likelyBoarding`), measured with its glyph before it: it decides
 * whether the lane holds one line or two.
 */
private const val WIDEST_LABEL_KEY = "track.likelyBoarding"

/** The boarding glyph's side and its gap before the words, in ems of the label's (capped) size. */
private const val GLYPH_EM = 1.05f
private const val GLYPH_GAP_EM = 0.3f

/** The mark is drawn 40 × 20 dp from its 100 × 50 grid; it pivots at its waterline. */
private const val MARK_SCALE = 0.4f
private const val MARK_HALF = 20f

/** The mark's middle is this far under its top: where a tap's target is centered. */
private const val MARK_MIDDLE = 10f
private const val WATERLINE = 19f

/** The mark's top sits 9 dp above the wave's box when docked at phase 0, exactly the v3 pose. */
private const val DOCKED_TOP = -9f

/** A fading glyph's layer reaches this far past its box (the tilt and the outline's stroke). */
private const val LAYER_PAD = 4f

// Woodstock's later-sailing mark (spec §2.4, owner feedback 2026-12-06): the whole mark again at
// LATER_SCALE (70 %, 28 × 14 dp), an `ink2` outline with no fill, on the same waterline as the
// other boats. Its windows are left out: at this size they would close up under the stroke.

/** Its outline, dp: a little lighter than a full-size outline (1.5), so the small shape stays open. */
private const val LATER_STROKE = 1.25f

/** Line widths, dp; the mark's own outline is in its grid units (about 1 dp at 40 dp wide). */
private const val WAVE_STROKE = 2f
private const val OUTLINE_STROKE = 1.5f
private const val MARK_EDGE = 2.4f
private const val DASH_ON = 2.5f
private const val DASH_OFF = 2f

// The pier and the buoy (owner decision 2026-12-06: Dock 1 "Plank pier to shore", Buoy 1 "Lamp buoy").
// The path data is the glyph board's, unchanged; units are dp.

/**
 * The pier, x from the docked boat's bow and y in the wave's box: a plank deck
 * that runs off the panel's trailing edge to the shore (the panel clips it),
 * and one low bollard at the berth end. Round caps and joins.
 */
private const val DOCK_DECK = "M3 5H62"
private const val DOCK_DECK_STROKE = 3.25f
private const val DOCK_BOLLARD = "M8 2.2V3"
private const val DOCK_BOLLARD_STROKE = 3.5f

/** Three stubby pilings from the deck down to 1 dp under the wave at their x: they follow the water. Butt caps. */
@Suppress("MagicNumber")
private val DOCK_PILINGS = floatArrayOf(11f, 26f, 41f)
private const val DOCK_DECK_Y = 5f
private const val DOCK_PILING_STROKE = 2.5f
private const val DOCK_PILING_UNDER = 1f

/** Every pier stroke is first drawn in `panel` this much wider. */
private const val DOCK_HALO = 1.5f

/**
 * The lamp buoy, (0, 0) on the wave line at its x and y down: a round-bottomed
 * float with the lower tower, the upper tower over a real 1.8 dp gap (the
 * band), and the lamp ball. Solid `ink`; 11 wide, 15.8 above the wave, 2.4 below.
 */
private val BUOY_SHAPES =
    listOf(
        "M-5.5 -3.6H-3.6L-2.6 -7.4H2.6L3.6 -3.6H5.5V-1.6Q5.5 2.4 1.5 2.4H-1.5Q-5.5 2.4 -5.5 -1.6Z",
        "M-2.13 -9.2L-1.4 -12H1.4L2.13 -9.2Z",
        "M-2 -13.8a2 2 0 1 0 4 0a2 2 0 1 0 -4 0Z",
    )

/** It leans this many degrees clockwise about the wave line. */
private const val BUOY_TILT = 6f

/** Every buoy shape is first drawn in `panel` with this stroke (1 dp each side), round joins. */
private const val BUOY_HALO = 2f

/** The buoy's box about its origin, for the layer it fades in. */
private const val BUOY_HALF_WIDTH = 9f
private const val BUOY_ABOVE = 18f
private const val BUOY_BELOW = 5f

/** The buoy's middle is this far above the wave line (it is 15.8 above, 2.4 below): where a tap's target is centered. */
private const val BUOY_MIDDLE = 6.7f

// ---- Motion (spec §9), ms ---------------------------------------------------------

private const val STEP_MS = 1200
private const val CATCH_UP_MS = 200
private const val LOOK_MS = 600
private const val LATER_TO_SOLID_MS = 300
private const val APPEAR_MS = 300
private const val SWAP_MS = 200
private const val LEAVE_BOARD_MS = 200
private const val SAIL_OFF_MS = 2400
private const val LABEL_IN_MS = 300
private const val LABEL_OUT_MS = 200
private const val LABEL_RISE = 3
private const val DRAW_ON_MS = 700
private const val MARKERS_IN_MS = 400
private const val MARKERS_DELAY_MS = 300
private const val PIER_MS = 250
private const val BUOY_MOVE_MS = 600
private const val BUOY_FADE_MS = 200
private const val SETTLE_MS = 1200

/** The departed boat's cross-fade into the lingering outline (spec §17.2), ms. */
private val LINGER_TURN_MS = LINGER_TURN.toMillis().toInt()

/** The lingering boat's clock is read this often with the ambient off, once it has pulled away (it only fades), ms. */
private const val LINGER_SLOW_MS = 250L

/** The foot's frame rate while a step, sail-off or fade runs. */
private const val MAX_FPS = 60f

/** Ambient frames are at least this far apart: at most 15 fps (spec §7). */
private const val AMBIENT_FRAME_MS = 67L
private const val NANOS = 1e9f

/** A frame after a long stall (debugger, a dropped window) advances the drift by at most this. */
private const val MAX_FRAME_S = 0.25f

/** Any of the foot on screen counts: it stops only when it has scrolled away. */
private const val MIN_VISIBLE = 0.01f

/** The one check just after `validUntil + 2 s` runs this much later, so the clock provider is surely past it. */
private const val CURRENT_SLACK_MS = 50L

/** A minute step: `cubic-bezier(.45, 0, .55, 1)`. */
@Suppress("MagicNumber")
private val StepEasing = CubicBezierEasing(.45f, 0f, .55f, 1f)

/** The sail-off accelerates: `cubic-bezier(.4, 0, 1, 1)`. */
@Suppress("MagicNumber")
private val SailEasing = CubicBezierEasing(.4f, 0f, 1f, 1f)

/**
 * The panel's foot: the track for [ui], or the v3 static wave and boat when
 * there is none or the panel is narrower than the track needs (240 dp).
 * [reduceMotion] (Remove animations) gives static positions and immediate
 * changes; [motion] says whether the ambient may run and whether this is the
 * activity's first track (it draws on).
 */
@Composable
internal fun TrackFoot(
    ui: TrackUi?,
    reduceMotion: Boolean,
    motion: TrackMotion,
    modifier: Modifier = Modifier,
) {
    BoxWithConstraints(modifier.fillMaxWidth()) {
        val width = maxWidth.value
        if (ui == null || width < TRACK_MIN_WIDTH.toFloat()) {
            WaveWithBoat()
            return@BoxWithConstraints
        }
        val variant = if (Variant.current == Variant.Woodstock) TrackVariant.Woodstock else TrackVariant.WhenBoat
        // Once the shown answer is no longer current (a stalled timer), the foot rests: no boat stays at the
        // pier under `Likely boarding` beside a stale number. A fresh answer brings the track back.
        val current = rememberCurrent(ui, motion)
        val target =
            remember(ui, width, variant, current.value) { if (current.value) footTarget(ui, width, variant) else restTarget(ui, width) }
        TrackCanvas(target, current, width, reduceMotion, motion)
    }
}

@Composable
private fun TrackCanvas(
    target: FootTarget,
    current: Currency,
    width: Float,
    reduce: Boolean,
    motion: TrackMotion,
) {
    val scope = rememberCoroutineScope()
    // The cold launch's entrance is owed until a track has counted down in this activity: a first
    // foot at rest (`Getting the timetable…`, `Timetable expired`) doesn't spend it (spec §8).
    val entrance = remember { motion.entered?.value == false }
    val animator = remember { TrackAnimator(scope, target, reduce, entrance) }
    LaunchedEffect(target.countdown) { if (target.countdown) motion.entered?.value = true }
    LaunchedEffect(target, reduce) { animator.update(target, reduce) }
    val ambient = rememberAmbient(target.countdown, current, reduce, motion)
    val lingerAt = rememberLingerClock(target, reduce, motion)
    Wobbling(animator)

    val labelStyle = capped(WB.type.trackLabel, WB.type.trackLabelMax)
    val density = LocalDensity.current
    val measurer = rememberTextMeasurer()
    val bow = target.xDock + BOW
    val room = (bow - TEXT_INSET).dp
    // One line, or two when the widest label can't fit between the text inset and the bow at this width and
    // text size. It never depends on whether a label is showing, so nothing below ever moves.
    val widest = tr(rememberEngineLanguage(), WIDEST_LABEL_KEY)
    val lines =
        remember(labelStyle, room, density, widest) {
            val words = measurer.measure(widest, labelStyle, softWrap = false).size.width
            val glyph = with(density) { labelStyle.fontSize.toPx() } * (GLYPH_EM + GLYPH_GAP_EM)
            if (words + glyph > with(density) { room.toPx() }) 2 else 1
        }
    val lane = with(density) { labelStyle.lineHeight.toDp() } * lines
    val colors =
        FootColors(
            sea = WB.colors.sea,
            waveAlpha = WB.colors.waveAlpha,
            ink = WB.colors.ink,
            ink2 = WB.colors.ink2,
            panel = WB.colors.panel,
            boat = WB.colors.boat,
            boatEdge = WB.colors.boatEdge,
        )
    val marks = rememberMarkPaths()
    val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
    val wavePath = remember { Path() }
    val layer = remember { Paint() }
    val glyphs = remember { TrackGlyphs() }
    val view = LocalView.current
    val live = rememberUpdatedState(TapContext(target, reduce, motion))
    Box(
        Modifier
            .fillMaxWidth()
            .height(BOAT_RISE + LABEL_TOP + lane + LANE_BOTTOM)
            // The foot itself, not the panel: at large text it can scroll away while the panel's top stays.
            .onVisibilityChanged(minFractionVisible = MIN_VISIBLE) { ambient.onScreen = it }
            // The easter egg (spec §17.1): a tap on a drawn boat or the buoy. A pointer filter only: no
            // click semantics, no focus, no label, so TalkBack, Switch Access and a keyboard never find it,
            // and it hears nothing outside the foot (the panel's button and `Remind me to leave` are above).
            .pointerInput(animator, ambient, width, rtl) {
                detectTapGestures { at ->
                    val now = live.value
                    // Where nothing may move, nothing does: the foot at rest has no targets.
                    if (!now.target.countdown) return@detectTapGestures
                    val x =
                        at.x
                            .toDp()
                            .value
                            .let { if (rtl) width - it else it }
                    val id = tapped(x, at.y.toDp().value, tapSpots(animator, ambient, width, now.target.xDock)) ?: return@detectTapGestures
                    // The haptic and the splash aren't motion: they answer the tap under Remove animations too,
                    // each by its own system switch (touch feedback; the ringer and the sound setting).
                    view.performHapticFeedback(HapticFeedbackConstants.CONTEXT_CLICK)
                    now.motion.splash()
                    if (!now.reduce) animator.tap(id)
                }
            },
    ) {
        // Never above 60 fps, even on a faster display (spec §7); the ambient's own frames are at most 15.
        Canvas(Modifier.fillMaxWidth().height(BOAT_RISE + WAVE_BOX).preferredFrameRate(MAX_FPS)) {
            val linger = animator.linger?.let { lingerPose(it, lingerAt(), reduce) }
            drawTrack(animator, ambient, colors, marks, glyphs, width, target.xDock, rtl, wavePath, layer, linger)
        }
        // The wave's box, for tests that measure the panel: a test tag only, nothing for TalkBack to read.
        Spacer(
            Modifier
                .padding(top = BOAT_RISE)
                .fillMaxWidth()
                .height(WAVE_BOX)
                .testTag(WAVE_TAG),
        )
        BoardingLabel(
            target.label?.let { BoardingCaption(it, target.glyph) },
            labelStyle,
            reduce,
            animator.entering,
            Modifier
                .align(Alignment.TopEnd)
                .padding(top = BOAT_RISE + LABEL_TOP, end = (width - bow).dp)
                .widthIn(max = room),
        )
    }
}

/** What a tap reads when it lands: the foot as it is now. */
@Immutable
private class TapContext(
    val target: FootTarget,
    val reduce: Boolean,
    val motion: TrackMotion,
)

/**
 * The tap targets (spec §17.1): every drawn boat that is one of the track's
 * (not one fading or sailing away, not the resting boat) and the buoy, each
 * where it is drawn now. The lingering boat and the pier aren't targets.
 */
private fun tapSpots(
    a: TrackAnimator,
    amb: AmbientState,
    width: Float,
    xDock: Float,
): List<TapSpot> {
    val wave = WaveAt(width, amb.phase)
    val docked0 = WaveAt(width, 0f).y(xDock)
    val boats =
        a.boats.filter { it.leaving == null && it.id != REST_BOAT }.map { b ->
            val x = b.x.value
            TapSpot(b.id, x, BOAT_RISE.value + DOCKED_TOP + (wave.y(x) - docked0) + MARK_MIDDLE)
        }
    val buoy =
        a.buoyX.value
            .takeIf { a.buoy.targetValue > 0f }
            ?.let { TapSpot(BUOY_SPOT, it, BOAT_RISE.value + wave.y(it) - BUOY_MIDDLE) }
    return boats + listOfNotNull(buoy)
}

/** Runs the wobbles' frames while any glyph is wobbling: 2 s after the last tap, then nothing (spec §17.1). */
@Composable
private fun Wobbling(animator: TrackAnimator) {
    val wobbling = animator.wobbling
    LaunchedEffect(wobbling) {
        if (!wobbling) return@LaunchedEffect
        var last = -1L
        do {
            val t = withFrameNanos { it }
            val more = animator.wobble(if (last >= 0) ((t - last) / NANOS).coerceIn(0f, MAX_FRAME_S) else 0f)
            last = t
        } while (more)
    }
}

/**
 * The clock provider's instant the lingering boat is drawn at (spec §17.2):
 * its drift and its fade are read from the injected clock, never from an
 * animation's own time, so back from the background it is wherever the
 * timetable puts it. Frames run only while a boat lingers: every frame while
 * it turns and pulls away, then at the ambient's 15 fps, or 4 a second with the ambient off
 * (Wave motion off and Battery Saver stop its bob, never the linger). Under
 * Remove animations it stands still, so the clock isn't followed at all.
 * Never earlier than the shown answer's own instant (a still foot in a test
 * or a preview has no running clock).
 */
@Composable
private fun rememberLingerClock(
    target: FootTarget,
    reduce: Boolean,
    motion: TrackMotion,
): () -> Instant {
    val live = rememberUpdatedState(TapContext(target, reduce, motion))
    val read = remember { mutableStateOf(Instant.MIN) }
    val linger = target.linger
    LaunchedEffect(linger, reduce) {
        if (linger == null || reduce) return@LaunchedEffect
        while (true) {
            read.value = live.value.motion.now()
            if (read.value >= linger.lingerUntil) break
            withInfiniteAnimationFrameNanos { }
            val pulling = Duration.between(linger.departedAt, read.value) < LINGER_PULL
            if (!pulling) delay(if (live.value.motion.ambient) AMBIENT_FRAME_MS else LINGER_SLOW_MS)
        }
    }
    return remember { { maxOf(read.value, live.value.target.at) } }
}

/** The engine's caption and its glyph, shown and faded together. */
@Immutable
private data class BoardingCaption(
    val text: String,
    val glyph: TrackBoardingGlyph?,
)

/**
 * `⚠ Likely boarding`, at the berth in the always-reserved lane: fades in with a 3 dp rise, fades out.
 * The glyph is the caption's own `ink2` at the caption's size (never a colour emoji), before the words
 * in reading order, beside the first line when the words wrap.
 */
@Composable
private fun BoardingLabel(
    label: BoardingCaption?,
    style: TextStyle,
    reduce: Boolean,
    entering: Boolean,
    modifier: Modifier,
) {
    val rise = with(LocalDensity.current) { LABEL_RISE.dp.roundToPx() }
    // On a cold launch the label is part of the staged entrance: it fades in with the boats and the
    // markers (400 ms from 300 ms), never ahead of the boat it names.
    // (The entrance can also start later, with the first track that counts down after a foot at rest.)
    val entrance = remember { Animatable(if (entering) 0f else 1f) }
    LaunchedEffect(entering) {
        if (entering) {
            entrance.snapTo(0f)
            entrance.animateTo(1f, tween(MARKERS_IN_MS, MARKERS_DELAY_MS, EaseOut))
        }
    }
    AnimatedContent(
        targetState = label,
        // The foot is hidden from TalkBack: the panel speaks the boarding sentence (track.panelSpoken).
        modifier = modifier.graphicsLayer { alpha = entrance.value }.clearAndSetSemantics {},
        transitionSpec = {
            if (reduce) {
                EnterTransition.None togetherWith ExitTransition.None using SizeTransform(clip = false) { _, _ -> snap() }
            } else {
                val enter = fadeIn(tween(LABEL_IN_MS, easing = EaseOut)) + slideInVertically(tween(LABEL_IN_MS, easing = EaseOut)) { rise }
                enter togetherWith fadeOut(tween(LABEL_OUT_MS, easing = EaseIn)) using SizeTransform(clip = false) { _, _ -> snap() }
            }
        },
        contentAlignment = Alignment.TopEnd,
        label = "boarding",
    ) { caption ->
        if (caption != null) BoardingCaptionRow(caption, style) else Spacer(Modifier)
    }
}

@Composable
private fun BoardingCaptionRow(
    caption: BoardingCaption,
    style: TextStyle,
) {
    val density = LocalDensity.current
    val em = with(density) { style.fontSize.toDp() }
    val size = em * GLYPH_EM
    val line = with(density) { style.lineHeight.toDp() }
    Row(verticalAlignment = Alignment.Top) {
        if (caption.glyph != null) {
            // Decorative: the panel speaks `The 5:20 PM ferry is likely boarding` (track.panelSpoken).
            Icon(
                glyphIcon(caption.glyph),
                contentDescription = null,
                tint = WB.colors.ink2,
                modifier =
                    Modifier
                        .padding(top = ((line - size) / 2).coerceAtLeast(0.dp), end = em * GLYPH_GAP_EM)
                        .size(size),
            )
        }
        Text(
            caption.text,
            style = style,
            color = WB.colors.ink2,
            textAlign = TextAlign.End,
            modifier = Modifier.weight(1f, fill = false),
        )
    }
}

private fun glyphIcon(glyph: TrackBoardingGlyph): ImageVector =
    when (glyph) {
        TrackBoardingGlyph.Warning -> WhenBoatIcons.Warning
    }

// ---- The ambient: "the clock is running" (spec §7) ---------------------------------

@Stable
private class AmbientState {
    /** The drift, in wave units toward the pier (0 = the v3 wave). */
    var phase by mutableFloatStateOf(0f)

    /** The bob's clock, seconds. */
    var bobT by mutableFloatStateOf(0f)

    /** 0 still … 1 running: the settle and the resume ease it over 1.2 s, so the drift slows and the bob decays. */
    val k = Animatable(0f)

    var onScreen by mutableStateOf(true)

    fun advance(seconds: Float) {
        phase = drifted(phase, seconds, k.value)
        bobT += seconds
    }
}

/**
 * The drift and the bob, from the frame clock (frame timestamps, never a
 * decision; spec §1) at most 15 fps, while [ambientRuns]: paused below
 * RESUMED, with a sheet or dialog open, in Battery Saver, with Wave motion
 * off, off screen, or once the shown answer is no longer current. Under
 * Remove animations it never runs (phase 0, no bob). Compose tests cancel infinite
 * animations (their InfiniteAnimationPolicy), so screenshots freeze it at phase 0.
 */
@Composable
private fun rememberAmbient(
    countdown: Boolean,
    current: Currency,
    reduce: Boolean,
    motion: TrackMotion,
): AmbientState {
    val amb = remember { AmbientState() }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val life by lifecycle.currentStateFlow.collectAsState()
    val runs = ambientRuns(countdown, reduce, motion.ambient, life.isAtLeast(Lifecycle.State.RESUMED), amb.onScreen, current.value)
    LaunchedEffect(runs, reduce) {
        if (reduce) {
            amb.k.snapTo(0f)
            amb.phase = 0f
            amb.bobT = 0f
        } else {
            amb.k.animateTo(if (runs) 1f else 0f, tween(SETTLE_MS, easing = if (runs) EaseIn else EaseOut))
        }
    }
    val running = rememberUpdatedState(runs)
    val shown = rememberUpdatedState(current)
    val frames by remember { derivedStateOf { running.value || amb.k.value > 0f } }
    LaunchedEffect(frames) {
        if (!frames) return@LaunchedEffect
        var last = -1L
        while (true) {
            val t = withInfiniteAnimationFrameNanos { it }
            if (last >= 0) amb.advance(((t - last) / NANOS).coerceIn(0f, MAX_FRAME_S))
            last = t
            if (running.value) shown.value.check()
            delay(AMBIENT_FRAME_MS)
        }
    }
    return amb
}

/**
 * Whether the shown answer is still current on the clock provider (spec §7):
 * read when a new answer arrives (the update at validUntil, a return to the
 * foreground), once more just after `validUntil + 2 s`, and with each ambient
 * frame while frames run anyway. No polling otherwise. False settles the
 * ambient and rests the foot.
 */
@Composable
private fun rememberCurrent(
    ui: TrackUi,
    motion: TrackMotion,
): Currency {
    val now = rememberUpdatedState(motion.now)
    val current = remember(ui) { Currency(ui) { now.value() } }
    LaunchedEffect(current) {
        val until = ui.validUntil?.plus(VALID_GRACE) ?: return@LaunchedEffect
        val wait = Duration.between(now.value(), until).toMillis()
        if (wait > 0) delay(wait + CURRENT_SLACK_MS)
        current.check()
    }
    return current
}

/** Whether one shown answer is still current; once it isn't, it never is again (a new answer is a new one of these). */
@Stable
private class Currency(
    private val ui: TrackUi,
    private val now: () -> Instant,
) {
    var value by mutableStateOf(ui.currentAt(now()))
        private set

    fun check() {
        if (value && !ui.currentAt(now())) value = false
    }
}

// ---- Boats and markers ---------------------------------------------------------------

@Stable
private class BoatAnim(
    first: FootBoat,
    alpha: Float,
) {
    val id = first.id
    val x = Animatable(first.x)
    val alpha = Animatable(alpha)

    /** The look it is cross-fading from and to ([mix] 0 → 1). */
    var from by mutableStateOf(first.look)
    var to by mutableStateOf(first.look)
    val mix = Animatable(1f)
    var dashed by mutableStateOf(first.dashed)
    var bobLag by mutableFloatStateOf(first.bobLag)
    var departsAt: Instant = first.departsAt

    /** The engine's minutes from the pier it was last given: the next one decides a glide or a cross-fade. */
    var minutes = first.minutes

    /** Where the timetable puts it now. */
    var target = first.x

    /** A sail-off or fade in progress; it is removed when done. */
    var leaving: Job? = null

    /** Where its sail-off began (the berth); it fades with the distance it has pulled away. Null: not sailing off. */
    var sailFrom by mutableStateOf<Float?>(null)

    /** 1 at the berth … 0 once it is [SAIL_OFF_FADE] past it: it never passes opaque behind the pier. */
    val sailFade: Float
        get() = sailFrom?.let { sailOffAlpha(x.value - it) } ?: 1f

    /** A catch-up: the old place fades as the new one fades in. */
    var ghostX by mutableFloatStateOf(first.x)
    val ghost = Animatable(0f)

    /** The tap's 2 s (spec §17.1): its bob and its rock, never its x. */
    val wobble = Wobble()
}

/** Every motion on the track, from the engine's targets: x belongs to the timetable, never to the ambient. */
@Stable
private class TrackAnimator(
    private val scope: CoroutineScope,
    first: FootTarget,
    reduce: Boolean,
    entrance: Boolean,
) {
    val boats = mutableStateListOf<BoatAnim>()

    /** Every transition in flight is a child of this, so a new width or Remove animations can end them all. */
    private val motions = SupervisorJob(scope.coroutineContext[Job])
    private val fadeIn = entrance && first.countdown && !reduce

    /**
     * The cold launch's entrance is still owed: this activity has shown no
     * track that counts down yet (the first foot was at rest). The first
     * track that does draws on (spec §8).
     */
    private var owed = entrance && !first.countdown

    /** The cold launch's staged entrance: the label fades in with the boats and the markers. */
    var entering by mutableStateOf(fadeIn)
        private set
    val reveal = Animatable(if (fadeIn) 0f else 1f)
    val pier = Animatable(if (first.countdown && !fadeIn) 1f else 0f)
    val buoyX = Animatable(first.buoyX ?: 0f)
    val buoy = Animatable(if (first.buoyX != null && !fadeIn) 1f else 0f)

    /** A route swap: the old buoy fades where it was while the new one fades in at its place. */
    var buoyGhostX by mutableFloatStateOf(first.buoyX ?: 0f)
    val buoyGhost = Animatable(0f)

    /** The buoy's tap (spec §17.1): it borrows a bob for its 2 s. */
    val buoyWobble = Wobble()

    /** Some glyph is wobbling: the foot runs frames for it. */
    var wobbling by mutableStateOf(false)
        private set

    /** The boat that left, lingering (spec §17.2); where it is and how far it has faded come from the clock. */
    var linger by mutableStateOf(first.linger)
        private set

    /**
     * Whether it is cross-fading in from the boat that just left (the turn, on the clock). False when there
     * was no boat to turn from (a first frame at the instant of departure, back from the background): it is
     * then simply there, already turned.
     */
    var lingerTurning by mutableStateOf(false)
        private set

    /** Its own fade when the track brings it in or takes it away other than by its clock (another route, the next boat in). */
    val lingerAlpha = Animatable(if (fadeIn) 0f else 1f)
    private var lingerJob: Job? = null
    private var last = first

    init {
        first.boats.forEach { boats += it.anim(if (fadeIn) 0f else 1f) }
        if (fadeIn) enter(first)
    }

    private fun FootBoat.anim(alpha: Float) = BoatAnim(this, alpha)

    /** Starts one transition, as a child of [motions]. */
    private fun start(block: suspend CoroutineScope.() -> Unit): Job = scope.launch(motions, block = block)

    /**
     * The cold launch: the wave draws on, then the boats, buoy and pier fade
     * in where they are. Nothing glides in. [t]'s boats are already in
     * [boats] at alpha 0; the pier, buoy and wave start from nothing.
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
        val ids = t.boats.map { it.id }.toSet()
        boats.filter { it.id in ids }.forEach { b -> start { b.alpha.animateTo(1f, markers) } }
        lingerJob?.cancel()
        lingerTurning = false
        linger = t.linger
        lingerJob =
            start {
                lingerAlpha.snapTo(0f)
                lingerAlpha.animateTo(1f, markers)
            }
    }

    /**
     * A tap on the boat [id] or the buoy ([BUOY_SPOT]): its 2 s of wobble,
     * restarted by another tap. Only that glyph, and never its x.
     */
    fun tap(id: String) {
        val w = if (id == BUOY_SPOT) buoyWobble else boats.firstOrNull { it.id == id && it.leaving == null }?.wobble
        w ?: return
        w.tap()
        wobbling = true
    }

    /** One frame of every wobble; false once none is left. */
    fun wobble(seconds: Float): Boolean {
        buoyWobble.advance(seconds)
        boats.forEach { it.wobble.advance(seconds) }
        wobbling = buoyWobble.active || boats.any { it.wobble.active }
        return wobbling
    }

    /**
     * The lingering boat follows the target: the one that just left turns in
     * with its clock (no fade of its own), one found already out there (back
     * from the background, another route) fades in where the clock puts it,
     * and one the track no longer draws before its time (the next boat came
     * in beside it, another route, the foot at rest) fades in place.
     */
    private fun linger(
        t: FootTarget,
        reduce: Boolean,
    ) {
        val now = t.linger
        val shown = linger
        if (now == null && shown == null) return
        lingerJob?.cancel()
        when {
            now == null -> {
                val over = shown == null || !t.at.isBefore(shown.lingerUntil)
                if (reduce || over) {
                    linger = null
                } else {
                    lingerJob =
                        start {
                            lingerAlpha.animateTo(0f, tween(LEAVE_BOARD_MS, easing = EaseInOut))
                            linger = null
                        }
                }
            }

            else -> {
                val same = shown?.id == now.id
                if (!same) lingerTurning = turnsFrom(now, t)
                // While it turns, the clock alone fades it in; found already out there, it fades in here.
                val placed = reduce || lingerTurning
                linger = now
                lingerJob =
                    start {
                        if (placed) {
                            lingerAlpha.snapTo(1f)
                        } else {
                            if (!same) lingerAlpha.snapTo(0f)
                            lingerAlpha.animateTo(1f, tween(APPEAR_MS, easing = EaseOut))
                        }
                    }
            }
        }
    }

    /** The turn needs the boat it turns from: still drawn here, not already going, and only just departed. */
    private fun turnsFrom(
        l: FootLinger,
        t: FootTarget,
    ): Boolean = Duration.between(l.departedAt, t.at) < LINGER_TURN && boats.any { it.id == l.id && it.leaving == null }

    private fun to(
        a: Animatable<Float, AnimationVector1D>,
        value: Float,
        ms: Int,
        reduce: Boolean,
        delayMs: Int = 0,
    ) {
        start { if (reduce) a.snapTo(value) else a.animateTo(value, tween(ms, delayMs, EaseInOut)) }
    }

    fun update(
        t: FootTarget,
        reduce: Boolean,
    ) {
        if (t == last) {
            if (reduce) finish()
            return
        }
        val prev = last
        last = t
        if (!placed(prev, t) && !entered(t, reduce)) change(prev, t, reduce)
    }

    /** A new width (rotation, split screen): everything in its place at once, as Apple's relayout does. */
    private fun placed(
        prev: FootTarget,
        t: FootTarget,
    ): Boolean {
        val moved = relaid(prev, t)
        if (moved) {
            if (t.countdown) owed = false
            place(t)
        }
        return moved
    }

    /** The first track that counts down after a foot at rest: the cold launch's entrance, when it is still owed. */
    private fun entered(
        t: FootTarget,
        reduce: Boolean,
    ): Boolean {
        val enters = t.countdown && owed && !reduce
        if (t.countdown) owed = false
        if (enters) {
            // The resting boat cross-fades out while the wave draws on.
            boats.filter { it.leaving == null }.forEach { leave(it, t, swap = true, reduce = false) }
            t.boats.forEach { boats += it.anim(0f) }
            enter(t)
        }
        return enters
    }

    /** The ordinary change: a minute, the switch, a departure, new data, another route, into or out of rest. */
    private fun change(
        prev: FootTarget,
        t: FootTarget,
        reduce: Boolean,
    ) {
        // A flip, a route change or the switch to rest: the boats cross-fade; the sea stays.
        val swap = t.routeKey != prev.routeKey || t.countdown != prev.countdown
        if (reduce) start { reveal.snapTo(1f) }
        to(pier, if (t.countdown) 1f else 0f, PIER_MS, reduce)
        buoy(prev, t, swap, reduce)
        linger(t, reduce)
        val wanted = t.boats.map { it.id }.toSet()
        for (w in t.boats) {
            val b = boats.firstOrNull { it.id == w.id }
            if (b == null) {
                val n = w.anim(if (reduce) 1f else 0f)
                boats += n
                // A boat appears where the timetable puts it (the switch, entering the window, new data).
                if (!reduce) start { n.alpha.animateTo(1f, tween(if (swap) SWAP_MS else APPEAR_MS, easing = EaseOut)) }
            } else {
                move(b, w, glides(b.minutes, w.minutes, prev.scale, t.scale), reduce)
            }
        }
        boats.filter { it.id !in wanted && it.leaving == null }.forEach { leave(it, t, swap, reduce) }
    }

    /** Everything where [t] puts it, at once: whatever was in flight ends, and nothing glides, ghosts or fades. */
    private fun place(t: FootTarget) {
        motions.cancelChildren()
        boats.clear()
        t.boats.forEach { boats += it.anim(1f) }
        lingerTurning = false
        linger = t.linger
        start {
            lingerAlpha.snapTo(1f)
            reveal.snapTo(1f)
            pier.snapTo(if (t.countdown) 1f else 0f)
            buoyGhost.snapTo(0f)
            t.buoyX?.let { buoyX.snapTo(it) }
            buoy.snapTo(if (t.buoyX != null) 1f else 0f)
        }
    }

    private fun buoy(
        prev: FootTarget,
        t: FootTarget,
        swap: Boolean,
        reduce: Boolean,
    ) {
        val x = t.buoyX
        when {
            x == null -> {
                to(buoy, 0f, BUOY_FADE_MS, reduce)
            }

            prev.buoyX == null || swap -> {
                // It appears, or another route's takes its place: a cross-fade, never a slide or a jump.
                // A buoy still showing (a route swap, or one that was fading out) fades where it was.
                start {
                    if (reduce) {
                        buoyGhost.snapTo(0f)
                        buoyX.snapTo(x)
                        buoy.snapTo(1f)
                        return@start
                    }
                    buoyGhostX = buoyX.value
                    buoyGhost.snapTo(buoy.value)
                    buoyX.snapTo(x)
                    buoy.snapTo(0f)
                    launch { buoyGhost.animateTo(0f, tween(BUOY_FADE_MS, easing = EaseInOut)) }
                    buoy.animateTo(1f, tween(BUOY_FADE_MS, easing = EaseInOut))
                }
            }

            else -> {
                // A location estimate or a timing change moves it.
                to(buoyX, x, BUOY_MOVE_MS, reduce)
                to(buoy, 1f, BUOY_FADE_MS, reduce)
            }
        }
    }

    private fun move(
        b: BoatAnim,
        w: FootBoat,
        glide: Boolean,
        reduce: Boolean,
    ) {
        b.leaving?.let { job ->
            // It was leaving (the clock went back, or the overlap rule draws it again): back in place.
            job.cancel()
            b.leaving = null
            b.sailFrom = null
            b.target = w.x
            start {
                b.x.snapTo(w.x)
                if (reduce) b.alpha.snapTo(1f) else b.alpha.animateTo(1f, tween(SWAP_MS, easing = EaseInOut))
            }
        }
        if (w.x != b.target) {
            b.target = w.x
            when {
                reduce -> {
                    start { b.x.snapTo(w.x) }
                }

                !glide -> {
                    // More than a minute at once (back from the background, new data), or the same minutes
                    // on a new scale (the buoy moved): cross-fade to the current place, never a glide.
                    b.ghostX = b.x.value
                    start {
                        b.ghost.snapTo(b.alpha.value)
                        b.ghost.animateTo(0f, tween(CATCH_UP_MS, easing = EaseInOut))
                    }
                    start {
                        b.x.snapTo(w.x)
                        b.alpha.snapTo(0f)
                        b.alpha.animateTo(1f, tween(CATCH_UP_MS, easing = EaseInOut))
                    }
                }

                else -> {
                    // The minute step: a 1.2 s glide, landing with the number.
                    start { b.x.animateTo(w.x, tween(STEP_MS, easing = StepEasing)) }
                }
            }
        }
        if (w.look != b.to) {
            // The same boat, a new look: solid → outline at the switch, the later mark → the solid boat.
            val ms = if (b.to == BoatLook.Later && w.look == BoatLook.Solid) LATER_TO_SOLID_MS else LOOK_MS
            b.from = b.to
            b.to = w.look
            start {
                b.mix.snapTo(0f)
                if (reduce) b.mix.snapTo(1f) else b.mix.animateTo(1f, tween(ms, easing = EaseInOut))
            }
        }
        b.dashed = w.dashed
        b.bobLag = w.bobLag
        b.departsAt = w.departsAt
        b.minutes = w.minutes
    }

    private fun leave(
        b: BoatAnim,
        t: FootTarget,
        swap: Boolean,
        reduce: Boolean,
    ) {
        if (reduce) {
            boats.remove(b)
            return
        }
        b.leaving =
            start {
                when (leaving(b.id, b.departsAt, t, swap)) {
                    // It departed and lingers (spec §17.2): it cross-fades in place into the mirrored outline,
                    // which fades in with the clock over the same 0.6 s.
                    Leaving.Turn -> {
                        b.alpha.animateTo(0f, tween(LINGER_TURN_MS, easing = LinearEasing))
                    }

                    // It left with no outline drawn for it: it fades where it is, as on Apple.
                    Leaving.Departed -> {
                        b.alpha.animateTo(0f, tween(LINGER_HIDDEN_FADE_MS, easing = EaseInOut))
                    }

                    // The sail-off: it pulls away from the berth, accelerating, and is gone within 12 dp,
                    // before it reaches the pier (the fade follows the distance: BoatAnim.sailFade).
                    // It is the start of the 2.4 s run toward off-stage; the boat is gone about 0.7 s in.
                    Leaving.SailOff -> {
                        val from = b.x.value
                        b.sailFrom = from
                        coroutineScope {
                            val run =
                                launch {
                                    b.x.animateTo(
                                        t.xDock + TRACK_DOCK_INSET.toFloat() + OFF_STAGE,
                                        tween(SAIL_OFF_MS, easing = SailEasing),
                                    )
                                }
                            snapshotFlow { b.x.value }.first { it - from >= SAIL_OFF_FADE }
                            run.cancel()
                        }
                    }

                    // It left the board (cancelled, skips the stop): it fades in place.
                    Leaving.Board -> {
                        b.alpha.animateTo(0f, tween(LEAVE_BOARD_MS, easing = EaseInOut))
                    }

                    // Another pair is shown.
                    Leaving.Swap -> {
                        b.alpha.animateTo(0f, tween(SWAP_MS, easing = EaseInOut))
                    }
                }
                boats.remove(b)
            }
    }

    /** Remove animations turned on: everything at its end state at once. */
    private fun finish() {
        boats.filter { it.leaving != null }.forEach {
            it.leaving?.cancel()
            boats.remove(it)
        }
        // No wobble under Remove animations: one in flight stops where the water is.
        buoyWobble.stop()
        boats.forEach { it.wobble.stop() }
        lingerJob?.cancel()
        lingerTurning = false
        linger = last.linger
        start {
            lingerAlpha.snapTo(1f)
            reveal.snapTo(1f)
            pier.snapTo(pier.targetValue)
            buoyX.snapTo(buoyX.targetValue)
            buoy.snapTo(buoy.targetValue)
            buoyGhost.snapTo(0f)
            boats.forEach { b ->
                b.x.snapTo(b.target)
                b.alpha.snapTo(1f)
                b.mix.snapTo(1f)
                b.ghost.snapTo(0f)
            }
        }
    }
}

// ---- Drawing -------------------------------------------------------------------------

@Immutable
private data class FootColors(
    val sea: Color,
    val waveAlpha: Float,
    val ink: Color,
    val ink2: Color,
    val panel: Color,
    val boat: Color,
    val boatEdge: Color,
)

/** The mark's shapes in its own 100-unit grid, from the generated drawable (never hand-copied). */
@Immutable
private class MarkPaths(
    /** Hull and funnel. */
    val body: List<Path>,
    /** Hull and funnel without the windows: each shape's outer contour, for the small later-sailing mark. */
    val contour: List<Path>,
    /** The speed dash. */
    val dash: List<Path>,
)

@Composable
private fun rememberMarkPaths(): MarkPaths {
    val v = ImageVector.vectorResource(R.drawable.whenboat_mark)
    return remember(v) { markPaths(v) }
}

/** A shape's outer contour: its first subpath (the hull's windows are the ones after it). */
private fun outerContour(nodes: List<PathNode>): Path {
    val second = nodes.withIndex().firstOrNull { (i, node) -> i > 0 && node is PathNode.MoveTo }?.index
    return nodes.take(second ?: nodes.size).toPath()
}

private fun markPaths(v: ImageVector): MarkPaths {
    val body = mutableListOf<Path>()
    val contour = mutableListOf<Path>()
    val dash = mutableListOf<Path>()

    fun add(
        n: VectorPath,
        at: Offset,
    ) {
        val p =
            n.pathData.toPath().apply {
                fillType = n.pathFillType
                translate(at)
            }
        // The generated mark uses navy for the hull and vermilion for the dash (as Mark recolours it).
        val c = (n.fill as? SolidColor)?.value
        if (c != null && c.red > c.blue) {
            dash += p
        } else {
            body += p
            contour += outerContour(n.pathData).apply { translate(at) }
        }
    }

    fun walk(
        g: VectorGroup,
        at: Offset,
    ) {
        for (n in g) {
            if (n is VectorGroup) walk(n, at + Offset(n.translationX, n.translationY))
            if (n is VectorPath) add(n, at)
        }
    }
    walk(v.root, Offset(v.root.translationX, v.root.translationY))
    return MarkPaths(body, contour, dash)
}

@Suppress("LongParameterList") // One frame of the foot: its state, colours, glyphs and reused objects.
private fun DrawScope.drawTrack(
    a: TrackAnimator,
    amb: AmbientState,
    c: FootColors,
    marks: MarkPaths,
    glyphs: TrackGlyphs,
    width: Float,
    xDock: Float,
    rtl: Boolean,
    wavePath: Path,
    layer: Paint,
    linger: LingerPose?,
) {
    val rise = BOAT_RISE.toPx()
    val wave = WaveAt(width, amb.phase)
    val docked0 = WaveAt(width, 0f).y(xDock)
    val k = amb.k.value
    withTransform({ if (rtl) scale(-1f, 1f, pivot = center) }) {
        // Clipped to the panel's width; boats may rise a little above the foot.
        clipRect(0f, -size.height, size.width, size.height * 2) {
            // Back to front in DRAW_ORDER (spec §3.2, the glyph board's rule, the same on Apple): the wave up
            // to the docked bow, the buoy, the boats, the pier, then the wave from the bow on, so the water
            // runs over the pilings' feet. A boat past your leave time is drawn after the buoy, but the layout
            // never puts one on it (TRACK_PASS_GAP).
            val bowPx = (xDock + BOW).dp.toPx()
            val shown = size.width * a.reveal.value
            val waveColor = c.sea.copy(alpha = c.waveAlpha)
            val waveStroke = Stroke(WAVE_STROKE.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
            buildWave(wavePath, amb.phase, rise)
            DRAW_ORDER.forEach { part ->
                when (part) {
                    TrackLayer.Wave -> {
                        clipRect(right = minOf(shown, bowPx)) { drawPath(wavePath, waveColor, style = waveStroke) }
                    }

                    TrackLayer.Buoy -> {
                        drawBuoy(a.buoyGhostX, wave, rise, c, glyphs, a.buoyGhost.value, layer, null)
                        drawBuoy(a.buoyX.value, wave, rise, c, glyphs, a.buoy.value, layer, a.buoyWobble)
                    }

                    TrackLayer.Boats -> {
                        // Back to front in BOAT_ORDER: Woodstock's later marks, boats you're past leaving
                        // for and leaving boats, then the solid boat. The boat that left is behind them all.
                        if (linger != null) {
                            // With no boat to cross-fade from, it is already turned.
                            val pose = if (a.lingerTurning) linger else linger.copy(turn = 1f)
                            drawLinger(pose, a.lingerAlpha.value, wave, docked0, k, amb.bobT, c, marks, layer)
                        }
                        a.boats
                            .sortedBy { b -> boatLayer(b.to, b.leaving != null) }
                            .forEach { b -> drawBoat(b, wave, docked0, k, amb.bobT, c, marks, layer) }
                    }

                    TrackLayer.Pier -> {
                        drawPier(xDock + BOW, wave, rise, c, glyphs, a.pier.value, layer)
                    }

                    TrackLayer.WaveOverPilings -> {
                        if (shown > bowPx) clipRect(left = bowPx, right = shown) { drawPath(wavePath, waveColor, style = waveStroke) }
                    }
                }
            }
        }
    }
}

/** The wave from just left of the panel to just past it, drifted [phase] units toward the pier. */
private fun DrawScope.buildWave(
    path: Path,
    phase: Float,
    rise: Float,
) {
    val sx = size.width / WaveShape.WIDTH
    val dp = 1.dp.toPx()

    fun x(u: Float) = u * sx

    fun y(v: Float) = rise + v * dp
    path.reset()
    var s = phase % WaveShape.PERIOD - 2 * WaveShape.PERIOD
    path.moveTo(x(s), y(WaveShape.TROUGH))
    while (s < WaveShape.WIDTH + 2) {
        val h = WaveShape.HALF
        path.cubicTo(x(s + WaveShape.C1), y(WaveShape.TROUGH), x(s + WaveShape.C2), y(WaveShape.CREST), x(s + h), y(WaveShape.CREST))
        path.cubicTo(
            x(s + h + WaveShape.C1),
            y(WaveShape.CREST),
            x(s + h + WaveShape.C2),
            y(WaveShape.TROUGH),
            x(s + WaveShape.PERIOD),
            y(WaveShape.TROUGH),
        )
        s += WaveShape.PERIOD
    }
}

@Suppress("LongParameterList")
private fun DrawScope.drawBoat(
    b: BoatAnim,
    wave: WaveAt,
    docked0: Float,
    k: Float,
    bobT: Float,
    c: FootColors,
    marks: MarkPaths,
    layer: Paint,
) {
    val alpha = b.alpha.value * b.sailFade
    val mix = b.mix.value
    val ghost = b.ghost.value

    // y and tilt belong to the water: the line under the boat, plus the bob; docked at phase 0 is the v3 pose.
    // The later-sailing mark bobs by its own scale, and by more as it cross-fades into the boat.
    val later = (if (b.to == BoatLook.Later) mix else 0f) + (if (b.from == BoatLook.Later) 1f - mix else 0f)
    // A tapped boat bobs faster and rocks a little for 2 s (spec §17.1): its y and tilt only, never its x.
    val bob = BOB * bobScale(later) * bobOf(k, bobT, b.bobLag, b.wobble)
    val rock = b.wobble.rock

    fun top(x: Float) = BOAT_RISE.value + DOCKED_TOP + (wave.y(x) - docked0) + bob
    if (ghost > 0f) drawLook(b.to, b.ghostX, top(b.ghostX), wave.tilt(b.ghostX) + rock, ghost, b.dashed, c, marks, layer)
    val x = b.x.value
    if (mix < 1f) drawLook(b.from, x, top(x), wave.tilt(x) + rock, alpha * (1 - mix), b.dashed, c, marks, layer)
    drawLook(b.to, x, top(x), wave.tilt(x) + rock, alpha * mix, b.dashed, c, marks, layer)
}

/**
 * The boat that left (spec §17.2): the mark as an outline, never solid and
 * never dashed, mirrored so its bow points away from the pier, with no label.
 * It rides the wave and bobs like any outline boat; where it is and how far it
 * has faded are [pose], from the clock.
 */
@Suppress("LongParameterList")
private fun DrawScope.drawLinger(
    pose: LingerPose,
    shown: Float,
    wave: WaveAt,
    docked0: Float,
    k: Float,
    bobT: Float,
    c: FootColors,
    marks: MarkPaths,
    layer: Paint,
) {
    val bob = BOB * bobOf(k, bobT, bobLag(BoatLook.Outline), null)
    val top = BOAT_RISE.value + DOCKED_TOP + (wave.y(pose.x) - docked0) + bob
    val alpha = pose.alpha * pose.turn * shown
    drawLook(BoatLook.Outline, pose.x, top, wave.tilt(pose.x), alpha, false, c, marks, layer, mirrored = true)
}

/**
 * One glyph, its center at [x] and its top at [top] (dp, in the foot), tilted
 * [deg] about its waterline. [mirrored]: its bow points away from the pier
 * (only the boat that left, spec §17.2).
 */
@Suppress("LongParameterList")
private fun DrawScope.drawLook(
    look: BoatLook,
    x: Float,
    top: Float,
    deg: Float,
    alpha: Float,
    dashed: Boolean,
    c: FootColors,
    marks: MarkPaths,
    layer: Paint,
    mirrored: Boolean = false,
) {
    if (alpha <= 0f) return
    val px = 1.dp.toPx()
    val pivot = Offset(x * px, (top + WATERLINE) * px)
    // A fade is one layer, so the hull's fill and outline never show through each other.
    val faded = alpha < 1f
    if (faded) {
        layer.alpha = alpha
        drawContext.canvas.saveLayer(
            Rect(
                (x - MARK_HALF - LAYER_PAD) * px,
                (top - LAYER_PAD) * px,
                (x + MARK_HALF + LAYER_PAD) * px,
                (top + WATERLINE + LAYER_PAD) * px,
            ),
            layer,
        )
    }
    withTransform({
        rotate(deg, pivot)
        if (mirrored) scale(-1f, 1f, pivot)
    }) {
        when (look) {
            BoatLook.Solid -> {
                translate((x - MARK_HALF) * px, top * px) {
                    scale(MARK_SCALE * px, MARK_SCALE * px, pivot = Offset.Zero) {
                        marks.body.forEach { p ->
                            drawPath(p, c.boat)
                            if (c.boatEdge.isSpecified) drawPath(p, c.boatEdge, style = Stroke(MARK_EDGE, join = StrokeJoin.Round))
                        }
                        marks.dash.forEach { p -> drawPath(p, c.sea) }
                    }
                }
            }

            BoatLook.Outline -> {
                translate((x - MARK_HALF) * px, top * px) { drawOutline(dashed, c, marks) }
            }

            BoatLook.Later -> {
                // The whole boat, small, about its waterline: an `ink2` outline, no fill.
                val s = MARK_SCALE * LATER_SCALE
                translate((x - MARK_HALF * LATER_SCALE) * px, (top + WATERLINE * (1 - LATER_SCALE)) * px) {
                    scale(s * px, s * px, pivot = Offset.Zero) {
                        marks.contour.forEach { p -> drawPath(p, c.ink2, style = Stroke(LATER_STROKE / s, join = StrokeJoin.Round)) }
                    }
                }
            }
        }
    }
    if (faded) drawContext.canvas.restore()
}

/**
 * The mark as an outline, in its own 40 × 20 dp box: `panel` fill, a 1.5 dp
 * `ink2` outline, no speed dash (spec §2.4, the same on Apple); the stroke is
 * dashed only for a confident `Can't walk…`. The fill is the whole silhouette,
 * so the buoy behind never shows through a window.
 */
private fun DrawScope.drawOutline(
    dashed: Boolean,
    c: FootColors,
    marks: MarkPaths,
) {
    val u = 1 / MARK_SCALE
    val effect = if (dashed) PathEffect.dashPathEffect(floatArrayOf(DASH_ON * u, DASH_OFF * u)) else null
    scale(MARK_SCALE * 1.dp.toPx(), MARK_SCALE * 1.dp.toPx(), pivot = Offset.Zero) {
        marks.contour.forEach { p -> drawPath(p, c.panel) }
        marks.body.forEach { p -> drawPath(p, c.ink2, style = Stroke(OUTLINE_STROKE * u, join = StrokeJoin.Round, pathEffect = effect)) }
        if (OUTLINE_SPEED_DASH) marks.dash.forEach { p -> drawPath(p, c.ink2) }
    }
}

/** The pier's fixed strokes and the buoy's shapes, parsed once from the board's path data (dp units). */
@Immutable
private class TrackGlyphs {
    val deck: Path = addPathNodes(DOCK_DECK).toPath()
    val bollard: Path = addPathNodes(DOCK_BOLLARD).toPath()
    val buoy: List<Path> = BUOY_SHAPES.map { addPathNodes(it).toPath() }
}

/**
 * The leave-by buoy at [x] dp: solid `ink` on a `panel` halo, leaning 6°. It
 * rides the wave, snapped to whole pixels so it doesn't shimmer, with no bob
 * of its own; tapped ([wobble], spec §17.1), it borrows the boats' bob and
 * rocks for 2 s.
 */
@Suppress("LongParameterList")
private fun DrawScope.drawBuoy(
    x: Float,
    wave: WaveAt,
    rise: Float,
    c: FootColors,
    glyphs: TrackGlyphs,
    alpha: Float,
    layer: Paint,
    wobble: Wobble?,
) {
    if (alpha <= 0f) return
    val px = 1.dp.toPx()
    val bx = x * px
    val by = (rise + wave.y(x) * px).roundToInt().toFloat() + BOB * bobOf(0f, 0f, 0f, wobble) * px
    // A fade is one layer, so the halo never shows through the ink.
    val faded = alpha < 1f
    if (faded) {
        layer.alpha = alpha
        drawContext.canvas.saveLayer(
            Rect(bx - BUOY_HALF_WIDTH * px, by - BUOY_ABOVE * px, bx + BUOY_HALF_WIDTH * px, by + BUOY_BELOW * px),
            layer,
        )
    }
    withTransform({
        translate(bx, by)
        rotate(BUOY_TILT + (wobble?.rock ?: 0f), Offset.Zero)
        scale(px, px, pivot = Offset.Zero)
    }) {
        glyphs.buoy.forEach { p -> drawPath(p, c.panel, style = Stroke(BUOY_HALO, join = StrokeJoin.Round)) }
        glyphs.buoy.forEach { p -> drawPath(p, c.ink) }
    }
    if (faded) drawContext.canvas.restore()
}

/**
 * The pier: quiet, `ink2`, a plank deck running off to the shore on three
 * pilings, with one bollard at the berth. The pilings end 1 dp under the wave
 * at their x, and the wave is drawn over their feet afterwards. It never
 * moves; it is drawn over the boats.
 */
@Suppress("LongParameterList")
private fun DrawScope.drawPier(
    bow: Float,
    wave: WaveAt,
    rise: Float,
    c: FootColors,
    glyphs: TrackGlyphs,
    alpha: Float,
    layer: Paint,
) {
    if (alpha <= 0f) return
    val px = 1.dp.toPx()
    val faded = alpha < 1f
    if (faded) {
        layer.alpha = alpha
        drawContext.canvas.saveLayer(Rect(bow * px, 0f, size.width, size.height), layer)
    }

    fun pilings(
        color: Color,
        extra: Float,
    ) = DOCK_PILINGS.forEach { x ->
        val at = (bow + x) * px
        drawLine(
            color,
            Offset(at, rise + DOCK_DECK_Y * px),
            Offset(at, rise + (wave.y(bow + x) + DOCK_PILING_UNDER) * px),
            (DOCK_PILING_STROKE + extra) * px,
            StrokeCap.Butt,
        )
    }

    fun fixed(
        color: Color,
        extra: Float,
    ) = withTransform({
        translate(bow * px, rise)
        scale(px, px, pivot = Offset.Zero)
    }) {
        drawPath(glyphs.deck, color, style = Stroke(DOCK_DECK_STROKE + extra, cap = StrokeCap.Round, join = StrokeJoin.Round))
        drawPath(glyphs.bollard, color, style = Stroke(DOCK_BOLLARD_STROKE + extra, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
    // A `panel` halo first, so the silhouette stays clean against the boat at the berth.
    pilings(c.panel, DOCK_HALO)
    fixed(c.panel, DOCK_HALO)
    pilings(c.ink2, 0f)
    fixed(c.ink2, 0f)
    if (faded) drawContext.canvas.restore()
}
