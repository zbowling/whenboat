// Calm v3 building blocks (docs/design/components.md): icons, the mark, the
// wave with the boat, links, the flip button, the filled
// button, steppers and the fitted headline. Colours, type and geometry come
// only from ui/theme/WhenBoatTheme.kt.
package dev.whenboat.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.width
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.isSpecified
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.VectorGroup
import androidx.compose.ui.graphics.vector.VectorPath
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.graphics.vector.group
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.res.vectorResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.whenboat.app.R
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.capped

// ---- Icons (line icons on a 24-unit grid) -----------------------------------

private const val ICON_GRID = 24f
private const val STAR = "M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8Z"
private const val PUSHPIN_ENDS = "M15.2 3.2l5.6 5.6M10.6 13.4L6 18"
private const val PUSHPIN_HEAD = "M16.2 4.2L12 8.5l-5.3 1 7.8 7.8 1-5.3 4.3-4.2"

private fun lineIcon(
    name: String,
    vararg paths: String,
    width: Float = 1.6f,
): ImageVector = lineIcon(name, paths.asList(), width)

private fun lineIcon(
    name: String,
    paths: List<String>,
    width: Float,
    filled: String? = null,
): ImageVector =
    ImageVector
        .Builder(name, ICON_GRID.dp, ICON_GRID.dp, ICON_GRID, ICON_GRID)
        .apply {
            for (d in paths) {
                addPath(
                    pathData = addPathNodes(d),
                    fill = SolidColor(Color.Black).takeIf { d == filled },
                    stroke = SolidColor(Color.Black),
                    strokeLineWidth = width,
                    strokeLineCap = StrokeCap.Round,
                    strokeLineJoin = StrokeJoin.Round,
                )
            }
        }.build()

object WhenBoatIcons {
    /** A pinned route (`Your ferries`), and one that isn't. */
    val Star = lineIcon("star", listOf(STAR), width = 1.8f)
    val StarFilled = lineIcon("star-filled", listOf(STAR), width = 1.8f, filled = STAR)

    /** A folded map, as Apple's `map`: back to the whole bay. */
    val Map = lineIcon("map", listOf("M3.5 6.2L9 4l6 2.4 5.5-2.2v13.6L15 20l-6-2.4-5.5 2.2Z", "M9 4v13.6M15 6.4V20"), width = 1.8f)

    /** A round-headed pin, as Apple's `mappin`: centers the map on the rider. */
    val Pin = lineIcon("pin", listOf("M16 7a4 4 0 1 1-8 0a4 4 0 1 1 8 0Z", "M12 11v10"), width = 1.8f)

    /** The same with its head filled: where the rider leaves from, and a saved place. */
    val PinFilled =
        lineIcon(
            "pin-filled",
            listOf("M16 7a4 4 0 1 1-8 0a4 4 0 1 1 8 0Z", "M12 11v10"),
            width = 2.2f,
            filled = "M16 7a4 4 0 1 1-8 0a4 4 0 1 1 8 0Z",
        )

    /** Where the rider needs to be. */
    val Flag = lineIcon("flag", listOf("M5 3.5v17", "M5 4.5h14.5v9.5H5Z"), width = 2.2f, filled = "M5 4.5h14.5v9.5H5Z")

    /** Removes a saved place. */
    val Trash = lineIcon("trash", "M4.5 6.5h15M9.5 6.5V4h5v2.5M6.5 6.5l.8 13.5h9.4l.8-13.5M10 10v6.5M14 10v6.5", width = 1.6f)

    /** The rider's usual time. */
    val Clock = lineIcon("clock", "M20.5 12a8.5 8.5 0 1 1-17 0a8.5 8.5 0 1 1 17 0Z", "M12 7v5l3.2 2", width = 1.7f)

    /** A ferry terminal: a boat on the water. */
    val Ferry =
        lineIcon(
            "ferry",
            "M4 13.5h16l-2.2 4.5H6.2Z",
            "M7 13.5V9h10v4.5M10 9V5.5h4V9",
            "M3.5 21c1.5-1.2 3-1.2 4.3 0s2.8 1.2 4.2 0s2.8-1.2 4.2 0s2.8 1.2 4.3 0",
            width = 1.6f,
        )

