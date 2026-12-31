// The answer panel's foot: the stable rail (docs/design/track-continuum.md).
// The wave is a ruler of time that never depends on the mode: every sailing in the window sits where its timetable
// puts it and steps one minute toward the pier each minute; the lamp buoy is
// your cut-off for the way you're getting there. A mode switch moves only the
// buoy (a 600 ms slide): each boat it crosses changes its look as it passes,
// and the light hops to your boat in one beat. No boat appears, vanishes or
// moves because of a mode switch. A missed boat keeps its own time, under the
// buoy drawn in front on its halo; a boat that left sails on past the berth,
// under the pier, and fades. The pier and buoy are the glyph board's Dock 1
// "Plank pier to shore" and Buoy 1 "Lamp buoy".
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
import androidx.compose.animation.core.EaseIn
import androidx.compose.animation.core.EaseInOut
import androidx.compose.animation.core.EaseOut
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onVisibilityChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.preferredFrameRate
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
import dev.whenboat.app.Variant
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.capped
import dev.whenboat.core.engine.RailCaption
import dev.whenboat.core.engine.RailMark
import dev.whenboat.core.engine.TRACK_MIN_WIDTH
import dev.whenboat.core.engine.TrackBoardingGlyph
import dev.whenboat.core.engine.tr
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.time.Duration
import java.time.Instant

// ---- Geometry, dp -----------------------------------------------------------------

/** The lane's top, in the wave's box (6 dp under the lowest the drifting wave reaches). */
private val LABEL_TOP = 28.dp

/** Under the lane. */
private val LANE_BOTTOM = 5.dp

/** The wave's box height (tokens.md: 390 × 34). */
private val WAVE_BOX = 34.dp

/** The panel's text inset: the boarding label never runs left of it. */
private const val TEXT_INSET = 22f

/**
 * The widest resting label the engine can give, `Likely boarding` (no time),
 * in the engine's language (`track.likelyBoarding`), measured with its glyph
 * before it: one line or two at the berth.
 */
private const val WIDEST_LABEL_KEY = "track.likelyBoarding"

/** The boarding glyph's side and its gap before the words, in ems of the label's (capped) size. */
private const val GLYPH_EM = 1.05f
private const val GLYPH_GAP_EM = 0.3f

/** An accessibility element's width along the rail: 48 dp, across the whole foot. */
private val TARGET_WIDTH = ELEMENT_WIDTH.dp

// ---- Motion, ms ---------------------------------------------------------------------

private const val LABEL_IN_MS = 300
private const val LABEL_OUT_MS = 200
private const val LABEL_RISE = 3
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
internal class AmbientState {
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
