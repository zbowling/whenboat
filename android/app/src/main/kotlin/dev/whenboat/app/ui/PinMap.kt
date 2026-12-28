// The pin screen's map: the Live boats 2D map (BayMap.kt) with the terminal's
// marker and one pin. The pin is drawn over the map, where the map's own
// projection puts it, so it is a real target that a finger can drag.
package dev.whenboat.app.ui

import android.graphics.PointF
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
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

/** Around the terminal, some 3.5 km across; the bay when the terminal isn't known. */
private const val NEAR_ZOOM = 12.8
private const val BAY_ZOOM = 9.8

private val PIN = 36.dp

private fun DirectionsPoint.latLng() = LatLng(latE6 / MICRO, lonE6 / MICRO)

private fun LatLng.point() = DirectionsPoint((latitude * MICRO).roundToInt(), (longitude * MICRO).roundToInt())

@Composable
fun PinMap(
    ui: PinUi,
    pin: DirectionsPoint,
    onMove: (DirectionsPoint) -> Unit,
    onFail: () -> Unit,
    loadStyle: StyleLoader,
    modifier: Modifier = Modifier,
) {
    val dark = WB.colors.dark
    val style by produceState<String?>(null, dark) { value = loadStyle(dark).also { if (it == null) onFail() } }
    Box(modifier.background(WB.colors.panel)) {
        // A new style (a theme change) makes a new map.
        style?.let { json -> key(json) { MapWithPin(json, ui, pin, onMove, onFail) } }
    }
}

@Composable
private fun MapWithPin(
    json: String,
    ui: PinUi,
    pin: DirectionsPoint,
    onMove: (DirectionsPoint) -> Unit,
    onFail: () -> Unit,
) {
    val context = LocalContext.current
    val colors = mapColors()
    var map by remember { mutableStateOf<MapLibreMap?>(null) }
    // Goes up whenever the camera moves, so the pin follows its place on the map.
    var moved by remember { mutableIntStateOf(0) }
    val moveNow by rememberUpdatedState(onMove)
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
        view.addOnDidFailLoadingMapListener { onFail() }
        view.getMapAsync { m ->
            m.uiSettings.isRotateGesturesEnabled = false
            m.uiSettings.isTiltGesturesEnabled = false
            m.uiSettings.isLogoEnabled = false
            // The card under the map has the credit.
            m.uiSettings.isAttributionEnabled = false
            m.moveCamera(CameraUpdateFactory.newLatLngZoom(pinNow.latLng(), if (ui.ferry == null) BAY_ZOOM else NEAR_ZOOM))
            m.setStyle(Style.Builder().fromJson(json)) { s ->
                addTerminalLayers(s, colors)
                showTerminals(s, listOfNotNull(ui.ferry?.let { Triple(it.latE6 / MICRO, it.lonE6 / MICRO, ui.terminalName) }))
                moved++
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
        // The glyph's point is a little above its box's lower edge.
        Icon(WhenBoatIcons.PinFilled, contentDescription = null, tint = WB.colors.blue, modifier = Modifier.offset(y = PIN / 8).size(PIN))
    }
}
