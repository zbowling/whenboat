// The answer panel's foot: the stable rail (docs/design/track-continuum.md,
// approved 2026-12-08). The wave is a ruler of time that never
// depends on the mode: every sailing in the window sits where its timetable
// puts it and steps one minute toward the pier each minute; the lamp buoy is
// your cut-off for the way you're getting there. A mode switch moves only the
// buoy (a 600 ms slide): each boat it crosses changes its look as it passes,
// and the light hops to your boat in one beat. No boat appears, vanishes or
// moves because of a mode switch. A missed boat keeps its own time, under the
// buoy drawn in front on its halo (decision A); a boat that left sails
// on past the berth, under the pier, and fades. The pier and buoy are the
// picks of 2026-12-06 (Dock 1 "Plank pier to shore", Buoy 1 "Lamp
// buoy").
// A tap on any glyph (or a TalkBack activation) shows the engine's caption in
// the reserved lane under the wave, tied to the glyph by a hairline and a dot,
// and washes its row; the glyph wobbles with a light haptic. TalkBack reads
// the rail as a group, one element per drawn glyph with the engine's sentence.
// While the answer is current the wave drifts and the boats bob: the clock is
// running, never a boat's position.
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
import androidx.compose.animation.core.Easing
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
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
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
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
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
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onVisibilityChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.preferredFrameRate
import androidx.compose.ui.res.vectorResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsPropertyKey
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.hideFromAccessibility
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.traversalIndex
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import dev.whenboat.app.R
import dev.whenboat.app.Variant
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.capped
import dev.whenboat.core.engine.RailCaption
import dev.whenboat.core.engine.RailMark
import dev.whenboat.core.engine.TRACK_MIN_WIDTH
import dev.whenboat.core.engine.TrackBoardingGlyph
import dev.whenboat.core.engine.tr
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancelChildren
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.time.Duration
import java.time.Instant
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.roundToInt

// ---- Geometry, dp -----------------------------------------------------------------

/** The lane's top, in the wave's box (6 dp under the lowest the drifting wave reaches). */
private val LABEL_TOP = 28.dp

/** Under the lane. */
private val LANE_BOTTOM = 5.dp

/** The wave's box height (tokens.md: 390 × 34). */
private val WAVE_BOX = 34.dp

/** The panel's text inset: the boarding label never runs left of it. */
private const val TEXT_INSET = 22f

/** The docked boat's bow is this far ahead of its center (the mark's bow is at 97 of its 100 units). */
private const val BOW = 19f

/**
 * The widest resting label the engine can give, `Likely boarding` (no time),
 * in the engine's language (`track.likelyBoarding`), measured with its glyph
 * before it: one line or two at the berth.
 */
private const val WIDEST_LABEL_KEY = "track.likelyBoarding"

/** The boarding glyph's side and its gap before the words, in ems of the label's (capped) size. */
private const val GLYPH_EM = 1.05f
private const val GLYPH_GAP_EM = 0.3f

/** The mark is drawn 40 × 20 dp from its 100 × 50 grid; it pivots at its waterline. */
private const val MARK_SCALE = 0.4f
private const val MARK_HALF = 20f
private const val WATERLINE = 19f

/** The mark's top sits 9 dp above the wave's box when docked at phase 0, exactly the v3 pose. */
private const val DOCKED_TOP = -9f

/** A fading glyph's layer reaches this far past its box (the tilt and the outline's stroke). */
private const val LAYER_PAD = 4f

/** An accessibility element's width along the rail: 48 dp, across the whole foot. */
private val TARGET_WIDTH = ELEMENT_WIDTH.dp

// A crowded boat (spec §3.5): a bead (an `ink2` dot) or a dashed ring, centred on the wave line.
private const val BEAD_RADIUS = 3f
private const val RING_STROKE = 1.4f
private const val RING_DASH_ON = 2f
private const val RING_DASH_OFF = 1.4f

// The caption's tie (spec §5): a 1 dp `ink2` hairline from the glyph down to the lane, a 1.5 dp dot at the glyph.
private const val TIE_STROKE = 1f
private const val TIE_DOT = 1.5f

/** Where the tie starts under the wave line: a hull's foot, a bead's or ring's edge, the buoy's float. */
private const val TIE_HULL = 1f
private const val TIE_BEAD = 4.5f
private const val TIE_BUOY = 3.5f

// Woodstock's later-sailing mark: the whole mark again at LATER_SCALE (70 %, 28 × 14 dp), an `ink2`
// outline with no fill, on the same waterline as the other boats. Its windows are left out.

/** Its outline, dp: a little lighter than a full-size outline (1.5), so the small shape stays open. */
private const val LATER_STROKE = 1.25f

