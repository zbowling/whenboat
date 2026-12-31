@file:Suppress("MagicNumber") // The illustration's colors, milliseconds and sizes in dp.

// The miniature Bay (docs/design/studies/bay/README.md): the operator's boats as
// models where they last reported. One finger pans, a pinch zooms, a twist turns
// the table and two fingers up or down tilt it. With the view kept on a boat, one
// finger turns and tilts the table around it. A tap picks a boat, and a tap on
// none unselects it.

package dev.whenboat.app.ui.bay

import android.app.ActivityManager
import android.content.Context
import android.graphics.Bitmap
import android.view.SurfaceView
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.neverEqualPolicy
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.input.pointer.AwaitPointerEventScope
import androidx.compose.ui.input.pointer.PointerInputChange
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.compose.LifecycleResumeEffect
import dev.whenboat.app.R
import dev.whenboat.app.data.VesselsDoc
import dev.whenboat.app.ui.WhenBoatIcons
import dev.whenboat.app.ui.theme.Arimo
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.LiveOpening
import dev.whenboat.core.model.BusyDoc
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import java.time.Instant
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.min

private const val GLES_3 = 0x30000
private const val ZOOM_STEP = 1.6
private const val OFF_ALPHA = 0.4f

/** The lamps are on enough that lines over the map have to be pale. */
private const val DARK = 0.5

private const val COPYRIGHT = "https://www.openstreetmap.org/copyright"

// The illustration's own colors (docs/design/miniatures.md), the same in light and dark.
private val You = Color(0xFF0A6EF0)
private val Navy = Color(0xFF102C48)

/** The names' lines after dark. */
private val Pale = Color(0xFFDBE9F5)
private val Edge = Color(0xFF092338)
private val Paper = Color(0xFFF5FBFC)
private val Event = Color(0xFFFFEFD5)
private val Yellow = Color(0xFFFFCC42)
private val Blue = Color(0xFF1762AA)

/** The ferry on a callout, in dp from its left edge. */
private val FERRY =
    listOf(
        listOf(0f to 9.5f, 12f to 9.5f, 10f to 13.5f, 1.5f to 13.5f),
        listOf(2.5f to 5.5f, 8f to 5.5f, 9.5f to 8.5f, 2.5f to 8.5f),
    )

/**
 * The 3D Live boats map's state, kept through tab changes: the models once they
 * have loaded, the choice of map, and the rider's place on the table.
 */