    /** A pushpin: keeps the 3D map on the picked boat. */
    val Pushpin = lineIcon("pushpin", listOf(PUSHPIN_ENDS, PUSHPIN_HEAD), width = 1.8f)

    /** The same with its head filled: it is on. */
    val PushpinOn = lineIcon("pushpin-on", listOf(PUSHPIN_ENDS, PUSHPIN_HEAD), width = 1.8f, filled = PUSHPIN_HEAD)

    /** Android's own share sign: one point leading to two. */
    val Share =
        lineIcon(
            "share",
            "M20.5 5.5a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0Z",
            "M8.5 12a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0Z",
            "M20.5 18.5a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0Z",
            "M8.2 10.9l7.6-4.3M8.2 13.1l7.6 4.3",
            width = 1.8f,
        )

    /**
     * An eight-tooth outline gear (the same silhouette as Apple's `gearshape`
     * and the web board's). A circle with rays reads as a sun, i.e. a theme
     * toggle, so the teeth must be closed.
     */
    val Settings =
        lineIcon(
            "settings",
            "M10.32 5L10.61 2.7A9.4 9.4 0 0 1 13.39 2.7L13.68 5A7.2 7.2 0 0 1 15.76 5.86L17.59 4.44" +
                "A9.4 9.4 0 0 1 19.56 6.41L18.14 8.24A7.2 7.2 0 0 1 19 10.32L21.3 10.61" +
                "A9.4 9.4 0 0 1 21.3 13.39L19 13.68A7.2 7.2 0 0 1 18.14 15.76L19.56 17.59" +
                "A9.4 9.4 0 0 1 17.59 19.56L15.76 18.14A7.2 7.2 0 0 1 13.68 19L13.39 21.3" +
                "A9.4 9.4 0 0 1 10.61 21.3L10.32 19A7.2 7.2 0 0 1 8.24 18.14L6.41 19.56" +
                "A9.4 9.4 0 0 1 4.44 17.59L5.86 15.76A7.2 7.2 0 0 1 5 13.68L2.7 13.39" +
                "A9.4 9.4 0 0 1 2.7 10.61L5 10.32A7.2 7.2 0 0 1 5.86 8.24L4.44 6.41" +
                "A9.4 9.4 0 0 1 6.41 4.44L8.24 5.86A7.2 7.2 0 0 1 10.32 5Z",
            "M15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0Z",
            width = 1.5f,
        )

    /**
     * Directions (docs/design/directions.md): a soft diamond with an arrow
     * turning up and right, the silhouette of Material Symbols `directions`
     * and Apple's `arrow.triangle.turn.up.right.diamond`, drawn here in the
     * house line style.
     */
    val Directions =
        lineIcon(
            "directions",
            "M10.8 3.3a1.7 1.7 0 0 1 2.4 0l7.5 7.5a1.7 1.7 0 0 1 0 2.4l-7.5 7.5a1.7 1.7 0 0 1-2.4 0l-7.5-7.5a1.7 1.7 0 0 1 0-2.4Z",
            "M9.2 15.6v-2.6a2 2 0 0 1 2-2h4.6",
            "M13.6 8.8l2.2 2.2-2.2 2.2",
            width = 1.6f,
        )

    /**
     * Material's drop-down arrow (`arrow_drop_down`): after each stop's name,
     * it says the stop opens a picker (components.md "Route").
     */
    val DropDown: ImageVector =
        ImageVector
            .Builder("dropDown", ICON_GRID.dp, ICON_GRID.dp, ICON_GRID, ICON_GRID)
            .apply { addPath(addPathNodes("M7 10l5 5 5-5Z"), fill = SolidColor(Color.Black)) }
            .build()

