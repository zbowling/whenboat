// The 2D Live boats map, drawn by MapLibre (no Google Play services) over the
// API's own basemap, `/v1/basemap/` (a PMTiles extract of the Bay from OpenStreetMap,
// its light and dark styles and glyphs). No map provider or key. Terminals
// and boats are GeoJSON layers; boats are arrows turned to their bearing.
// Rules: docs/surfaces.md.
package dev.whenboat.app.ui

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import dev.whenboat.app.data.LiveTerminal
import dev.whenboat.app.data.Vessel
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.LiveOpening
import org.maplibre.android.MapLibre
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.geometry.LatLngBounds
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.MapLibreMapOptions
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.style.expressions.Expression
import org.maplibre.android.style.layers.CircleLayer
import org.maplibre.android.style.layers.PropertyFactory
import org.maplibre.android.style.layers.SymbolLayer
import org.maplibre.android.style.sources.GeoJsonSource
import org.maplibre.geojson.Feature
import org.maplibre.geojson.FeatureCollection
import org.maplibre.geojson.Point

private const val TERMINALS = "terminals"
private const val TERMINAL_LABELS = "terminal-labels"
private const val BOATS = "boats"
private const val RIDER = "rider"
private const val RIDER_BLUE = "#0a6ef0"

/** The zoom the map centers the rider at, about 25 km across on a phone: its tiles are some 60 km wide. */
private const val RIDER_ZOOM = 9.99
private const val PADDING_PX = 64

/** More than this many zoom levels in from the whole bay, the rider has zoomed in. */
private const val ZOOMED_IN = 0.5

/** How far a pick zooms in from the whole bay, in zoom levels. */
private const val PICK_ZOOM_IN = 2.5

/** Terminals that fill the map at this zoom or closer are not zoomed into by a pick. */
private const val PICK_ZOOM_MAX = 14.5
private const val QUARTER_TURN = 90.0
private const val HALF_TURN = 180.0
private const val THREE_QUARTER_TURN = 270.0
private const val LIGHT_COLOR = 0.55f
private const val IDLE_ALPHA = 0.7f
private const val WINDOW_SHADE = 0.45f
private const val FULL_TURN = 360.0

/** A boat's width in dp, drawn at the screen's density. */
private const val BOAT_DP = 36

/** How far from a boat a tap still picks it, in dp. */
private const val TAP_REACH_DP = 26

/** One pick of a boat in the list, to centre on the map once: a new one for each tap, the same boat again included. */
class BoatFocus(
    val vessel: Vessel,
) {
    /** Set once the map has moved to it, so a rebuilt map (a theme change) doesn't centre it again. */
    var done = false
}

/** A view of the map the rider chose: its centre and zoom. */
data class BayView(
    val lat: Double,
    val lon: Double,
    val zoom: Double,
)

/** The camera moves the caller asks for. It outlives the map, so one asked for while the map loads still runs. */
@Stable
class MapMoves {
    /** Each count goes up to ask again: to the rider, and back to the whole bay. */
    var toMe by mutableIntStateOf(0)
        private set
    var home by mutableIntStateOf(0)
        private set

    /** Goes up when [open] frames the rider and their dock, or the whole bay again. */
    var opened by mutableIntStateOf(0)
        private set

    /** The map opened near the rider or was centered on them: no view near them is kept until they pick a boat or the whole bay. */
    var nearMe by mutableStateOf(false)
        private set

    /** What the map opened on, until the rider moves it; null for the whole bay. */
    internal var opening: LiveOpening? = null
        private set

    /** The rider has moved the map, or asked for the whole bay: it stays theirs until the tab opens again. */
    private var theirs = false

    /** The last [toMe] the map has run. */
    internal var centred = 0

    /** Opens on the rider and their dock, or on the whole bay with null, unless the rider has moved the map. */
    fun open(next: LiveOpening?) {
        if (theirs || next == opening) return
        opening = next
        nearMe = next != null
        opened++
    }