@Suppress("TooManyFunctions") // What the screen can do to the map, one small function each.
class BayStage internal constructor(
    home: BayHome = BayHome.Bay,
    /** The models; null in tests of the map alone. */
    private val source: BaySource? = null,
    /** A steady clock (`AppGraph.elapsedMillis`), for the motion. */
    private val elapsedMillis: () -> Long,
) {
    internal val scene = BayScene(home)

    /** Changes with every change to [scene], so what draws it follows. */
    internal var frame by mutableStateOf(BayFrame.of(scene), neverEqualPolicy())
        private set
    internal var models by mutableStateOf<BayKept?>(null)
        private set
    internal var renderer by mutableStateOf<BayRenderer?>(null)
        private set

    /** The light the rider picked in Settings. */
    var light by mutableStateOf(MapLight.Day)

    /** Past counts of riders, which the cars in the parking lots follow. */
    var riders by mutableStateOf<BusyDoc?>(null)

    /** Seconds the water has been moving. It moves only while the map does anyway. */
    internal var ripple = 0.0
        private set
    private var ticked = 0L

    /** The models or a way to draw them are missing: the 2D map takes over. */
    var failed by mutableStateOf(false)
        internal set

    /** The rider chose the 2D map. */
    var flat by mutableStateOf(false)

    private var live = false

    /**
     * The map has shown a live report, so it stays when the feed drops. One that
     * drops while the models load leaves the 2D map.
     */
    var opened by mutableStateOf(false)
        private set

    internal fun change(edit: BayScene.() -> Unit) {
        scene.edit()
        frame = BayFrame.of(scene)
        onBoat = scene.picked != null
        pinned = scene.pinned
    }

    /** A poll's boats, gliding from their last reports if [animated]. */
    fun show(
        doc: VesselsDoc?,
        picked: String?,
        animated: Boolean,
    ) = change {
        live = doc?.status == "live"
        if (live && models != null) opened = true
        update(doc?.terminals.orEmpty(), doc?.takeIf { it.status == "live" }?.vessels.orEmpty(), clock(animated))
        if (picked != this.picked) pick(picked)
    }

    /** Picks a boat, goes to it and stays on it. */
    fun focus(
        id: String,
        animated: Boolean,
    ) = change {
        pick(id, clock(animated))
        focus(clock(animated))
    }

    /** Goes in on boats at one dock. */
    internal fun focusOn(
        ids: List<String>,
        animated: Boolean,
    ) = change { focusOn(ids, clock(animated)) }

    /** The callouts on screen, for a tap on one. */
    internal var callouts: List<BayCallout> = emptyList()

    /** No boat is picked any more: back to the view from before the pick. */
    fun unpick(animated: Boolean) = change { pick(null, clock(animated)) }

    /** Keeps the view on the picked boat, or lets a drag pan again. */
    fun keep(
        on: Boolean,
        animated: Boolean,
    ) = change { keep(on, clock(animated)) }

    /** The view is kept on the picked boat. */
    var pinned by mutableStateOf(false)
        private set

    /** A boat on the table is picked. */
    var onBoat by mutableStateOf(false)
        private set

    /** Whether a boat is on the table: the list also has boats past its edge. */
    fun shows(id: String) = scene.boats.any { it.id == id }

    /** The boat where it is, in the light of [at], for a shared card; null without 3D or for a boat off the table. */
    internal suspend fun picture(
        boat: String,
        width: Int,
        height: Int,
        at: Instant,
    ): Bitmap? =
        renderer?.let { draw ->
            // The land is read again for it, away from the screen's thread.
            models?.let { kept -> scene.shot(boat)?.let { view -> withContext(Dispatchers.Default) { view(kept.land()) } } }?.let {
                draw.picked = light
                draw.picture(it, width, height, at)
            }
        }

    /** Moves everything on to the present. */
    internal fun tick() {
        val at = elapsedMillis()
        ripple += min(MAX_STEP_MS, at - ticked) / 1000.0
        ticked = at
        change { tick(at / 1000.0) }
    }

    fun calm(camera: Boolean) = change { calm(camera) }

    /** Shows where the rider is, and centres it if [centred]. The place stays in memory. */
    fun showMe(
        lat: Double,
        lon: Double,
        centred: Boolean,
        animated: Boolean,
    ) = change {
        val at = BayPoint.at(lat, lon)
        me = at
        if (centred) focusOn(at, clock(animated))
    }

    /** Opens on the rider and their dock, or as usual with null, unless the rider has moved the map. */
    fun open(
        opening: LiveOpening?,
        lat: Double,
        lon: Double,
        animated: Boolean,
    ) = change { open(opening, BayPoint.at(lat, lon), clock(animated)) }

    /** The tab [closed], or location went off: the rider's place is dropped. */
    fun leave(closed: Boolean) = change { leave(closed) }

    fun reset(animated: Boolean) = change { reset(clock(animated)) }

    fun pause() = change { pause() }

    /** The opening view in 3D again, as when the app starts. */
    fun forget() {
        flat = false
        reset(animated = false)
        leave(closed = true)
    }

    suspend fun load(context: Context) {
        if (models != null || failed) return
        val gl = (context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).deviceConfigurationInfo.reqGlEsVersion
        val read =
            if (gl < GLES_3) {
                null
            } else {
                withContext(Dispatchers.IO) { runCatching { source?.load() }.getOrNull() }
            }
        val ready = read?.let { bayRenderer(context, it) }
        if (read == null || ready == null) {
            failed = true
        } else {
            renderer = ready
            loaded(read)
            source?.check(read.pack)
        }
    }

    internal fun loaded(read: BayModels) {
        change { use(read.pack, read.kept.ground) }
        models = read.kept
        if (live) opened = true
    }

    /** The app is done with the map. */
    fun close() {
        renderer?.close()
        renderer = null
    }

    private fun clock(animated: Boolean) = if (animated) elapsedMillis() / 1000.0 else null
}