/** Line widths, dp; the mark's own outline is in its grid units (about 1 dp at 40 dp wide). */
private const val WAVE_STROKE = 2f
private const val OUTLINE_STROKE = 1.5f
private const val MARK_EDGE = 2.4f
private const val DASH_ON = 2.5f
private const val DASH_OFF = 2f

// The pier and the buoy (decision 2026-12-06). The path data is the glyph board's; units are dp.

/** The pier, x from the berth (the docked boat's bow) and y in the wave's box. Round caps and joins. */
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

/** The buoy's box about its origin (with its halo), for the layer it fades in. */
private const val BUOY_HALF_WIDTH = 9f
private const val BUOY_ABOVE = 18f
private const val BUOY_BELOW = 5f

// ---- Motion, ms ---------------------------------------------------------------------

private const val LABEL_IN_MS = 300
private const val LABEL_OUT_MS = 200
private const val LABEL_RISE = 3
private const val DRAW_ON_MS = 700
private const val MARKERS_IN_MS = 400
private const val MARKERS_DELAY_MS = 300
private const val PIER_MS = 250
private const val SETTLE_MS = 1200

/** The foot's frame rate while a step, slide or fade runs. */
private const val MAX_FPS = 60f

/** Ambient frames are at least this far apart: at most 15 fps. */
private const val AMBIENT_FRAME_MS = 67L

/** A departed boat's drift (10 dp in 2 minutes) is read from the clock this often. */
private const val DRIFT_READ_MS = 250L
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

/** The buoy's slide: sine ease-in-out, the curve continuumLookDelay inverts. */
private val SineInOut = Easing { HALF - HALF * cos(PI.toFloat() * it) }

/**
 * Which caption the rail shows (spec §5), shared with the rows below the
 * panel, whose captioned sailing gets the 8 % wash. A tap or a TalkBack
 * activation shows a glyph's caption for 4 s; a second tap on it or a tap on
 * open water dismisses it, and a tap on another replaces it. It follows its
 * sailing: a mode switch re-words it and starts its 4 s again.
 */
@Stable
class TrackCaption {
    /** The mark whose caption shows: a sailing id or [BUOY_SPOT]; null: none. */
    var shown by mutableStateOf<String?>(null)
        private set

    /** Bumped by every show and every re-word: the 4 s start again. */
    var started by mutableIntStateOf(0)
        private set

    /** The sailing whose row gets the wash (never the buoy). */
    val washed: String? get() = shown?.takeIf { it != BUOY_SPOT }

    /** A tap that hit [hit] (null: open water). */
    fun tap(hit: String?) {
        val next = captionAfterTap(shown, hit)
        if (next != null) show(next) else dismiss()
    }

    fun show(id: String) {
        shown = id
        started++
    }

    fun dismiss() {
        shown = null
    }

    /** It re-words for its sailing (a mode switch): its 4 s start again. */
    fun restart() {
        if (shown != null) started++
    }
}

/** The caption state for one screen: the panel shows it, its rows echo it. */
@Composable
fun rememberTrackCaption(): TrackCaption = remember { TrackCaption() }

/**
 * The panel's foot: the rail for [ui], or the v3 static wave and boat when
 * there is none or the panel is narrower than the rail needs (240 dp).
 * [reduceMotion] (Remove animations) gives jumps and 200 ms cross-fades;
 * [motion] says whether the ambient may run and whether this is the activity's
 * first rail (it draws on). [caption] is the caption the rows echo.
 */
@Composable
internal fun TrackFoot(
    ui: TrackUi?,
    reduceMotion: Boolean,
    motion: TrackMotion,
    caption: TrackCaption,
    modifier: Modifier = Modifier,
) {
    BoxWithConstraints(modifier.fillMaxWidth()) {
        val width = maxWidth.value
        if (ui == null || width < TRACK_MIN_WIDTH.toFloat()) {
            LaunchedEffect(Unit) { caption.dismiss() }
            WaveWithBoat()
            return@BoxWithConstraints
        }
        val woodstock = Variant.current == Variant.Woodstock
        // Once the shown answer is no longer current (a stalled timer), the foot rests: no boat stays at the
        // pier beside a stale number. A fresh answer brings the rail back.
        val current = rememberCurrent(ui, motion)
        val target =
            remember(ui, width, woodstock, current.value) { if (current.value) footTarget(ui, width, woodstock) else restTarget(ui, width) }
        TrackCanvas(target, ui.laneCaptions, current, width, reduceMotion, motion, caption)
    }
}

/** The caption as drawn: the mark it holds (kept while it fades out) and its alpha, which the tie shares. */
@Stable
private class CaptionLook {
    var held by mutableStateOf<RailMark?>(null)
    val alpha = Animatable(0f)
}