    /** ↓↑: switch direction. */
    val Swap = lineIcon("swap", "M8 4v15M4.5 15.5 8 19l3.5-3.5M16 20V5M12.5 8.5 16 5l3.5 3.5", width = 1.9f)
    val Back = lineIcon("back", "M15 5l-7 7 7 7", width = 1.8f)
    val Bell = lineIcon("bell", "M6.5 16v-5a5.5 5.5 0 0 1 11 0v5l1.5 2h-14Z", "M10 20.5a2 2 0 0 0 4 0", width = 1.7f)
    val BellFilled: ImageVector =
        ImageVector
            .Builder("bellFilled", ICON_GRID.dp, ICON_GRID.dp, ICON_GRID, ICON_GRID)
            .apply {
                addPath(addPathNodes("M6.5 16v-5a5.5 5.5 0 0 1 11 0v5l1.5 2h-14Z"), fill = SolidColor(Color.Black))
                addPath(addPathNodes("M10 20.5a2 2 0 0 0 4 0Z"), fill = SolidColor(Color.Black))
            }.build()

    /** A reminder that is set but can't sound (notifications off), as Apple's `bell.slash`. */
    val BellSlash =
        lineIcon("bellSlash", "M6.5 16v-5a5.5 5.5 0 0 1 11 0v5l1.5 2h-14Z", "M10 20.5a2 2 0 0 0 4 0", "M4 4l16 16", width = 1.7f)

    /** A heading arrow, as on the Live boats tab (Apple's `location.north`): the way to a boat there. */
    val Heading = lineIcon("heading", "M12 3L19 20L12 16L5 20Z", width = 1.8f)

    /** How many people a boat carries, as `person.fill`. */
    val Person = lineIcon("person", "M15.6 7.6a3.6 3.6 0 1 1-7.2 0a3.6 3.6 0 1 1 7.2 0Z", "M5 20a7 7 0 0 1 14 0Z", width = 1.8f)

    /** ⓘ for notes and notices. */
    val Info = lineIcon("info", "M20.5 12a8.5 8.5 0 1 1-17 0a8.5 8.5 0 1 1 17 0Z", "M12 11v6", "M12 7.6v.1", width = 1.7f)

    /** A circle with a slash (Material `block`, SF Symbol `nosign`): a NO_SERVICE advisory, the same size and colour as ⓘ. */
    val NoService = lineIcon("noService", "M20.5 12a8.5 8.5 0 1 1-17 0a8.5 8.5 0 1 1 17 0Z", "M6 6l12 12", width = 1.7f)

    /**
     * A triangle with `!` (Material `warning`, SF Symbol `exclamationmark.triangle`): the track's
     * `Likely boarding` glyph (the engine's `TrackBoardingGlyph.Warning`), drawn in the caption's colour.
     */
    val Warning = lineIcon("warning", "M12 4 21.2 19.6H2.8Z", "M12 9.6v4.4", "M12 16.9v.1", width = 1.7f)
    val Minus = lineIcon("minus", "M6 12h12", width = 1.9f)

    /** ✓ on a selected day. */
    val Check = lineIcon("check", "M5 12.5l4.5 4.5L19 7.5", width = 1.9f)

    /** › for a settings row that opens another screen. */
    val Chevron = lineIcon("chevron", "M9.5 5.5 16 12l-6.5 6.5", width = 1.7f)

    /** ↗ for a row that opens the web. */
    val External = lineIcon("external", "M14 5h5v5", "M19 5l-8 8", "M17.5 13.5V19H5V6.5h5.5", width = 1.6f)

    /** A speaker for "Preview boat horn". */
    val Speaker =
        lineIcon("speaker", "M4.5 9.5v5h3.5l4.5 4v-13l-4.5 4Z", "M15.5 9a4 4 0 0 1 0 6", "M18 6.5a7.5 7.5 0 0 1 0 11", width = 1.6f)
    val Plus = lineIcon("plus", "M6 12h12M12 6v12", width = 1.9f)
    val Close = lineIcon("close", "M6.5 6.5l11 11M17.5 6.5l-11 11", width = 1.7f)

    // `Getting there` (travel-time.md "Bike" B4): the same glyph for each choice as Apple's
    // TimingSettingsSection (figure.walk, bicycle, car, bus), in this set's line style.