    /** Location went off: a view near the rider goes back to the whole bay. Any other view of theirs stays. */
    fun leave() {
        val near = nearMe
        if (near) theirs = false
        opening = null
        nearMe = false
        if (near) home++
    }

    /** The rider moved the map by hand. */
    fun moved() {
        theirs = true
        opening = null
    }

    /** They picked a boat on the map, which stays where it is. */
    fun picked() {
        theirs = true
    }

    /** The map goes to a boat they picked. */
    fun toBoat() {
        moved()
        nearMe = false
    }

    fun toRider() {
        moved()
        nearMe = true
        toMe++
    }

    fun wholeBay() {
        toBoat()
        centred = toMe
        home++
    }
}

/** Loads a basemap style (the JSON with `{api}` resolved), or null when it can't be fetched. */
typealias StyleLoader = suspend (dark: Boolean) -> String?

@Composable
fun BayMap(
    terminals: List<LiveTerminal>,
    vessels: List<Vessel>,
    loadStyle: StyleLoader,
    /** Where the list covers the map: the bay is fitted, and a picked boat centred, in what is left. */
    insets: PaddingValues,
    /** A boat picked in the list, centred on the map. */
    focus: BoatFocus?,
    /** A boat tapped on the map, or null for a tap on none. */
    onPick: (String?) -> Unit,
    /** The rider's own view of the map, kept by the caller; null is the whole bay. */
    view: BayView?,
    onView: (BayView?) -> Unit,
    /** Where the rider is (latitude, longitude), while location is on. */
    me: Pair<Double, Double>?,
    /** The camera moves the caller asks for, by count: to the rider, and back to the whole bay. */
    moves: MapMoves,
    modifier: Modifier = Modifier,
    fallback: @Composable () -> Unit,
) {
    val colors = WB.colors
    var styleJson by remember { mutableStateOf<String?>(null) }
    var failed by remember { mutableStateOf(false) }
    var ready by remember { mutableStateOf(false) }
    LaunchedEffect(colors.dark) {
        ready = false
        failed = false
        // The previous style's map goes first, so its failure can't hide the new one.
        styleJson = null
        val got = loadStyle(colors.dark)
        if (got == null) failed = true else styleJson = got
    }
    val json = styleJson
    // The chart stays until the map has drawn its style, and comes back if the map can't load.
    Box(modifier) {
        if (!ready || failed) fallback()
        if (json != null && !failed && terminals.isNotEmpty()) {
            // A new style (a theme change) makes a new map, with its own view and state.
            key(json) {
                MapContent(
                    json,
                    terminals,
                    vessels,
                    insets,
                    focus,
                    onPick,
                    view,
                    onView,
                    me,
                    moves,
                    Modifier.matchParentSize().alpha(if (ready) 1f else 0f),
                    onReady = { ready = true },
                    onFailed = { failed = true },
                )
            }
        }
    }
}