/** The most the water moves on in one frame, after a wait. */
private const val MAX_STEP_MS = 100L

/** The wait between the frames of a glide, on top of a frame. */
private const val GLIDE_FRAME_MS = 16L

@Composable
fun BayTable(
    stage: BayStage,
    /** What the list covers on the left, or at the bottom when it is part open: the map is framed in the rest. */
    sidebar: Dp,
    footer: Dp,
    /** How far up the list reaches now. The map stays still as it moves. */
    cover: Dp,
    /** The size of the buttons in the top corner: names stay clear of them. */
    controls: Pair<Dp, Dp>,
    onPick: (String?) -> Unit,
    /** What a screen reader calls the map. */
    label: String,
    /** The time, which sets the light. */
    now: () -> Instant,
    modifier: Modifier = Modifier,
    /** Whether the camera moves to what a tap picks, or cuts to it. */
    animated: Boolean = true,
) {
    val context = LocalContext.current
    val density = LocalDensity.current.density
    LaunchedEffect(stage) { stage.load(context) }
    LifecycleResumeEffect(stage) { onPauseOrDispose { stage.pause() } }
    LaunchedEffect(sidebar, footer, cover) {
        stage.change {
            resize { it.copy(sidebar = sidebar.value.toDouble(), footer = footer.value.toDouble(), cover = cover.value.toDouble()) }
        }
    }
    Box(
        modifier.background(Edge).onSizeChanged {
            stage.change { resize { c -> c.copy(width = (it.width / density).toDouble(), height = (it.height / density).toDouble()) } }
        },
    ) {
        val renderer = stage.renderer ?: return@Box
        val pick by rememberUpdatedState(onPick)
        val moving by remember(stage) { derivedStateOf { stage.frame.moving } }
        LaunchedEffect(moving) {
            while (stage.frame.moving) {
                withFrameNanos { stage.tick() }
                // A glide between reports is slow: half the frames are enough.
                if (!stage.frame.steering) delay(GLIDE_FRAME_MS)
            }
        }
        // Until the first frame is there, the surface would be black.
        var shown by remember(renderer) { mutableStateOf(false) }
        LaunchedEffect(renderer) {
            while (!renderer.shown()) withFrameNanos {}
            shown = true
        }
        BaySurface(stage, renderer, now)
        Box(
            Modifier
                .fillMaxSize()
                .semantics {
                    contentDescription = label
                    role = Role.Image
                }.bayHands(stage, animated) { pick(it) },
        )
        if (shown) {
            Names(stage, sidebar, cover, controls) {
                renderer.picked = stage.light
                renderer.light(now()).lamps > DARK
            }
            Corner(stage, cover)
        } else {
            Box(Modifier.matchParentSize().background(Edge))
        }
    }
}

/** The map's surface: it draws when the frame changes, and never on its own. */
@Composable
private fun BoxScope.BaySurface(
    stage: BayStage,
    renderer: BayRenderer,
    now: () -> Instant,
) {
    val context = LocalContext.current
    val density = LocalDensity.current.density.toDouble()
    val view = remember(renderer) { SurfaceView(context) }
    val time by rememberUpdatedState(now)
    // Counts what asks for a frame, besides a change to the scene: a new surface, or a GPU that was busy.
    var asked by remember(renderer) { mutableIntStateOf(0) }
    DisposableEffect(view) {
        renderer.attach(view) { asked++ }
        onDispose { renderer.detach(view) }
    }
    val frame = stage.frame
    val light = stage.light
    val riders = stage.riders
    LaunchedEffect(frame, asked, light, riders) {
        renderer.picked = light
        renderer.riders = riders
        if (renderer.draw(frame, time(), stage.ripple, density)) return@LaunchedEffect
        withFrameNanos { asked++ }
    }
    AndroidView(factory = { view }, modifier = Modifier.matchParentSize())
}