    /** A walker, as `figure.walk`. */
    val Walk = lineIcon("walk", ModeGlyphs.WALK, width = 1.7f)

    /** A bicycle, as `bicycle` (Material `directions_bike`): two wheels and a diamond frame. */
    val Bike = lineIcon("bike", ModeGlyphs.BIKE, width = 1.6f)

    /** A car, as `car`. */
    val Car = lineIcon("car", ModeGlyphs.CAR, width = 1.6f)

    /** Three sliders, as `slider.horizontal.3`: Custom time, in the rider's own minutes. */
    val Sliders = lineIcon("sliders", ModeGlyphs.SLIDERS, width = 1.6f)

    /**
     * The same four for the main screen's mode row (docs/design/mode-picker.md),
     * each in the line that, at the row's larger size, reads with the weight of
     * Apple's SF Symbol beside it: the solid walker, car and sliders heavier, the
     * open bicycle lighter. The settings list keeps the set's line.
     */
    val WalkBold = lineIcon("walkBold", ModeGlyphs.WALK, width = 2.1f)
    val BikeBold = lineIcon("bikeBold", ModeGlyphs.BIKE, width = 1.5f)
    val CarBold = lineIcon("carBold", ModeGlyphs.CAR, width = 1.9f)
    val SlidersBold = lineIcon("slidersBold", ModeGlyphs.SLIDERS, width = 1.9f)
}

/** The `Getting there` glyphs' paths on the 24-unit grid, shared by the settings list's and the mode row's lines. */
private object ModeGlyphs {
    val WALK =
        listOf(
            "M14.2 4.2a1.7 1.7 0 1 1-3.4 0a1.7 1.7 0 1 1 3.4 0Z",
            "M12 8.5l-1.6 6.2 3 2.8 1 4",
            "M10.4 14.7l-2.2 6.3",
            "M12 8.5l-3.2 2.4v3",
            "M12 8.5l2.2 2.8 3 .9",
        )
    val BIKE =
        listOf(
            "M9.6 16a3.6 3.6 0 1 1-7.2 0a3.6 3.6 0 1 1 7.2 0Z",
            "M21.6 16a3.6 3.6 0 1 1-7.2 0a3.6 3.6 0 1 1 7.2 0Z",
            "M6 16l3.6-6.8h6.6L18 16",
            "M6 16h5.6l4.6-6.8",
            "M11.6 16L9 7.2",
            "M7.6 7.2h3",
            "M16.2 9.2l-.8-2.6h2.2",
        )
    val CAR =
        listOf(
            "M4.5 12.5l1.8-5h11.4l1.8 5",
            "M3.5 12.5h17v4.5h-17Z",
            "M6 17v2.5M18 17v2.5",
            "M6.8 14.8h1.2M16 14.8h1.2",
        )
    val SLIDERS =
        listOf(
            "M3 6h9.8M17.2 6H21",
            "M17.2 6a2.2 2.2 0 1 1-4.4 0a2.2 2.2 0 1 1 4.4 0Z",
            "M3 12h3.3M10.7 12H21",
            "M10.7 12a2.2 2.2 0 1 1-4.4 0a2.2 2.2 0 1 1 4.4 0Z",
            "M3 18h8.3M15.7 18H21",
            "M15.7 18a2.2 2.2 0 1 1-4.4 0a2.2 2.2 0 1 1 4.4 0Z",
        )
}

// ---- The mark, the wave and the boat ------------------------------------------

/** The mark's outline width in its own 100-unit grid: about 1 dp at 40 dp wide (docs/design/woodstock.md). */
private const val MARK_EDGE = 2.4f

/**
 * The WhenBoat mark (res/drawable/whenboat_mark.xml, generated from web/brand),
 * recoloured at the use site: hull and funnel → [hull] (`ink`), speed dash →
 * [dash] (`sea`, which is WhenBoat's `blue`), so it reads in dark mode and
 * increased contrast. A specified [edge] outlines the hull and funnel (window
 * cut-outs included) with round joins: Woodstock's yellow boat on a light panel.
 */