@Composable
private fun MapContent(
    json: String,
    terminals: List<LiveTerminal>,
    vessels: List<Vessel>,
    insets: PaddingValues,
    focus: BoatFocus?,
    onPick: (String?) -> Unit,
    saved: BayView?,
    onView: (BayView?) -> Unit,
    me: Pair<Double, Double>?,
    moves: MapMoves,
    modifier: Modifier,
    onReady: () -> Unit,
    onFailed: () -> Unit,
) {
    val context = LocalContext.current
    val density = LocalDensity.current
    val layout = LocalLayoutDirection.current
    val pad =
        with(density) {
            intArrayOf(
                insets.calculateLeftPadding(layout).roundToPx() + PADDING_PX,
                insets.calculateTopPadding().roundToPx() + PADDING_PX,
                insets.calculateRightPadding(layout).roundToPx() + PADDING_PX,
                insets.calculateBottomPadding().roundToPx() + PADDING_PX,
            )
        }
    val marks = rememberMarkPaths()
    val mapColors = mapColors()
    var map by remember { mutableStateOf<MapLibreMap?>(null) }
    var style by remember { mutableStateOf<Style?>(null) }
    // The listeners below outlive the callbacks they were made with: they call the current ones.
    val pickNow by rememberUpdatedState(onPick)
    val viewNow by rememberUpdatedState(onView)
    val boatsNow by rememberUpdatedState(vessels)
    // True while the camera moves to a boat the rider picked: that view is theirs too.
    val picking = remember { mutableStateOf(false) }
    // Where that move is heading, so a change in the list's size can send it on to the same boat.
    val goal = remember { mutableStateOf<Pair<LatLng, Double>?>(null) }
    val hadView = remember { mutableStateOf(saved != null) }
    val view = remember(json) { mapView(context) }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    DisposableEffect(view, lifecycle) {
        val observer =
            LifecycleEventObserver { _, event ->
                when (event) {
                    Lifecycle.Event.ON_START -> view.onStart()
                    Lifecycle.Event.ON_RESUME -> view.onResume()
                    Lifecycle.Event.ON_PAUSE -> view.onPause()
                    Lifecycle.Event.ON_STOP -> view.onStop()
                    else -> Unit
                }
            }
        lifecycle.addObserver(observer)
        view.addOnDidFailLoadingMapListener { onFailed() }
        view.getMapAsync { m ->
            // The map is the screen: pan and zoom, but north stays up.
            m.uiSettings.isRotateGesturesEnabled = false
            m.uiSettings.isTiltGesturesEnabled = false
            m.uiSettings.isLogoEnabled = false
            m.setStyle(Style.Builder().fromJson(json)) { s ->
                addLayers(s, mapColors)
                // A boat tapped on the map: the list shows its entry. A tap on none unselects.
                m.addOnMapClickListener { point ->
                    val screen = { at: LatLng -> m.projection.toScreenLocation(at).let { Offset(it.x, it.y) } }
                    val boats = boatsNow.map { it.id to screen(LatLng(it.lat, it.lon)) }
                    val id = nearestBoat(screen(point), boats, TAP_REACH_DP * density.density)
                    pickNow(id)
                    id != null
                }
                // The rider's own moves (a gesture, or a boat they picked) are their view, reported once the
                // camera rests; the map's own fits aren't.
                var byRider = false
                m.addOnCameraMoveStartedListener { reason ->
                    if (reason == MapLibreMap.OnCameraMoveStartedListener.REASON_API_GESTURE) {
                        byRider = true
                        moves.moved()
                    }
                }
                m.addOnCameraIdleListener {
                    if (byRider || picking.value) {
                        byRider = false
                        picking.value = false
                        goal.value = null
                        val c = m.cameraPosition
                        c.target?.let { viewNow(BayView(it.latitude, it.longitude, c.zoom)) }
                    }
                }
                // Fitting needs the view's size, which it may not have yet: fit once it is laid out.
                view.post {
                    runCatching {
                        // A view is centred in what the list leaves visible (the map's padding); a fit names its own.
                        if (saved != null) {
                            m.setPadding(pad[0], pad[1], pad[2], pad[3])
                            m.moveCamera(CameraUpdateFactory.newLatLngZoom(LatLng(saved.lat, saved.lon), saved.zoom))
                        } else {
                            m.setPadding(0, 0, 0, 0)
                            m.moveCamera(
                                CameraUpdateFactory.newLatLngBounds(moves.opening.edges(terminals), pad[0], pad[1], pad[2], pad[3]),
                            )
                        }
                    }
                }
                map = m
                style = s
                onReady()
            }
        }
        onDispose {
            lifecycle.removeObserver(observer)
            view.onPause()
            view.onStop()
            view.onDestroy()
        }
    }
    // Whole bay (the caller cleared the view after the rider had one), and a change in what the list
    // covers (the sheet opened, or became a sidebar): the bay is fitted again, or the rider's view
    // keeps its centre and zoom in the new visible part. The rider and their dock are fitted as the bay is.
    LaunchedEffect(saved == null, moves.home, moves.opened, map, pad.contentHashCode()) {
        val m = map ?: return@LaunchedEffect
        // Whole bay ends a pick that is still moving.
        if (saved == null && hadView.value) {
            picking.value = false
            goal.value = null
        }
        hadView.value = saved != null
        val to = goal.value
        if (picking.value && to != null) {
            m.setPadding(pad[0], pad[1], pad[2], pad[3])
            m.animateCamera(CameraUpdateFactory.newLatLngZoom(to.first, to.second))
            // Stopping the earlier move may have ended the pick: this one is still it.
            picking.value = true
            goal.value = to
            return@LaunchedEffect
        }
        if (saved != null || (moves.nearMe && moves.opening == null)) {
            val c = m.cameraPosition
            m.setPadding(pad[0], pad[1], pad[2], pad[3])
            c.target?.let { m.moveCamera(CameraUpdateFactory.newLatLngZoom(it, c.zoom)) }
            return@LaunchedEffect
        }
        m.setPadding(0, 0, 0, 0)
        runCatching { m.animateCamera(CameraUpdateFactory.newLatLngBounds(moves.opening.edges(terminals), pad[0], pad[1], pad[2], pad[3])) }
    }
    // The rider, on their tap: no closer than RIDER_ZOOM, so the tiles asked for tell only which part of the Bay
    // they are in. Never reported as the rider's view, which is saved.
    LaunchedEffect(moves.toMe, map) {
        val m = map ?: return@LaunchedEffect
        if (moves.centred == moves.toMe || me == null) return@LaunchedEffect
        moves.centred = moves.toMe
        picking.value = false
        goal.value = null
        m.setPadding(pad[0], pad[1], pad[2], pad[3])
        m.animateCamera(CameraUpdateFactory.newLatLngZoom(LatLng(me.first, me.second), RIDER_ZOOM))
    }
    // A boat picked in the list: centred in the part of the map the list leaves visible.
    LaunchedEffect(focus, map) {
        val m = map ?: return@LaunchedEffect
        val pickOf = focus?.takeUnless { it.done } ?: return@LaunchedEffect
        pickOf.done = true
        val v = pickOf.vessel
        // From the whole bay (or near it) a pick zooms in a bit; a rider already zoomed in keeps their zoom.
        val b = LatLngBounds.Builder()
        for (t in terminals) b.include(LatLng(t.lat, t.lon))
        m.setPadding(0, 0, 0, 0)
        val bay = m.getCameraForLatLngBounds(b.build(), pad)?.zoom ?: m.cameraPosition.zoom
        // How close the terminals are on the whole map, whatever the list covers.
        val close = (m.getCameraForLatLngBounds(b.build(), intArrayOf(0, 0, 0, 0))?.zoom ?: 0.0) >= PICK_ZOOM_MAX
        val now = m.cameraPosition.zoom
        m.setPadding(pad[0], pad[1], pad[2], pad[3])
        // A default view that is already close (two docks) only centres, wherever the rider has zoomed to.
        val zoom = if (now > bay + ZOOMED_IN || close) now else bay + PICK_ZOOM_IN
        picking.value = true
        goal.value = LatLng(v.lat, v.lon) to zoom
        m.animateCamera(CameraUpdateFactory.newLatLngZoom(LatLng(v.lat, v.lon), zoom))
    }
    val s = style
    if (s != null && map != null) {
        showTerminals(s, terminals.map { Triple(it.lat, it.lon, it.shortName) })
        ensureIcons(s, vessels, marks, context.resources.displayMetrics.density, mapColors)
        s.getSourceAs<GeoJsonSource>(BOATS)?.setGeoJson(boatFeatures(vessels))
        val dot = listOfNotNull(me?.let { (lat, lon) -> Feature.fromGeometry(Point.fromLngLat(lon, lat)) })
        s.getSourceAs<GeoJsonSource>(RIDER)?.setGeoJson(FeatureCollection.fromFeatures(dot))
    }
    AndroidView(factory = { view }, modifier = modifier)
}