/** The gestures on the table; a tap gives the boat under it, or null. */
internal fun Modifier.bayHands(
    stage: BayStage,
    animated: Boolean = true,
    pick: (String?) -> Unit,
) = pointerInput(stage, animated) { awaitEachGesture { hands(stage) { tap(stage, it, animated, pick) } } }

/** A tap on a boat or its callout picks it, one on a count of boats goes in on them, and one on none unselects. */
private fun tap(
    stage: BayStage,
    at: Offset,
    animated: Boolean,
    pick: (String?) -> Unit,
) {
    val (x, y) = at.x.toDouble() to at.y.toDouble()

    // On a callout, or else within a few dp of one.
    fun on(by: Double) =
        stage.callouts.firstOrNull { c ->
            c.rect?.let { x in it.x - by..it.right + by && y in it.y - by * 1.5..it.bottom + by * 1.5 } == true
        }
    val hit = on(0.0) ?: on(4.0)
    when {
        hit == null -> pick(stage.scene.boatAt(x, y))
        hit.boats.size == 1 -> pick(hit.boats[0])
        else -> stage.focusOn(hit.boats, animated)
    }
}

/**
 * One gesture on the table. Two fingers either tilt it (moving up or down
 * together) or zoom, turn and move it, whichever they do first.
 */
private suspend fun AwaitPointerEventScope.hands(
    stage: BayStage,
    tapped: (Offset) -> Unit,
) {
    val slop = viewConfiguration.touchSlop
    val first = awaitFirstDown()
    val two = TwoFingers(slop, density)
    var travelled = Offset.Zero
    var tap = true
    var last = first.uptimeMillis
    do {
        val event = awaitPointerEvent()
        val held = event.changes.filter { it.pressed && it.previousPressed }
        last = event.changes.first().uptimeMillis
        if (held.size >= 2) {
            tap = false
            two.move(held[0] to held[1])?.let { edit -> stage.change(edit) }
        } else if (held.size == 1) {
            val by = held[0].positionChange()
            travelled += by
            if (travelled.getDistance() > slop) tap = false
            val at = held[0].position / density
            if (!tap) stage.change { drag((by.x / density).toDouble(), (by.y / density).toDouble(), at.x.toDouble(), at.y.toDouble()) }
        }
        event.changes.forEach { it.consume() }
    } while (event.changes.any { it.pressed })
    if (tap && last - first.uptimeMillis < viewConfiguration.longPressTimeoutMillis) {
        tapped(first.position / density)
    }
}

/** What two fingers are doing, decided once they have gone further than a touch wobbles. */
private class TwoFingers(
    private val slop: Float,
    private val density: Float,
) {
    private var tilting: Boolean? = null
    private var spread = 1f
    private var twisted = 0f
    private var shifted = Offset.Zero

    /** The change for this step, or null while it could still be either. */
    fun move(fingers: Fingers): (BayScene.() -> Unit)? {
        spread *= fingers.spread()
        twisted += fingers.twist()
        shifted += fingers.shift()
        val opened = maxOf(abs(spread - 1), abs(twisted)) * fingers.reach()
        val apart = opened > slop || (abs(shifted.x) > slop && abs(shifted.x) >= abs(shifted.y))
        tilting = tilting ?: if (apart) false else true.takeIf { abs(shifted.y) > slop }
        return when (tilting) {
            true -> ({ tiltBy(-fingers.shift().y / density * BayScene.ORBIT_STEP) })
            false -> ({ take(fingers, density) })
            null -> null
        }
    }
}

private typealias Fingers = Pair<PointerInputChange, PointerInputChange>

private fun Fingers.middle() = (first.position + second.position) / 2f

private fun Fingers.shift() = middle() - (first.previousPosition + second.previousPosition) / 2f

/** Half the distance between the fingers. */
private fun Fingers.reach() = (first.position - second.position).getDistance() / 2

private fun Fingers.spread(): Float {
    val before = (first.previousPosition - second.previousPosition).getDistance()
    return if (before < 1f) 1f else (first.position - second.position).getDistance() / before
}

/** How far the fingers turned, clockwise in radians. */
private fun Fingers.twist(): Float {
    val a = first.previousPosition - second.previousPosition
    val b = first.position - second.position
    return atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y)
}