@Suppress("LongMethod", "LongParameterList") // One foot: the canvas, the lane, the tap and the accessibility elements.
@Composable
private fun TrackCanvas(
    target: FootTarget,
    laneCaptions: List<RailCaption>,
    current: Currency,
    width: Float,
    reduce: Boolean,
    motion: TrackMotion,
    caption: TrackCaption,
) {
    val scope = rememberCoroutineScope()
    // The cold launch's entrance is owed until a rail has counted down in this activity: a first
    // foot at rest (`Getting the timetable…`, `Timetable expired`) doesn't spend it.
    val entrance = remember { motion.entered?.value == false }
    val animator = remember { TrackAnimator(scope, target, reduce, entrance) }
    LaunchedEffect(target.countdown) { if (target.countdown) motion.entered?.value = true }
    LaunchedEffect(target, reduce) {
        val change = animator.update(target, reduce)
        // The caption follows its sailing: gone with its glyph, re-worded (and its 4 s again) on a mode switch.
        val id = caption.shown
        if (id != null && target.mark(id) == null) {
            caption.dismiss()
        } else if (change == FootChange.Slide) {
            caption.restart()
        }
    }
    LaunchedEffect(caption.shown, caption.started) {
        if (caption.shown == null) return@LaunchedEffect
        delay(CAPTION_MS)
        caption.dismiss()
    }
    val ambient = rememberAmbient(target.countdown, current, reduce, motion)
    val clock = rememberDriftClock(target, reduce, motion)
    Wobbling(animator)

    val labelStyle = capped(WB.type.trackLabel, WB.type.trackLabelMax)
    val density = LocalDensity.current
    val measurer = rememberTextMeasurer()
    val bow = target.xBerth
    val room = (bow - TEXT_INSET).dp
    // The lane holds the widest caption this plan can show (every boat state, and the buoy in every offered mode)
    // at this width, text size and language, and the resting label: a tap, a mode switch or a minute step never
    // changes its height, so nothing below ever moves.
    val widest = tr(rememberEngineLanguage(), WIDEST_LABEL_KEY)
    val laneWidth = (width - 2 * CAPTION_INSET).dp
    val lines =
        remember(labelStyle, room, laneWidth, density, widest, laneCaptions) {
            val words = measurer.measure(widest, labelStyle, softWrap = false).size.width
            val glyph = with(density) { labelStyle.fontSize.toPx() } * (GLYPH_EM + GLYPH_GAP_EM)
            val label = if (words + glyph > with(density) { room.toPx() }) 2 else 1
            val max = Constraints(maxWidth = with(density) { laneWidth.roundToPx() }.coerceAtLeast(1))
            val one = { a: AnnotatedString -> measurer.measure(a, labelStyle, softWrap = false, maxLines = 1).size.width }
            val captions =
                laneCaptions.maxOfOrNull {
                    measurer
                        .measure(
                            captionText(it.title, it.status, max.maxWidth, one),
                            labelStyle,
                            constraints = max,
                        ).lineCount
                }
            maxOf(label, captions ?: 1)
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
    val look = remember { CaptionLook() }
    val shownMark = caption.shown?.let { target.mark(it) }
    CaptionFade(look, shownMark, reduce)
    val laneTop = BOAT_RISE + LABEL_TOP
    Box(
        Modifier
            .fillMaxWidth()
            .height(laneTop + lane + LANE_BOTTOM)
            // The foot itself, not the panel: at large text it can scroll away while the panel's top stays.
            .onVisibilityChanged(minFractionVisible = MIN_VISIBLE) { ambient.onScreen = it }
            // A tap anywhere in the foot goes to the nearest glyph along the rail within 36 dp, or dismisses
            // the caption on open water (spec §5). A pointer filter: the accessibility elements below act through
            // their own semantics.
            .pointerInput(animator, width, rtl) {
                detectTapGestures { at ->
                    val now = live.value
                    // At rest there is nothing to name.
                    if (!now.target.countdown) return@detectTapGestures
                    val x =
                        at.x
                            .toDp()
                            .value
                            .let { if (rtl) width - it else it }
                    val hit = tapped(x, tapSpots(animator, clock()))
                    if (hit != null) {
                        // The haptic isn't motion: it answers the tap under Remove animations too (touch feedback).
                        view.performHapticFeedback(HapticFeedbackConstants.CONTEXT_CLICK)
                        now.motion.splash()
                        if (!now.reduce) animator.tap(hit)
                    }
                    caption.tap(hit)
                }
            },
    ) {
        // Never above 60 fps, even on a faster display; the ambient's own frames are at most 15.
        Canvas(Modifier.fillMaxSize().preferredFrameRate(MAX_FPS)) {
            val tie = look.held?.let { m -> Tie(m.id, look.alpha.value, laneTop.toPx()) }
            drawTrack(animator, ambient, colors, marks, glyphs, width, target.xBerth, rtl, wavePath, layer, clock(), tie)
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
                .padding(top = laneTop, end = (width - bow).dp)
                .widthIn(max = room)
                // While a caption shows, the resting label hides: the berth boat's caption carries the same words.
                .graphicsLayer { alpha = 1f - look.alpha.value },
        )
        CaptionText(look, labelStyle, width, Modifier.padding(top = laneTop)) { id -> placeOf(animator, id, clock()) }
        if (target.countdown && target.marks.isNotEmpty()) {
            RailElements(target, width, caption) { id -> placeOf(animator, id, clock()) }
        }
    }
}

/**
 * The rail for TalkBack and Switch Access (spec §6): a group labelled with the
 * engine's `Today's boats on the timetable. Their places aren't tracked.`, and
 * one button per drawn glyph in the engine's order (departure order, the buoy
 * right after your boat), 48 dp wide across the whole foot ([elementCenters]), each labelled with
 * its spoken sentence. Activating one shows its caption; nothing is announced,
 * since the label already said it.
 */
@Composable
private fun RailElements(
    target: FootTarget,
    width: Float,
    caption: TrackCaption,
    placeOf: (String) -> Float?,
) {
    Box(
        Modifier
            .fillMaxSize()
            .semantics {
                isTraversalGroup = true
                contentDescription = target.groupLabel
            },
    ) {
        // Each on its glyph, nudged apart where glyphs are closer than 48 dp, following the glyphs as they move.
        val centers by remember(target, width) { derivedStateOf { elementCenters(target.marks.map { placeOf(it.id) ?: 0f }, width) } }
        target.marks.forEachIndexed { i, m ->
            key(m.id) {
                Box(
                    Modifier
                        .offset { IntOffset((centers.getOrElse(i) { 0f }.dp - TARGET_WIDTH / 2).roundToPx(), 0) }
                        .width(TARGET_WIDTH)
                        .fillMaxHeight()
                        .testTag(RAIL_ELEMENT_TAG)
                        .semantics(mergeDescendants = true) {
                            traversalIndex = i.toFloat()
                            this[RailGlyphX] = placeOf(m.id) ?: 0f
                            role = Role.Button
                            contentDescription = m.spoken
                            onClick {
                                caption.show(m.id)
                                true
                            }
                        },
                )
            }
        }
    }
}

/** Where an element's glyph is drawn now, dp from the leading edge: for tests (no accessibility service reads it). */
internal val RailGlyphX = SemanticsPropertyKey<Float>("RailGlyphX")

/** Each glyph's accessibility element, for tests: one per drawn glyph and the buoy. */
internal const val RAIL_ELEMENT_TAG = "railElement"

/** The caption's own text, for tests. */
internal const val CAPTION_TAG = "railCaption"

/**
 * `5:20 ferry · your boat · leave by 5:01`: the title bold in `ink`, the
 * status in `ink2`. On one line when it fits in [maxWidth] (px; [measure]
 * gives a line's width), otherwise broken only at a dot, which is then not
 * drawn, as on Apple and in [DotSeparatedText]; only a part wider than the
 * line wraps inside it, and `5 min` never splits.
 */
@Suppress("LongParameterList") // The words, the room, how to measure, and the two inks.
private fun captionText(
    title: String,
    status: String,
    maxWidth: Int,
    measure: (AnnotatedString) -> Int,
    ink: Color = Color.Unspecified,
    ink2: Color = Color.Unspecified,
): AnnotatedString {
    val parts = listOf(title) + status.split(DOT_SEPARATOR).map(::glued)

    fun line(range: IntRange) =
        buildAnnotatedString {
            for (i in range) {
                if (i > range.first) withStyle(SpanStyle(color = ink2)) { append(DOT_SEPARATOR) }
                val style = if (i == 0) SpanStyle(fontWeight = FontWeight.Bold, color = ink) else SpanStyle(color = ink2)
                withStyle(style) { append(parts[i]) }
            }
        }
    val lines = mutableListOf<IntRange>()
    var start = 0
    for (i in 1 until parts.size) {
        if (measure(line(start..i)) > maxWidth) {
            lines += start until i
            start = i
        }
    }
    lines += start until parts.size
    return buildAnnotatedString {
        lines.forEachIndexed { k, r ->
            if (k > 0) append("\n")
            append(line(r))
        }
    }
}

/**
 * The caption fades in over 200 ms and out over 200 ms. Re-worded for the
 * same sailing (a mode switch) its text swaps with a 250 ms fade from 25 %,
 * at once under Remove animations; another glyph's caption replaces it.
 */
@Composable
private fun CaptionFade(
    look: CaptionLook,
    mark: RailMark?,
    reduce: Boolean,
) {
    LaunchedEffect(mark) {
        val held = look.held
        if (mark == null) {
            look.alpha.animateTo(0f, tween(CAPTION_FADE_MS, easing = EaseInOut))
            look.held = null
            return@LaunchedEffect
        }
        val reworded = held != null && held.id == mark.id && look.alpha.value > 0f
        look.held = mark
        when {
            reworded && reduce -> {
                look.alpha.snapTo(1f)
            }

            reworded -> {
                look.alpha.snapTo(CAPTION_REWORD_FROM)
                look.alpha.animateTo(1f, tween(CAPTION_REWORD_MS, easing = EaseInOut))
            }

            else -> {
                look.alpha.animateTo(1f, tween(CAPTION_FADE_MS, easing = EaseInOut))
            }
        }
    }
}

/** The caption in the lane: centred under its glyph, clamped 16 dp in from the panel's sides, never heard (the element said it). */
@Composable
private fun CaptionText(
    look: CaptionLook,
    style: TextStyle,
    width: Float,
    modifier: Modifier,
    placeOf: (String) -> Float?,
) {
    val m = look.held ?: return
    val measurer = rememberTextMeasurer()
    val room = with(LocalDensity.current) { (width - 2 * CAPTION_INSET).dp.roundToPx() }.coerceAtLeast(1)
    val ink = WB.colors.ink
    val ink2 = WB.colors.ink2
    val text =
        remember(m, style, room, ink, ink2) {
            captionText(m.title, m.status, room, { measurer.measure(it, style, softWrap = false, maxLines = 1).size.width }, ink, ink2)
        }
    Text(
        text,
        style = style,
        modifier =
            modifier
                .testTag(CAPTION_TAG)
                // Never heard on its own: the element TalkBack is on already said it.
                .semantics { hideFromAccessibility() }
                .graphicsLayer { alpha = look.alpha.value }
                .layout { measurable, constraints ->
                    val inset = CAPTION_INSET.dp.roundToPx()
                    val max = (constraints.maxWidth - 2 * inset).coerceAtLeast(0)
                    val p = measurable.measure(constraints.copy(minWidth = 0, maxWidth = max))
                    val x = placeOf(m.id) ?: (width / 2)
                    val left = captionLeft(x, p.width.toDp().value, width).dp.roundToPx()
                    layout(constraints.maxWidth, p.height) { p.placeRelative(left, 0) }
                },
    )
}

/** What a tap reads when it lands: the foot as it is now. */
@Immutable
private class TapContext(
    val target: FootTarget,
    val reduce: Boolean,
    val motion: TrackMotion,
)

/** Where the glyph [id] (or the buoy) is drawn now, dp from the leading edge; null when it isn't. */
private fun placeOf(
    a: TrackAnimator,
    id: String,
    now: Instant,
): Float? =
    if (id == BUOY_SPOT) {
        a.buoyX.value.takeIf { a.buoy.targetValue > 0f }
    } else {
        a.glyphs.firstOrNull { it.id == id && it.leaving == null }?.drawnX(now)
    }

/** The tap targets (spec §5): every drawn glyph (hulls, beads, the departed boat) and the buoy, where each is drawn now. */
private fun tapSpots(
    a: TrackAnimator,
    now: Instant,
): List<TapSpot> {
    val boats = a.glyphs.filter { it.leaving == null && it.id != REST_BOAT }.map { TapSpot(it.id, it.drawnX(now)) }
    val buoy =
        a.buoyX.value
            .takeIf { a.buoy.targetValue > 0f }
            ?.let { TapSpot(BUOY_SPOT, it) }
    return boats + listOfNotNull(buoy)
}

/** Runs the wobbles' frames while any glyph is wobbling: 2 s after the last tap, then nothing. */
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
 * The clock provider's instant a departed boat's drift is drawn at: read from
 * the injected clock, never from an animation's own time, so back from the
 * background it is wherever the timetable puts it. Read four times a second
 * while a departed boat is drawn (10 dp in 2 minutes needs no more), never
 * under Remove animations (it is placed). Never earlier than the shown
 * answer's own instant (a still foot in a test or a preview has no running
 * clock).
 */