/** The view's edges: around the rider and their dock, or every terminal. */
private fun LiveOpening?.edges(terminals: List<LiveTerminal>): LatLngBounds =
    if (this == null) {
        LatLngBounds.Builder().includes(terminals.map { LatLng(it.lat, it.lon) }).build()
    } else {
        LatLngBounds.from(lat + latReach, lon + lonReach, lat - latReach, lon - lonReach)
    }

/** [inDialog]: drawn as part of its window, not under it, so it shows in a dialog and what is over it moves with it. */
internal fun mapView(
    context: Context,
    inDialog: Boolean = false,
): MapView {
    MapLibre.getInstance(context)
    val options = MapLibreMapOptions.createFromAttributes(context).textureMode(inDialog)
    return MapView(context, options).apply { onCreate(null) }
}

private fun terminalFeatures(terminals: List<Triple<Double, Double, String>>) =
    FeatureCollection.fromFeatures(
        terminals.map { (lat, lon, name) ->
            Feature.fromGeometry(Point.fromLngLat(lon, lat)).apply { addStringProperty("name", name) }
        },
    )

/** Each terminal's latitude, longitude and name, on the layers of [addTerminalLayers]. */
internal fun showTerminals(
    s: Style,
    terminals: List<Triple<Double, Double, String>>,
) {
    s.getSourceAs<GeoJsonSource>(TERMINALS)?.setGeoJson(terminalFeatures(terminals))
}