/** Zooms, turns and moves the table with two fingers. */
private fun BayScene.take(
    fingers: Fingers,
    density: Float,
) {
    val at = fingers.middle() / density
    val by = fingers.shift() / density
    zoomBy(fingers.spread().toDouble(), at.x.toDouble(), at.y.toDouble(), moved = ScreenPoint(by.x.toDouble(), by.y.toDouble()))
    turnBy(fingers.twist().toDouble(), at.x.toDouble(), at.y.toDouble())
}

/** The names over the map. The list says the same to TalkBack. */
@Composable
private fun Names(
    stage: BayStage,
    sidebar: Dp,
    cover: Dp,
    controls: Pair<Dp, Dp>,
    dark: () -> Boolean,
) {
    val density = LocalDensity.current
    val measurer = rememberTextMeasurer(cacheSize = 64)
    // Fixed in size, as map lettering is: they sit among the models.
    val style = with(density) { TextStyle(fontFamily = Arimo, fontSize = 12.dp.toSp(), fontWeight = FontWeight.SemiBold) }
    val small = with(density) { style.copy(fontSize = 11.dp.toSp()) }
    val events =
        mapOf(
            "oracle-park" to stringResource(R.string.live_oracle_dock),
            "pier-48" to stringResource(R.string.live_pier_48_dock),
        )
    Canvas(Modifier.fillMaxSize()) {
        val c = stage.frame.camera
        val (w, h) = controls
        val left = if (sidebar > 0.dp) c.width - w.value else 0.0
        val keep =
            listOfNotNull(
                // The rider's dot.
                stage.scene.rider
                    ?.let { BayRect(it.x - 11, it.y - 11, 22.0, 22.0) },
                BayRect(left, 0.0, w.value.toDouble(), h.value.toDouble()),
                BayRect(c.width - 68, c.height - cover.value - 151, 68.0, 105.0),
            )
        val labels = stage.scene.labels(events, keep) { (measurer.measure(it, style).size.width / this.density).toDouble() }
        for ((a, b) in labels.mapNotNull { it.line }) drawLine(if (dark()) Pale else Navy, a.px(this), b.px(this), 1.dp.toPx())
        stage.scene.rider?.let { rider ->
            val at = rider.px(this)
            drawCircle(You.copy(alpha = 0.2f), 18.dp.toPx(), at)
            drawCircle(Color.White, 9.dp.toPx(), at)
            drawCircle(You, 6.5.dp.toPx(), at)
        }
        for (l in labels) name(l, measurer, style)
        stage.callouts =
            stage.scene.callouts(labels, keep) { (measurer.measure(it, small).size.width / this.density).toDouble() }
        for (c in stage.callouts) callout(c, measurer, small)
    }
}

private fun ScreenPoint.px(scope: DrawScope) = Offset((x * scope.density).toFloat(), (y * scope.density).toFloat())

private fun DrawScope.name(
    l: BayLabel,
    measurer: TextMeasurer,
    style: TextStyle,
) {
    val (fill, ink) =
        when (l.kind) {
            BayLabel.Kind.Place -> Paper to Navy
            BayLabel.Kind.Stop -> Navy to Color.White
            BayLabel.Kind.Event -> Event to Navy
            BayLabel.Kind.Boat -> Yellow to Navy
        }
    val at = ScreenPoint(l.rect.x, l.rect.y).px(this)
    val size = Size((l.rect.width * density).toFloat(), (l.rect.height * density).toFloat())
    val round = (if (l.kind == BayLabel.Kind.Boat) 9.dp else 7.dp).toPx()
    drawRoundRect(fill, at, size, CornerRadius(round))
    val text = measurer.measure(l.text, style)
    drawText(text, ink, at + Offset((size.width - text.size.width) / 2, (size.height - text.size.height) / 2))
}