@Composable
fun Mark(
    modifier: Modifier = Modifier,
    width: Dp = 40.dp,
    hull: Color = WB.colors.ink,
    dash: Color = WB.colors.sea,
    edge: Color = Color.Unspecified,
) {
    val src = ImageVector.vectorResource(R.drawable.whenboat_mark)
    val recolored =
        remember(src, hull, dash, edge) {
            // The generated mark uses navy for the hull and vermilion for the dash.
            fun isDash(c: Color) = c.red > c.blue

            fun map(c: Color) = if (isDash(c)) dash else hull
            ImageVector
                .Builder(src.name, src.defaultWidth, src.defaultHeight, src.viewportWidth, src.viewportHeight)
                .apply {
                    fun copy(g: VectorGroup) {
                        group(g.name, g.rotation, g.pivotX, g.pivotY, g.scaleX, g.scaleY, g.translationX, g.translationY, g.clipPathData) {
                            for (node in g) {
                                when (node) {
                                    is VectorGroup -> {
                                        copy(node)
                                    }

                                    is VectorPath -> {
                                        val fill = node.fill as? SolidColor
                                        val outlined = edge.isSpecified && fill != null && !isDash(fill.value)
                                        addPath(
                                            pathData = node.pathData,
                                            pathFillType = node.pathFillType,
                                            name = node.name,
                                            fill = fill?.let { SolidColor(map(it.value)) },
                                            stroke =
                                                if (outlined) {
                                                    SolidColor(edge)
                                                } else {
                                                    (node.stroke as? SolidColor)?.let { SolidColor(map(it.value)) }
                                                },
                                            strokeLineWidth = if (outlined) MARK_EDGE else node.strokeLineWidth,
                                            strokeLineJoin = if (outlined) StrokeJoin.Round else node.strokeLineJoin,
                                        )
                                    }
                                }
                            }
                        }
                    }
                    copy(src.root)
                }.build()
        }
    Image(recolored, contentDescription = null, modifier = modifier.size(width, width / 2))
}

/** The wave's box: 390 × 34, stretched to the panel's width (tokens.md). */
private const val WAVE_W = 390f
private const val WAVE_H = 34f
private val WAVE_HEIGHT = 34.dp

/** The wave line's box, for tests that measure the panel. A test tag only: TalkBack still has nothing to read there. */
internal const val WAVE_TAG = "wave"

/** The boat sits 52 dp from the trailing edge with its hull on the crest, 9 dp above the wave box. */
private val BOAT_END = 52.dp
internal val BOAT_RISE = 9.dp

/** The second crest is at x = 300 of the 390-wide box; at that width the boat's trailing edge is 52 from the end. */
private const val CREST_TO_END = 90f / WAVE_W
private val BOAT_PAST_CREST = 38.dp

/**
 * Where the boat sits from the trailing edge for a wave [width] wide. The wave
 * stretches, so on a wider panel the crest moves away from the edge; the boat
 * follows it (never closer than the design's 52).
 */
fun boatEnd(width: Dp): Dp = maxOf(BOAT_END, width * CREST_TO_END - BOAT_PAST_CREST)

/** Below this width the boat is dropped and only the wave remains. */
private val BOAT_MIN_WIDTH = 120.dp

/**
 * The single wave line with the boat riding it: the panel's foot. Static, never
 * animated. Decorative, so it is hidden from screen readers. The wave is `sea`
 * (WhenBoat: `blue` at 70 %); the boat is `boat` with its `boatEdge`.
 */