/** Under way on a sailing: the boats the map names. */
internal fun onItsWay(v: Vessel): Boolean = v.trip != null && v.state == "underway"

/** The id of the boat nearest a [tap] and no more than [reach] from it, all in one unit; null on open water. */
internal fun nearestBoat(
    tap: Offset,
    boats: List<Pair<String, Offset>>,
    reach: Float,
): String? =
    boats
        .map { (id, at) -> id to (at - tap).getDistance() }
        .filter { (_, far) -> far <= reach }
        .minByOrNull { (_, far) -> far }
        ?.first

/**
 * How far a moving boat is turned to its heading, in degrees clockwise: the mark
 * faces east (90°), or west (270°) when mirrored, so the boat points where it's
 * going and is never upside down. A boat at rest isn't turned.
 */
internal fun tilt(v: Vessel): Double {
    val b = v.bearing
    if (v.state != "underway" || b == null) return 0.0
    return b - if (b > HALF_TURN && b < FULL_TURN) THREE_QUARTER_TURN else QUARTER_TURN
}

private fun boatIcon(
    kind: String,
    color: String?,
    moving: Boolean,
    west: Boolean,
) = "boat-$kind-${color ?: "none"}-${if (moving) "m" else "s"}-${if (west) "w" else "e"}"

/** A boat's route color as ARGB, or null. */
private fun Vessel.routeArgb(): Int? =
    (trip?.routeColor ?: nextSailing?.routeColor)?.let { runCatching { android.graphics.Color.parseColor(it) }.getOrNull() }

private fun boatFeatures(vessels: List<Vessel>) =
    FeatureCollection.fromFeatures(
        vessels.map { v ->
            val moving = v.state == "underway"
            // The mark faces east; heading west (bearing 180–360) it's mirrored. North stays up.
            val west = v.bearing?.let { it > HALF_TURN && it < FULL_TURN } == true
            val kind =
                if (v.trip != null) {
                    "trip"
                } else if (v.nextSailing != null) {
                    "waiting"
                } else {
                    "idle"
                }
            Feature.fromGeometry(Point.fromLngLat(v.lon, v.lat)).apply {
                addStringProperty(
                    "icon",
                    boatIcon(
                        kind,
                        if (kind ==
                            "idle"
                        ) {
                            null
                        } else {
                            v.trip?.routeColor ?: v.nextSailing?.routeColor
                        },
                        moving,
                        west,
                    ),
                )
                addNumberProperty("tilt", tilt(v))
                if (onItsWay(v)) addStringProperty("name", v.name)
            }
        },
    )

