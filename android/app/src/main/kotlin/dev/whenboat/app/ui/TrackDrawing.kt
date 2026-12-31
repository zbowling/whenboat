// How the track is drawn (TrackFoot.kt lays it out, TrackAnimator.kt moves
// it): the wave, the boats from the mark's own paths, the lamp buoy, the pier
// and the caption's tie. Nothing here holds state of its own.
// Rules: docs/design/track-continuum.md.
package dev.whenboat.app.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.remember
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
import androidx.compose.ui.graphics.isSpecified
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathNode
import androidx.compose.ui.graphics.vector.VectorGroup
import androidx.compose.ui.graphics.vector.VectorPath
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.graphics.vector.toPath
import androidx.compose.ui.res.vectorResource
import androidx.compose.ui.unit.dp
import dev.whenboat.app.R
import java.time.Instant
import kotlin.math.roundToInt

/** The docked boat's bow is this far ahead of its center (the mark's bow is at 97 of its 100 units). */
private const val BOW = 19f

/** The mark is drawn 40 × 20 dp from its 100 × 50 grid; it pivots at its waterline. */
private const val MARK_SCALE = 0.4f
private const val MARK_HALF = 20f
private const val WATERLINE = 19f

/** The mark's top sits 9 dp above the wave's box when docked at phase 0, exactly the v3 pose. */
private const val DOCKED_TOP = -9f

/** A fading glyph's layer reaches this far past its box (the tilt and the outline's stroke). */
private const val LAYER_PAD = 4f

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

// The pier and the buoy (the glyph board's Dock 1 and Buoy 1). The path data is the glyph board's; units are dp.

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

private const val HALF = 0.5f

@Immutable
internal data class FootColors(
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
internal class Tie(
    val id: String,
    val alpha: Float,
    val laneTop: Float,
)

/** The mark's shapes in its own 100-unit grid, from the generated drawable (never hand-copied). */
@Immutable
internal class MarkPaths(
    /** Hull and funnel. */
    val body: List<Path>,
    /** Hull and funnel without the windows: each shape's outer contour, for outlines and the small later-sailing mark. */
    val contour: List<Path>,
    /** The speed dash. */
    val dash: List<Path>,
)

@Composable
internal fun rememberMarkPaths(): MarkPaths {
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
internal fun DrawScope.drawTrack(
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
internal class TrackGlyphs {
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