@Composable
fun WaveWithBoat(
    modifier: Modifier = Modifier,
    showBoat: Boolean = true,
) {
    val sea = WB.colors.sea
    val waveAlpha = WB.colors.waveAlpha
    BoxWithConstraints(modifier.fillMaxWidth().height(WAVE_HEIGHT + BOAT_RISE)) {
        Canvas(
            Modifier
                .fillMaxWidth()
                .height(WAVE_HEIGHT)
                .align(Alignment.BottomStart)
                .testTag(WAVE_TAG),
        ) {
            val sx = size.width / WAVE_W
            val sy = size.height / WAVE_H

            fun x(v: Float) = v * sx

            fun y(v: Float) = v * sy
            // M0 22 C40 22 60 14 100 14 S160 22 200 22 S260 14 300 14 S360 22 390 22
            val p =
                Path().apply {
                    moveTo(x(0f), y(22f))
                    cubicTo(x(40f), y(22f), x(60f), y(14f), x(100f), y(14f))
                    cubicTo(x(140f), y(14f), x(160f), y(22f), x(200f), y(22f))
                    cubicTo(x(240f), y(22f), x(260f), y(14f), x(300f), y(14f))
                    cubicTo(x(340f), y(14f), x(360f), y(22f), x(390f), y(22f))
                }
            drawPath(p, sea.copy(alpha = waveAlpha), style = Stroke(width = 2.dp.toPx(), cap = StrokeCap.Round))
        }
        if (showBoat && maxWidth >= BOAT_MIN_WIDTH) {
            Mark(Modifier.align(Alignment.TopEnd).padding(end = boatEnd(maxWidth)), hull = WB.colors.boat, edge = WB.colors.boatEdge)
        }
    }
}

// ---- Text --------------------------------------------------------------------

/** Uppercase `ink2` label (`EVENING · AUTOMATIC · FROM`, `TO`, section headers), capped near AX2. */
@Composable
fun Label(
    text: String,
    modifier: Modifier = Modifier,
    color: Color = WB.colors.ink2,
    onTextLayout: (TextLayoutResult) -> Unit = {},
) {
    Text(
        text.uppercase(),
        modifier = modifier,
        style = capped(WB.type.routeLabel, WB.type.routeLabelMax),
        color = color,
        onTextLayout = onTextLayout,
    )
}

/** A quiet text action in `blue`, in a 48 dp target. */
@Composable
fun TextLink(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    style: TextStyle = WB.type.link,
    color: Color = WB.colors.blue,
    icon: ImageVector? = null,
    iconModifier: Modifier = Modifier,
    /** Space at both ends, inside what a tap marks. */
    inset: Dp = 0.dp,
) {
    val press = remember { MutableInteractionSource() }
    Row(
        modifier
            .heightIn(min = Space.target)
            .clickable(press, LocalIndication.current, role = Role.Button, onClick = onClick)
            .gives(press)
            .padding(horizontal = inset),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            // The icon grows with the text at large font sizes.
            val size = maxOf(18.dp, with(LocalDensity.current) { style.fontSize.toDp() } * 1.15f)
            Icon(icon, contentDescription = null, tint = color, modifier = Modifier.padding(end = 10.dp).size(size).then(iconModifier))
        }
        Text(text, style = style, color = color)
    }
}

/**
 * A 44 dp circle with a `blue` icon, inside a 48 dp target: filled with `panel`
 * for the flip button, or a `control` outline for steppers (3:1, the circle is its only edge). TalkBack says
 * [description], the hint "Double-tap to [clickLabel]" (null: "to activate"),
 * and [state] (a stepper's value), which it speaks again whenever it changes.
 */
@Composable
fun CircleButton(
    icon: ImageVector,
    description: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    filled: Boolean = true,
    clickLabel: String? = null,
    state: String? = null,
    iconModifier: Modifier = Modifier,
) {
    val press = remember { MutableInteractionSource() }
    Box(
        modifier
            .sizeIn(minWidth = Space.target, minHeight = Space.target)
            .clip(WB.shapes.circle)
            .clickable(press, LocalIndication.current, enabled, clickLabel, Role.Button, onClick = onClick)
            .semantics {
                contentDescription = description
                if (state != null) stateDescription = state
            },
        contentAlignment = Alignment.Center,
    ) {
        val face =
            if (filled) {
                Modifier.background(WB.colors.panel, WB.shapes.circle)
            } else {
                Modifier.border(WB.shapes.hairline, WB.colors.control, WB.shapes.circle)
            }
        Box(Modifier.gives(press, PRESS_ROUND).size(Space.flip).then(face), contentAlignment = Alignment.Center) {
            Icon(
                icon,
                contentDescription = null,
                tint = if (enabled) WB.colors.blue else WB.colors.ink2,
                modifier = Modifier.size(22.dp).then(iconModifier),
            )
        }
    }
}