private fun Vessel.kind() =
    if (trip != null) {
        "trip"
    } else if (nextSailing != null) {
        "waiting"
    } else {
        "idle"
    }

/** A boat's icon colors: its route's color (blue without one), or grey out of service. */
private fun lookOf(
    v: Vessel,
    colors: MapColors,
): BoatLook {
    val idle = Color(colors.ink2).copy(alpha = IDLE_ALPHA).toArgb()
    val tint = v.routeArgb() ?: colors.blue
    // A light route color (the water shuttle's yellow) gets a dark edge on a light map; on a dark one it stands out as it is.
    val edge = Color(tint).luminance() > LIGHT_COLOR && Color(colors.bg).luminance() > LIGHT_COLOR
    val shade = { c: Int -> lerp(Color(c), Color.Black, WINDOW_SHADE).toArgb() }
    return when (v.kind()) {
        "trip" -> BoatLook(tint, if (edge) colors.ink else colors.bg, if (edge) colors.ink else tint, shade(tint))
        "waiting" -> BoatLook(colors.bg, tint, tint, tint)
        else -> BoatLook(idle, colors.bg, idle, shade(idle))
    }
}

/**
 * The icons the boats need, made once each: by kind (on a sailing, waiting for
 * one, out of service), route color, moving or still, and facing.
 */
private fun ensureIcons(
    s: Style,
    vessels: List<Vessel>,
    marks: MarkPaths,
    density: Float,
    colors: MapColors,
) {
    val width = (BOAT_DP * density).toInt()
    for (v in vessels) {
        val hex = if (v.kind() == "idle") null else v.trip?.routeColor ?: v.nextSailing?.routeColor
        val look = lookOf(v, colors)
        for ((moving, west) in listOf(true to true, true to false, false to true, false to false)) {
            val name = boatIcon(v.kind(), hex, moving, west)
            if (s.getImage(name) == null) s.addImage(name, boat(marks, width, look, moving, west))
        }
    }
}

/** A boat icon's colors (ARGB): its fill, the halo around it and its wake tails. */
private data class BoatLook(
    val fill: Int,
    val halo: Int,
    val wake: Int,
    /** The windows, filled so nothing shows through them. */
    val window: Int,
)

/** The theme's colors as ARGB, for the map's layers and icons. */
internal data class MapColors(
    val ink2: Int,
    val ink: Int,
    val bg: Int,
    val blue: Int,
)

@Composable
internal fun mapColors(): MapColors {
    val colors = WB.colors
    return MapColors(colors.ink2.toArgb(), colors.ink.toArgb(), colors.bg.toArgb(), colors.blue.toArgb())
}

/** The terminals: a dot and a name each. */
@Suppress("MagicNumber") // Sizes and widths from the web map's layers (web/src/lib/client/live-map.ts).
internal fun addTerminalLayers(
    s: Style,
    colors: MapColors,
) {
    val ink2 = colors.ink2
    val ink = colors.ink
    val bg = colors.bg
    s.addSource(GeoJsonSource(TERMINALS))
    s.addLayer(
        CircleLayer("terminal-dots", TERMINALS).withProperties(
            PropertyFactory.circleRadius(4f),
            PropertyFactory.circleColor(ink2),
            PropertyFactory.circleStrokeColor(bg),
            PropertyFactory.circleStrokeWidth(1.5f),
        ),
    )
    s.addLayer(
        SymbolLayer(TERMINAL_LABELS, TERMINALS).withProperties(
            PropertyFactory.textField(Expression.get("name")),
            PropertyFactory.textFont(arrayOf("Noto Sans Medium")),
            PropertyFactory.textSize(13f),
            PropertyFactory.textVariableAnchor(arrayOf("left", "right", "top", "bottom")),
            PropertyFactory.textRadialOffset(0.7f),
            PropertyFactory.textColor(ink),
            PropertyFactory.textHaloColor(bg),
            PropertyFactory.textHaloWidth(1.5f),
        ),
    )
}