@Composable
private fun rememberDriftClock(
    target: FootTarget,
    reduce: Boolean,
    motion: TrackMotion,
): () -> Instant {
    val live = rememberUpdatedState(TapContext(target, reduce, motion))
    val read = remember { mutableStateOf(Instant.MIN) }
    val drifting = target.glyphs.any { it.departed }
    LaunchedEffect(drifting, reduce) {
        if (!drifting || reduce) return@LaunchedEffect
        while (true) {
            read.value = live.value.motion.now()
            withInfiniteAnimationFrameNanos { }
            delay(DRIFT_READ_MS)
        }
    }
    return remember {
        {
            val t = live.value.target.at
            if (live.value.reduce) t else maxOf(read.value, t)
        }
    }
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
 * in reading order, beside the first line when the words wrap. TalkBack hears it in the panel.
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
    val entrance = remember { Animatable(if (entering) 0f else 1f) }
    LaunchedEffect(entering) {
        if (entering) {
            entrance.snapTo(0f)
            entrance.animateTo(1f, tween(MARKERS_IN_MS, MARKERS_DELAY_MS, EaseOut))
        }
    }
    AnimatedContent(
        targetState = label,
        // The panel speaks the boarding sentence (track.panelSpoken).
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

// ---- The ambient: "the clock is running" ---------------------------------------------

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
 * decision) at most 15 fps, while [ambientRuns]: paused below RESUMED, with a
 * sheet or dialog open, in Battery Saver, with Wave motion off, off screen, or
 * once the shown answer is no longer current. Under Remove animations it never
 * runs (phase 0, no bob). Compose tests cancel infinite animations (their
 * InfiniteAnimationPolicy), so screenshots freeze it at phase 0.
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
 * Whether the shown answer is still current on the clock provider: read when
 * a new answer arrives (the update at validUntil, a return to the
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

// ---- Glyphs and the buoy -------------------------------------------------------------

@Stable
private class GlyphAnim(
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
private class TrackAnimator(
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

/** The caption's tie: the glyph it names, its alpha, and the lane's top (px). */
@Immutable
private class Tie(
    val id: String,
    val alpha: Float,
    val laneTop: Float,
)

/** The mark's shapes in its own 100-unit grid, from the generated drawable (never hand-copied). */
@Immutable
private class MarkPaths(
    /** Hull and funnel. */
    val body: List<Path>,
    /** Hull and funnel without the windows: each shape's outer contour, for outlines and the small later-sailing mark. */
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

/** One frame's water: the drifted wave, the docked pose's reference, the ambient's strength and clock. */
private class Water(
    val wave: WaveAt,
    val docked0: Float,
    val k: Float,
    val bobT: Float,
    val rise: Float,
)

@Suppress("LongParameterList") // One frame of the foot: its state, colours, glyphs and reused objects.
private fun DrawScope.drawTrack(
    a: TrackAnimator,
    amb: AmbientState,
    c: FootColors,
    marks: MarkPaths,
    glyphs: TrackGlyphs,
    width: Float,
    xBerth: Float,
    rtl: Boolean,
    wavePath: Path,
    layer: Paint,
    now: Instant,
    tie: Tie?,
) {
    val rise = BOAT_RISE.toPx()
    val xDock = xBerth - BOW
    val water = Water(WaveAt(width, amb.phase), WaveAt(width, 0f).y(xDock), amb.k.value, amb.bobT, BOAT_RISE.value)
    withTransform({ if (rtl) scale(-1f, 1f, pivot = center) }) {
        // Clipped to the panel's width; boats may rise a little above the foot.
        clipRect(0f, -size.height, size.width, size.height * 2) {
            // Back to front in DRAW_ORDER (continuum.json motion.drawOrder): the wave up to the berth, the boats
            // past your leave time and the one that left, the buoy over them on its halo, the later boats, your
            // boat, the pier over the departed boat, then the wave from the berth on, over the pilings' feet.
            val bowPx = xBerth.dp.toPx()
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
                        drawBuoy(a.buoyGhostX, water, c, glyphs, a.buoyGhost.value, layer, null)
                        drawBuoy(a.buoyX.value, water, c, glyphs, a.buoy.value, layer, a.buoyWobble)
                    }

                    TrackLayer.PastLeave, TrackLayer.Departed, TrackLayer.Later, TrackLayer.Primary -> {
                        a.glyphs
                            .filter { g -> layerOf(if (g.mix.value < HALF) g.from else g.to, g.departed) == part }
                            .forEach { g -> drawGlyph(g, water, c, marks, layer, now) }
                    }

                    TrackLayer.Pier -> {
                        drawPier(xBerth, water, c, glyphs, a.pier.value, layer)
                    }

                    TrackLayer.WaveOverPilings -> {
                        if (shown > bowPx) clipRect(left = bowPx, right = shown) { drawPath(wavePath, waveColor, style = waveStroke) }
                    }
                }
            }
            if (tie != null && tie.alpha > 0f) drawTie(a, tie, water, c, now)
        }
    }
}

private const val HALF = 0.5f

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

/** A glyph's bob, dp: the ambient's (lagged, by its scale) for a hull, only a tap's wobble for a bead or ring. */
private fun bobFor(
    look: FootLook,
    g: GlyphAnim,
    w: Water,
): Float {
    if (!bobs(look)) return BOB * bobOf(0f, 0f, 0f, g.wobble)
    val later = if (look == FootLook.Later) 1f else 0f
    return BOB * bobScale(later) * bobOf(w.k, w.bobT, bobLag(look), g.wobble)
}

@Suppress("LongParameterList")
private fun DrawScope.drawGlyph(
    g: GlyphAnim,
    w: Water,
    c: FootColors,
    marks: MarkPaths,
    layer: Paint,
    now: Instant,
) {
    val alpha = g.alpha.value * g.opacity.value
    val mix = g.mix.value
    val ghost = g.ghost.value
    val drift = if (g.departed) departedDrift(g.departsAt, now) else 0f
    val x = g.x.value + drift
    val rock = g.wobble.rock

    fun at(
        look: FootLook,
        cx: Float,
        a: Float,
    ) {
        val bob = bobFor(look, g, w)
        // y and tilt belong to the water: the line under the boat, plus the bob; docked at phase 0 is the v3 pose.
        val top = w.rise + DOCKED_TOP + (w.wave.y(cx) - w.docked0) + bob
        val line = w.rise + w.wave.y(cx) + bob
        drawLook(look, cx, top, line, w.wave.tilt(cx) + rock, a, c, marks, layer)
    }
    if (ghost > 0f) at(g.to, g.ghostX + drift, ghost)
    if (mix < 1f) at(g.from, (g.fromX ?: g.x.value) + drift, alpha * (1 - mix))
    at(g.to, x, alpha * mix)
}

/**
 * One glyph, its center at [x]: a hull with its top at [top] (dp, in the
 * foot), tilted [deg] about its waterline, or a bead or ring centred on the
 * wave [line].
 */
@Suppress("LongParameterList", "CyclomaticComplexMethod")
private fun DrawScope.drawLook(
    look: FootLook,
    x: Float,
    top: Float,
    line: Float,
    deg: Float,
    alpha: Float,
    c: FootColors,
    marks: MarkPaths,
    layer: Paint,
) {
    if (alpha <= 0f) return
    val px = 1.dp.toPx()
    // A fade is one layer, so the hull's fill and outline never show through each other.
    val faded = alpha < 1f
    if (faded) {
        layer.alpha = alpha
        drawContext.canvas.saveLayer(
            Rect(
                (x - MARK_HALF - LAYER_PAD) * px,
                (minOf(top, line - BEAD_RADIUS) - LAYER_PAD) * px,
                (x + MARK_HALF + LAYER_PAD) * px,
                (maxOf(top + WATERLINE, line + BEAD_RADIUS) + LAYER_PAD) * px,
            ),
            layer,
        )
    }
    when (look) {
        FootLook.Bead -> {
            drawCircle(c.ink2, BEAD_RADIUS * px, Offset(x * px, line * px))
        }

        FootLook.Ring -> {
            val o = Offset(x * px, line * px)
            drawCircle(c.panel, BEAD_RADIUS * px, o)
            val dash = PathEffect.dashPathEffect(floatArrayOf(RING_DASH_ON * px, RING_DASH_OFF * px))
            drawCircle(c.ink2, BEAD_RADIUS * px, o, style = Stroke(RING_STROKE * px, pathEffect = dash))
        }

        else -> {
            withTransform({ rotate(deg, Offset(x * px, (top + WATERLINE) * px)) }) { drawHull(look, x, top, c, marks) }
        }
    }
    if (faded) drawContext.canvas.restore()
}

/** The mark: solid (your boat), an outline (later), dashed (not for you any more), or Woodstock's small later mark. */
private fun DrawScope.drawHull(
    look: FootLook,
    x: Float,
    top: Float,
    c: FootColors,
    marks: MarkPaths,
) {
    val px = 1.dp.toPx()
    when (look) {
        FootLook.Later -> {
            // The whole boat, small, about its waterline: an `ink2` outline, no fill.
            val s = MARK_SCALE * LATER_SCALE
            translate((x - MARK_HALF * LATER_SCALE) * px, (top + WATERLINE * (1 - LATER_SCALE)) * px) {
                scale(s * px, s * px, pivot = Offset.Zero) {
                    marks.contour.forEach { p -> drawPath(p, c.ink2, style = Stroke(LATER_STROKE / s, join = StrokeJoin.Round)) }
                }
            }
        }

        FootLook.Solid -> {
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

        else -> {
            translate((x - MARK_HALF) * px, top * px) { drawOutline(look == FootLook.Dashed, c, marks) }
        }
    }
}

/**
 * The mark as an outline, in its own 40 × 20 dp box: `panel` fill, a 1.5 dp
 * `ink2` outline with its windows, or dashed (2.5 on, 2 off) round the
 * silhouette only, no speed dash. The fill is the
 * whole silhouette, so nothing behind shows through a window.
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
        // Dashed, only the silhouette: dashed windows would read as noise at this size.
        (if (dashed) marks.contour else marks.body).forEach { p ->
            drawPath(p, c.ink2, style = Stroke(OUTLINE_STROKE * u, join = StrokeJoin.Round, pathEffect = effect))
        }
        if (OUTLINE_SPEED_DASH) marks.dash.forEach { p -> drawPath(p, c.ink2) }
    }
}

/** The caption's tie: a 1 dp `ink2` hairline from the glyph down to the lane, with a 1.5 dp dot at the glyph. It follows the bob. */
private fun DrawScope.drawTie(
    a: TrackAnimator,
    tie: Tie,
    w: Water,
    c: FootColors,
    now: Instant,
) {
    val px = 1.dp.toPx()
    val (x, y) =
        if (tie.id == BUOY_SPOT) {
            val bx = a.buoyX.value
            bx to w.rise + w.wave.y(bx) + TIE_BUOY + BOB * bobOf(0f, 0f, 0f, a.buoyWobble)
        } else {
            val g = a.glyphs.firstOrNull { it.id == tie.id && it.leaving == null } ?: return
            val gx = g.drawnX(now)
            val bead = g.to == FootLook.Bead || g.to == FootLook.Ring
            gx to w.rise + w.wave.y(gx) + (if (bead) TIE_BEAD else TIE_HULL) + bobFor(g.to, g, w)
        }
    val color = c.ink2.copy(alpha = c.ink2.alpha * tie.alpha)
    if (tie.laneTop > y * px) drawLine(color, Offset(x * px, y * px), Offset(x * px, tie.laneTop), TIE_STROKE * px, StrokeCap.Round)
    drawCircle(color, TIE_DOT * px, Offset(x * px, y * px))
}

/** The pier's fixed strokes and the buoy's shapes, parsed once from the board's path data (dp units). */
@Immutable
private class TrackGlyphs {
    val deck: Path = addPathNodes(DOCK_DECK).toPath()
    val bollard: Path = addPathNodes(DOCK_BOLLARD).toPath()
    val buoy: List<Path> = BUOY_SHAPES.map { addPathNodes(it).toPath() }
}

/**
 * The buoy at [x] dp: solid `ink` on a 3 dp `panel` halo, leaning 6°, in
 * front of the boats past your leave time and the departed one, so a missed
 * hull shows on both sides of it. It rides the wave, snapped to whole pixels
 * so it doesn't shimmer, with no bob of its own; tapped ([wobble]), it
 * borrows the boats' bob and rocks for 2 s.
 */
@Suppress("LongParameterList")
private fun DrawScope.drawBuoy(
    x: Float,
    w: Water,
    c: FootColors,
    glyphs: TrackGlyphs,
    alpha: Float,
    layer: Paint,
    wobble: Wobble?,
) {
    if (alpha <= 0f) return
    val px = 1.dp.toPx()
    val bx = x * px
    val by = ((w.rise + w.wave.y(x)) * px).roundToInt().toFloat() + BOB * bobOf(0f, 0f, 0f, wobble) * px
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
        glyphs.buoy.forEach { p ->
            drawPath(p, c.panel)
            drawPath(p, c.panel, style = Stroke(BUOY_HALO, join = StrokeJoin.Round))
        }
        glyphs.buoy.forEach { p -> drawPath(p, c.ink) }
    }
    if (faded) drawContext.canvas.restore()
}

/**
 * The pier: quiet, `ink2`, a plank deck running off to the shore on three
 * pilings, with one bollard at the berth. The pilings end 1 dp under the wave
 * at their x, and the wave is drawn over their feet afterwards. It never
 * moves; it is drawn over the boats, so a departed boat sails under it.
 */
@Suppress("LongParameterList")
private fun DrawScope.drawPier(
    bow: Float,
    w: Water,
    c: FootColors,
    glyphs: TrackGlyphs,
    alpha: Float,
    layer: Paint,
) {
    if (alpha <= 0f) return
    val px = 1.dp.toPx()
    val rise = w.rise * px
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
            Offset(at, rise + (w.wave.y(bow + x) + DOCK_PILING_UNDER) * px),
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
