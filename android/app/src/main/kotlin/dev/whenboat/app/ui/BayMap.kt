// The Live boats map: MapLibre (no Google Play services) over the API's own
// basemap, `/v1/basemap/` (a PMTiles extract of the Bay from OpenStreetMap,
// its light and dark styles and glyphs). No map provider or key. Terminals
// and boats are GeoJSON layers; boats are arrows turned to their bearing.
package dev.whenboat.app.ui

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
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
import org.maplibre.android.MapLibre
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.geometry.LatLngBounds
import org.maplibre.android.maps.MapLibreMap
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
private const val BOATS = "boats"
private const val PADDING_PX = 64
private const val FOCUS_ZOOM = 12.0

/** Icon sizes in dp, drawn at the screen's density. */
private const val ARROW_DP = 22
private const val DOT_DP = 16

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
    focus: Vessel?,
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
    focus: Vessel?,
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
    val colors = WB.colors
    var map by remember { mutableStateOf<MapLibreMap?>(null) }
    var style by remember { mutableStateOf<Style?>(null) }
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
                val density = context.resources.displayMetrics.density
                addLayers(s, density, MapColors(colors.ink2.toArgb(), colors.ink.toArgb(), colors.bg.toArgb(), colors.blue.toArgb()))
                val b = LatLngBounds.Builder()
                for (t in terminals) b.include(LatLng(t.lat, t.lon))
                // Fitting needs the view's size, which it may not have yet: fit once it is laid out.
                view.post {
                    runCatching {
                        m.moveCamera(CameraUpdateFactory.newLatLngBounds(b.build(), pad[0], pad[1], pad[2], pad[3]))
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
    // A boat picked in the list: centred in the part of the map the list leaves visible.
    LaunchedEffect(focus, map) {
        val m = map ?: return@LaunchedEffect
        val v = focus ?: return@LaunchedEffect
        m.setPadding(pad[0], pad[1], pad[2], pad[3])
        m.animateCamera(CameraUpdateFactory.newLatLngZoom(LatLng(v.lat, v.lon), maxOf(m.cameraPosition.zoom, FOCUS_ZOOM)))
    }
    val s = style
    if (s != null && map != null) {
        s.getSourceAs<GeoJsonSource>(TERMINALS)?.setGeoJson(terminalFeatures(terminals))
        s.getSourceAs<GeoJsonSource>(BOATS)?.setGeoJson(boatFeatures(vessels))
    }
    AndroidView(factory = { view }, modifier = modifier)
}

private fun mapView(context: Context): MapView {
    MapLibre.getInstance(context)
    return MapView(context).apply { onCreate(null) }
}

private fun terminalFeatures(terminals: List<LiveTerminal>) =
    FeatureCollection.fromFeatures(
        terminals.map { t ->
            Feature.fromGeometry(Point.fromLngLat(t.lon, t.lat)).apply { addStringProperty("name", t.shortName) }
        },
    )

private fun boatFeatures(vessels: List<Vessel>) =
    FeatureCollection.fromFeatures(
        vessels.map { v ->
            val underway = v.state == "underway" && v.bearing != null
            val kind =
                if (v.trip != null) {
                    "trip"
                } else if (v.nextSailing != null) {
                    "waiting"
                } else {
                    "idle"
                }
            Feature.fromGeometry(Point.fromLngLat(v.lon, v.lat)).apply {
                addStringProperty("icon", (if (underway) "arrow-" else "dot-") + kind)
                addNumberProperty("bearing", v.bearing ?: 0.0)
            }
        },
    )

/** The theme's colors as ARGB, for the map's layers and icons. */
private data class MapColors(
    val ink2: Int,
    val ink: Int,
    val bg: Int,
    val blue: Int,
)

@Suppress("MagicNumber") // Sizes and widths from the web map's layers (web/src/lib/client/live-map.ts).
private fun addLayers(
    s: Style,
    density: Float,
    colors: MapColors,
) {
    val ink2 = colors.ink2
    val ink = colors.ink
    val bg = colors.bg
    val blue = colors.blue
    val idle = Color(ink2).copy(alpha = 0.55f).toArgb()
    for ((kind, fill) in listOf("trip" to blue, "waiting" to bg, "idle" to idle)) {
        val ring = if (kind == "waiting") blue else bg
        s.addImage("arrow-$kind", arrow((ARROW_DP * density).toInt(), fill, ring))
        s.addImage("dot-$kind", dot((DOT_DP * density).toInt(), fill, ring))
    }
    s.addSource(GeoJsonSource(TERMINALS))
    s.addSource(GeoJsonSource(BOATS))
    s.addLayer(
        CircleLayer("terminal-dots", TERMINALS).withProperties(
            PropertyFactory.circleRadius(4f),
            PropertyFactory.circleColor(ink2),
            PropertyFactory.circleStrokeColor(bg),
            PropertyFactory.circleStrokeWidth(1.5f),
        ),
    )
    s.addLayer(
        SymbolLayer("terminal-labels", TERMINALS).withProperties(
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
    s.addLayer(
        SymbolLayer("boats", BOATS).withProperties(
            PropertyFactory.iconImage(Expression.get("icon")),
            PropertyFactory.iconRotate(Expression.get("bearing")),
            PropertyFactory.iconRotationAlignment("map"),
            PropertyFactory.iconAllowOverlap(true),
            PropertyFactory.iconIgnorePlacement(true),
        ),
    )
}

/** An arrow pointing up (north before rotation), `px` square: the web's path on its 24 grid. */
@Suppress("MagicNumber")
private fun arrow(
    px: Int,
    fill: Int,
    ring: Int,
): Bitmap {
    val bmp = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    val u = px / 24f
    val p =
        Path().apply {
            moveTo(12 * u, 1 * u)
            lineTo(20 * u, 22 * u)
            lineTo(12 * u, 17 * u)
            lineTo(4 * u, 22 * u)
            close()
        }
    c.drawPath(p, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = fill })
    c.drawPath(
        p,
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = ring
            style = Paint.Style.STROKE
            strokeWidth = 1.5f * u
        },
    )
    return bmp
}

@Suppress("MagicNumber")
private fun dot(
    px: Int,
    fill: Int,
    ring: Int,
): Bitmap {
    val bmp = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    val r = px / 2f
    c.drawCircle(r, r, r, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = ring })
    c.drawCircle(r, r, r * 0.72f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = fill })
    return bmp
}