@Suppress("MagicNumber") // As the terminals' layers, which go under the boats.
private fun addLayers(
    s: Style,
    colors: MapColors,
) {
    addTerminalLayers(s, colors)
    s.addSource(GeoJsonSource(BOATS))
    s.addSource(GeoJsonSource(RIDER))
    s.addLayer(
        CircleLayer("rider-halo", RIDER).withProperties(
            PropertyFactory.circleRadius(18f),
            PropertyFactory.circleColor(RIDER_BLUE),
            PropertyFactory.circleOpacity(0.2f),
        ),
    )
    s.addLayer(
        CircleLayer("rider", RIDER).withProperties(
            PropertyFactory.circleRadius(6.5f),
            PropertyFactory.circleColor(RIDER_BLUE),
            PropertyFactory.circleStrokeColor("#ffffff"),
            PropertyFactory.circleStrokeWidth(2.5f),
        ),
    )
    s.addLayer(
        SymbolLayer("boats", BOATS).withProperties(
            PropertyFactory.iconImage(Expression.get("icon")),
            PropertyFactory.iconRotate(Expression.get("tilt")),
            PropertyFactory.iconRotationAlignment("map"),
            PropertyFactory.iconAllowOverlap(true),
            PropertyFactory.iconIgnorePlacement(true),
        ),
    )
    // Under its boat, and level however the boat is turned. One with no room is left out, and none moves a dock's name.
    s.addLayerBelow(
        SymbolLayer("boat-names", BOATS)
            .withProperties(
                PropertyFactory.textField(Expression.get("name")),
                PropertyFactory.textFont(arrayOf("Noto Sans Medium")),
                PropertyFactory.textSize(12f),
                PropertyFactory.textAnchor("top"),
                PropertyFactory.textOffset(arrayOf(0f, 1.5f)),
                PropertyFactory.textColor(colors.ink),
                PropertyFactory.textHaloColor(colors.bg),
                PropertyFactory.textHaloWidth(1.5f),
            ).withFilter(Expression.has("name")),
        TERMINAL_LABELS,
    )
}

/**
 * A boat, not a dock: WhenBoat's boat (hull and funnel from the mark, in its
 * 100 × 50 grid) facing east or mirrored west, with a halo, and wake tails
 * behind it while it moves, `widthPx` wide.
 */
@Suppress("MagicNumber")
private fun boat(
    marks: MarkPaths,
    widthPx: Int,
    look: BoatLook,
    moving: Boolean,
    west: Boolean,
): Bitmap {
    val fill = look.fill
    val halo = look.halo
    val wake = look.wake
    // The grid with room for the wake behind the stern: x from -14 to 102, y from 0 to 54.
    val scale = widthPx / 116f
    val bmp = Bitmap.createBitmap(widthPx, (54 * scale).toInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    if (west) c.scale(-1f, 1f, widthPx / 2f, 0f)
    c.scale(scale, scale)
    c.translate(14f, 2f)
    if (moving) {
        val tails =
            Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = wake
                style = Paint.Style.STROKE
                strokeWidth = 4f
                strokeCap = Paint.Cap.ROUND
            }
        c.drawLine(-12f, 20f, 10f, 20f, tails)
        c.drawLine(-8f, 30f, 10f, 30f, tails)
        c.drawLine(-12f, 40f, 12f, 40f, tails)
    }
    val haloPaint =
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = halo
            style = Paint.Style.STROKE
            strokeWidth = 7f
            strokeJoin = Paint.Join.ROUND
        }
    val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = fill }
    // The halo traces the outline only; the windows' color lies under the hull, whose cut-outs show it.
    for (p in marks.contour) c.drawPath(p.asAndroidPath(), haloPaint)
    for (p in marks.contour) c.drawPath(p.asAndroidPath(), Paint(Paint.ANTI_ALIAS_FLAG).apply { color = look.window })
    for (p in marks.body) c.drawPath(p.asAndroidPath(), fillPaint)
    return bmp
}