private fun DrawScope.callout(
    c: BayCallout,
    measurer: TextMeasurer,
    style: TextStyle,
) {
    val boat = c.at.px(this)
    if (c.rect != null) drawLine(Blue, boat, c.from.px(this), 1.5.dp.toPx())
    if (c.dot) {
        drawCircle(Blue, 4.5.dp.toPx(), boat)
        drawCircle(Color.White, 2.5.dp.toPx(), boat)
    }
    val rect = c.rect ?: return
    val at = ScreenPoint(rect.x, rect.y).px(this)
    val size = Size((rect.width * density).toFloat(), (rect.height * density).toFloat())
    drawRoundRect(Blue, at, size, CornerRadius(9.dp.toPx()))
    // A small ferry from the side: a hull and its cabin.
    val ferry =
        Path().apply {
            for (part in FERRY) {
                part.forEachIndexed { i, (x, y) ->
                    val p = at + Offset((x + 6) * density, y * density)
                    if (i == 0) moveTo(p.x, p.y) else lineTo(p.x, p.y)
                }
                close()
            }
        }
    drawPath(ferry, Color.White)
    val text = measurer.measure(c.text, style)
    drawText(text, Color.White, at + Offset(21.dp.toPx(), (size.height - text.size.height) / 2))
}

/** Zoom and the map data's credit, in the bottom corner. */
@Composable
private fun BoxScope.Corner(
    stage: BayStage,
    cover: Dp,
) {
    val colors = WB.colors
    val uri = LocalUriHandler.current
    val zoom = stage.frame.camera.zoom
    Column(
        horizontalAlignment = Alignment.End,
        modifier = Modifier.align(Alignment.BottomEnd).padding(end = 12.dp, bottom = cover + 6.dp),
    ) {
        Column(Modifier.shadow(6.dp, RoundedCornerShape(16.dp)).clip(RoundedCornerShape(16.dp)).background(colors.bg)) {
            ZoomButton("+", stringResource(R.string.live_zoom_in), zoom < BayCamera.MAX_ZOOM) { stage.change { zoomBy(ZOOM_STEP) } }
            Box(Modifier.size(48.dp, 1.dp).background(colors.rule))
            ZoomButton("−", stringResource(R.string.live_zoom_out), zoom > BayCamera.MIN_ZOOM) { stage.change { zoomBy(1 / ZOOM_STEP) } }
        }
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier.heightIn(min = 48.dp).clickable { uri.openUri(COPYRIGHT) },
        ) {
            Text(
                "© OpenStreetMap",
                style = WB.type.footnote,
                color = colors.ink2,
                modifier =
                    Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .background(colors.bg)
                        .padding(horizontal = 8.dp, vertical = 4.dp),
            )
        }
    }
}

@Composable
private fun ZoomButton(
    sign: String,
    label: String,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    Box(
        contentAlignment = Alignment.Center,
        modifier =
            Modifier
                .size(48.dp)
                .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
                .semantics { contentDescription = label },
    ) {
        Text(
            sign,
            style = WB.type.stopName,
            color = WB.colors.ink,
            modifier = Modifier.alpha(if (enabled) 1f else OFF_ALPHA).clearAndSetSemantics {},
        )
    }
}

/** The choice of map: `2D` for exact geography, `3D` for the miniature Bay. */
@Composable
fun BayChoice(stage: BayStage) {
    val colors = WB.colors
    Row(
        Modifier
            .shadow(6.dp, CircleShape)
            .clip(CircleShape)
            .background(colors.bg)
            .padding(3.dp)
            .selectableGroup(),
    ) {
        for ((name, flat) in listOf("2D" to true, "3D" to false)) {
            val on = stage.flat == flat
            Box(
                contentAlignment = Alignment.Center,
                modifier =
                    Modifier
                        .clip(CircleShape)
                        .background(if (on) colors.panel else Color.Transparent)
                        .selectable(selected = on, role = Role.RadioButton) { stage.flat = flat }
                        .sizeIn(minWidth = 48.dp, minHeight = 48.dp)
                        .padding(horizontal = 12.dp),
            ) {
                Text(
                    name,
                    style = WB.type.next.copy(fontWeight = if (on) FontWeight.SemiBold else FontWeight.Normal),
                    color = if (on) colors.ink else colors.ink2,
                )
            }
        }
    }
}
