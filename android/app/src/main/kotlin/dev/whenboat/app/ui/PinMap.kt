// The pin screen's map: the Live boats 2D map (BayMap.kt) with the terminal's
// marker and one pin. The pin is drawn over the map, where the map's own
// projection puts it, so it is a real target that a finger can drag.
// Rules: docs/design/arrive-by.md.
package dev.whenboat.app.ui

import android.graphics.PointF
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.DirectionsPoint
import dev.whenboat.core.engine.tr
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.Style
import kotlin.math.roundToInt

private const val MICRO = 1e6

/** Around where the pin starts, some 3.5 km across; the bay when that isn't known. */
private const val NEAR_ZOOM = 12.8

/** Close enough to see the block a found address is on. */
private const val FOUND_ZOOM = 16.0
private const val BAY_ZOOM = 9.8

/** The pin's outline; [pinPath] draws it from its point up. */
private val PIN_WIDTH = 28.dp
private val PIN_HEIGHT = 38.dp

private fun DirectionsPoint.latLng() = LatLng(latE6 / MICRO, lonE6 / MICRO)

private fun LatLng.point() = DirectionsPoint((latitude * MICRO).roundToInt(), (longitude * MICRO).roundToInt())

@Composable
fun PinMap(
    ui: PinUi,
    pin: DirectionsPoint,
    events: PinMapEvents,
    loadStyle: StyleLoader,
    modifier: Modifier = Modifier,
) {
    val dark = WB.colors.dark
    val style by produceState<String?>(null, dark) { value = loadStyle(dark).also { if (it == null) events.onFail() } }
    Box(modifier.background(WB.colors.panel)) {
        // A new style (a theme change) makes a new map.
        style?.let { json -> key(json) { MapWithPin(json, ui, pin, events) } }
    }
}

@Composable
private fun MapWithPin(
    json: String,
    ui: PinUi,
    pin: DirectionsPoint,
    events: PinMapEvents,
) {
    val context = LocalContext.current
    val colors = mapColors()
    var map by remember { mutableStateOf<MapLibreMap?>(null) }
    // Goes up whenever the camera moves, so the pin follows its place on the map.
    var moved by remember { mutableIntStateOf(0) }
    val moveNow by rememberUpdatedState(events.onMove)
    val pinNow by rememberUpdatedState(pin)
    val view = remember { mapView(context, inDialog = true) }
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
        view.addOnDidFailLoadingMapListener { events.onFail() }
        view.getMapAsync { m ->
            m.uiSettings.isRotateGesturesEnabled = false
            m.uiSettings.isTiltGesturesEnabled = false
            m.uiSettings.isLogoEnabled = false
            // The card under the map has the credit.
            m.uiSettings.isAttributionEnabled = false
            m.moveCamera(CameraUpdateFactory.newLatLngZoom(pinNow.latLng(), if (ui.start == null) BAY_ZOOM else NEAR_ZOOM))
            m.setStyle(Style.Builder().fromJson(json)) { s ->
                addTerminalLayers(s, colors)
                showTerminals(s, listOfNotNull(ui.ferry?.let { Triple(it.latE6 / MICRO, it.lonE6 / MICRO, ui.terminalName) }))
                moved++
                events.onReady()
            }
            m.addOnMapClickListener { at ->
                moveNow(at.point())
                true
            }
            m.addOnCameraMoveListener { moved++ }
            map = m
        }
        // The first projection is of a map with no size yet.
        view.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> moved++ }
        onDispose {
            lifecycle.removeObserver(observer)
            view.onPause()
            view.onStop()
            view.onDestroy()
        }
    }
    AndroidView(factory = { view }, modifier = Modifier.fillMaxSize())
    val m = map ?: return
    LaunchedEffect(m, events.show) {
        val spot = events.show?.at ?: return@LaunchedEffect
        m.moveCamera(CameraUpdateFactory.newLatLngZoom(spot.latLng(), maxOf(m.cameraPosition.zoom, FOUND_ZOOM)))
    }
    val at = remember(pin, moved, m) { m.projection.toScreenLocation(pin.latLng()) }
    val name = tr(rememberEngineLanguage(), "ends.pinned")
    val target = with(LocalDensity.current) { Space.target.toPx() }
    Box(
        Modifier
            .offset { IntOffset((at.x - target / 2).roundToInt(), (at.y - target).roundToInt()) }
            .size(Space.target)
            .pointerInput(m) {
                var tip = PointF()
                detectDragGestures(onDragStart = { tip = m.projection.toScreenLocation(pinNow.latLng()) }) { change, by ->
                    change.consume()
                    tip = PointF(tip.x + by.x, tip.y + by.y)
                    moveNow(m.projection.fromScreenLocation(tip).point())
                }
            }.semantics { contentDescription = name }
            .testTag("pin"),
        contentAlignment = Alignment.BottomCenter,
    ) {
        MapPin()
    }
}

/** A round head that narrows to a point on the lower edge of its box, at the middle. */
internal fun pinPath(size: Size): Path {
    val r = size.width / 2
    // Where the head's side turns toward the point.
    val turn = r + (size.height - r) * PIN_SHOULDER
    return Path().apply {
        moveTo(r, size.height)
        cubicTo(r, size.height, size.width, turn, size.width, r)
        arcTo(Rect(Offset.Zero, Size(size.width, size.width)), 0f, HALF_TURN, false)
        cubicTo(0f, turn, r, size.height, r, size.height)
        close()
    }
}

private const val PIN_SHOULDER = 0.42f

/** Over the top, from the right side to the left. */
private const val HALF_TURN = -180f

/** The hole's radius, as a share of the pin's width. */
private const val PIN_HOLE = 0.19f

@Composable
internal fun MapPin(modifier: Modifier = Modifier) {
    val fill = WB.colors.blue
    val edge = WB.colors.bg
    Canvas(modifier.size(PIN_WIDTH, PIN_HEIGHT)) {
        val path = pinPath(size)
        // Behind the fill, so half of it shows, around the outside.
        drawPath(path, edge, style = Stroke(width = 3.dp.toPx(), join = StrokeJoin.Round))
        drawPath(path, fill)
        drawCircle(edge, radius = size.width * PIN_HOLE, center = Offset(size.width / 2, size.width / 2))
    }
}