/** The one filled button: `blue` with `bg` text (white in light), radius 14, 50 tall. */
@Composable
fun PrimaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    /** TalkBack's hint, after "Double-tap to" (null: "to activate"). */
    clickLabel: String? = null,
) {
    val press = remember { MutableInteractionSource() }
    Box(
        modifier
            .gives(press)
            .fillMaxWidth()
            .heightIn(min = 50.dp)
            .clip(WB.shapes.button)
            .background(if (enabled) WB.colors.blue else WB.colors.panel)
            .clickable(press, LocalIndication.current, enabled, clickLabel, Role.Button, onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 12.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, style = WB.type.button, color = if (enabled) WB.colors.bg else WB.colors.ink2)
    }
}

/** The widest value a stepper shows (three digits; Arimo's digits are tabular). */
private const val STEPPER_WIDEST = 888

@Composable
fun Hairline(modifier: Modifier = Modifier) = HorizontalDivider(modifier = modifier, thickness = WB.shapes.hairline, color = WB.colors.rule)

/**
 * `Getting there   −  15 min  +`. The value is minutes, written with the
 * app language's own unit (`minutes_short`: `15 min`, `15 分鐘`, `15 phút`),
 * never a literal `min`. It sits in a fixed, centred slot as wide as the
 * widest value it can take, so the − and + buttons line up from row to row
 * and don't move under the finger when the digits change.
 */
@Composable
fun Stepper(
    label: String,
    value: Int,
    onChange: (Int) -> Unit,
    modifier: Modifier = Modifier,
    min: Int = 0,
    max: Int = 180,
    /** What TalkBack calls it, when [label] alone repeats another stepper's on the screen (`Boarding margin, evening`). */
    spokenLabel: String = label,
) {
    val style = WB.type.rowTime
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    val widest = stringResource(R.string.minutes_short, STEPPER_WIDEST)
    val slot =
        with(density) {
            measurer
                .measure(widest, style, softWrap = false)
                .size.width
                .toDp()
        } + 4.dp
    Row(modifier.fillMaxWidth().heightIn(min = 56.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f).padding(end = 8.dp), style = WB.type.body, color = WB.colors.ink)
        // The value is each button's state, so TalkBack says the new value after every press ("1 minute", "15 minutes").
        val spokenValue = pluralStringResource(R.plurals.minutes_spoken, value, value)
        val spokenState = stringResource(R.string.stepper_value, spokenLabel, spokenValue)
        CircleButton(
            WhenBoatIcons.Minus,
            stringResource(R.string.stepper_less, spokenLabel),
            { onChange((value - 1).coerceAtLeast(min)) },
            enabled = value > min,
            filled = false,
            state = spokenValue,
        )
        Text(
            stringResource(R.string.minutes_short, value),
            Modifier.padding(horizontal = 6.dp).width(slot).semantics { contentDescription = spokenState },
            style = style,
            color = WB.colors.ink,
            textAlign = TextAlign.Center,
            maxLines = 1,
        )
        CircleButton(
            WhenBoatIcons.Plus,
            stringResource(R.string.stepper_more, spokenLabel),
            { onChange((value + 1).coerceAtMost(max)) },
            enabled = value < max,
            filled = false,
            state = spokenValue,
        )
    }
}

/** A text field in the theme. */
@Composable
internal fun fieldColors() =
    OutlinedTextFieldDefaults.colors(
        focusedBorderColor = WB.colors.blue,
        // A field's outline is its only edge: `control` (3:1), never the 1.2:1 hairline.
        unfocusedBorderColor = WB.colors.control,
        cursorColor = WB.colors.blue,
        focusedLabelColor = WB.colors.blue,
        unfocusedLabelColor = WB.colors.ink2,
        focusedTextColor = WB.colors.ink,
        unfocusedTextColor = WB.colors.ink,
    )
