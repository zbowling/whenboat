// The terminal picker's map (docs/flows/terminal-picker.md): the Live boats 2D
// basemap in quiet colors, under the dots of TerminalDots.kt. TalkBack skips
// it: the list beside it has every terminal.
package dev.whenboat.app.ui

import android.view.View
import android.view.ViewGroup
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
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
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.TerminalMapSpace
import dev.whenboat.core.engine.TerminalMapUi
import dev.whenboat.core.engine.drawnDots
import dev.whenboat.core.engine.tappedDot
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.geometry.LatLngBounds
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style

/** How far from a dot a tap still picks it, in dp. */
private const val DOT_REACH = 22.0
private const val FIT_PAD_DP = 52

/** For the whole Bay, which is taller than the map is. */
private const val WHOLE_PAD_DP = 26
private const val MANY_TERMINALS = 9
private const val PAD_SHARE = 5
private const val NEAREST_ZOOM = 14.0
private const val FARTHEST_ZOOM = 7.5
private const val CLOSEST_ZOOM = 16.0
private const val MOVE_MS = 420

/** The map's credit is along its lower edge: names stay above it. */
internal const val CREDIT_DP = 22.0

/** What the map shows: these terminals, and the rider with [you]. */
data class TerminalMapLook(
    val ids: List<String>,
    val you: Boolean = false,
    /** Goes up to go there again after the rider has moved the map. */
    val turn: Int = 0,
)

/** What the map tells the picker. */
class TerminalMapEvents(
    /** The terminals at the dot that was tapped. */
    val onTap: (List<String>) -> Unit,
    /** A dot of many places was tapped: the map goes to them. */
    val onCloser: (List<String>) -> Unit,
    val onFail: () -> Unit,
)

@Composable
internal fun TerminalMap(
    ui: TerminalMapUi,
    look: TerminalMapLook,
    events: TerminalMapEvents,
    loadStyle: StyleLoader,
    modifier: Modifier = Modifier,
) {
    val dark = WB.colors.dark
    val style by produceState<String?>(null, dark) {
        value = loadStyle(dark)?.let { quietStyle(it, dark) }.also { if (it == null) events.onFail() }
    }
    // The dots and lines of what is past its edge stay off the list.
    Box(modifier.clipToBounds().background(Color(android.graphics.Color.parseColor(waterColor(dark))))) {
        // A new style (a theme change) makes a new map.
        style?.let { json -> key(json) { DrawnMap(json, ui, look, events) } }
    }
}

@Composable
private fun DrawnMap(
    json: String,
    ui: TerminalMapUi,
    look: TerminalMapLook,
    events: TerminalMapEvents,
) {
    val context = LocalContext.current
    val density = LocalDensity.current
    val moves = LocalMoves.current
    val names = rememberDotNames()
    val lang = rememberEngineLanguage()
    var map by remember { mutableStateOf<MapLibreMap?>(null) }
    // Goes up whenever the camera moves or the map's size changes, so the dots keep their places.
    var moved by remember { mutableIntStateOf(0) }
    var sized by remember { mutableStateOf(false) }
    val view = remember { mapView(context, inDialog = true).quietToTalkBack() }
    val dots =
        map?.takeIf { sized }?.let { m ->
            remember(ui, moved, names, lang) {
                val space =
                    TerminalMapSpace(
                        view.width / density.density.toDouble(),
                        view.height / density.density.toDouble() - CREDIT_DP,
                        at = { lat, lon -> m.px(lat, lon).let { it.x / density.density.toDouble() to it.y / density.density.toDouble() } },
                        textWidth = names::widthDp,
                        textHeight = names.heightDp,
                    )
                drawnDots(ui, space, lang)
            }
        }
    val dotsNow by rememberUpdatedState(dots.orEmpty())
    val eventsNow by rememberUpdatedState(events)
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    DisposableEffect(view, lifecycle) {
        val observer = LifecycleEventObserver { _, event -> view.follow(event) }
        lifecycle.addObserver(observer)
        view.addOnDidFailLoadingMapListener { eventsNow.onFail() }
        view.getMapAsync { m ->
            m.flat()
            m.setStyle(Style.Builder().fromJson(json))
            m.addOnMapClickListener { at ->
                val p = m.projection.toScreenLocation(at)
                val dot = tappedDot(dotsNow, p.x / density.density.toDouble(), p.y / density.density.toDouble(), DOT_REACH)
                if (dot != null) (if (dot.many) eventsNow.onCloser else eventsNow.onTap)(dot.ids)
                dot != null
            }
            m.addOnCameraMoveListener { moved++ }
            map = m
        }
        // The first projection is of a map with no size yet.
        view.addOnLayoutChangeListener { v, _, _, _, _, _, _, _, _ ->
            sized = v.width > 0 && v.height > 0
            moved++
        }
        onDispose {
            lifecycle.removeObserver(observer)
            view.onPause()
            view.onStop()
            view.onDestroy()
        }
    }
    AndroidView(factory = { view }, modifier = Modifier.fillMaxSize())
    val m = map ?: return
    // The first look is simply there; a later one moves, unless the phone has animations off.
    val opened = remember { mutableStateOf(false) }
    LaunchedEffect(m, look, sized) {
        if (!sized) return@LaunchedEffect
        val pad = minOf(if (look.ids.size > MANY_TERMINALS) WHOLE_PAD_DP else FIT_PAD_DP, smallerDp(view, density.density) / PAD_SHARE)
        m.fit(ui, look, (pad * density.density).toInt(), animated = opened.value && moves)
        opened.value = true
        moved++
    }
    if (dots != null) {
        TerminalDots(
            ui,
            dots,
            names,
            namesRider = remember(moved) { m.cameraPosition.zoom >= NAMED_RIDER_ZOOM },
            at = { lat, lon -> m.px(lat, lon) },
            modifier = Modifier.fillMaxSize(),
        )
    }
}

private fun smallerDp(
    view: View,
    density: Float,
) = (minOf(view.width, view.height) / density).toInt()

private fun MapLibreMap.px(
    lat: Double,
    lon: Double,
) = projection.toScreenLocation(LatLng(lat, lon)).let { Offset(it.x, it.y) }

private fun MapView.follow(event: Lifecycle.Event) {
    when (event) {
        Lifecycle.Event.ON_START -> onStart()
        Lifecycle.Event.ON_RESUME -> onResume()
        Lifecycle.Event.ON_PAUSE -> onPause()
        Lifecycle.Event.ON_STOP -> onStop()
        else -> Unit
    }
}

private fun MapView.quietToTalkBack() =
    apply {
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
        isFocusable = false
        descendantFocusability = ViewGroup.FOCUS_BLOCK_DESCENDANTS
    }

private fun MapLibreMap.flat() {
    uiSettings.isRotateGesturesEnabled = false
    uiSettings.isTiltGesturesEnabled = false
    uiSettings.isLogoEnabled = false
    // The picker has the credit.
    uiSettings.isAttributionEnabled = false
    setMinZoomPreference(FARTHEST_ZOOM)
    setMaxZoomPreference(CLOSEST_ZOOM)
}

private fun MapLibreMap.fit(
    ui: TerminalMapUi,
    look: TerminalMapLook,
    pad: Int,
    animated: Boolean,
) {
    val at = ui.dots.filter { it.id in look.ids }.map { LatLng(it.lat, it.lon) }
    val all = at + listOfNotNull(ui.you?.takeIf { look.you }?.let { (lat, lon) -> LatLng(lat, lon) })
    if (all.isEmpty()) return
    val camera =
        if (all.size == 1) {
            null
        } else {
            getCameraForLatLngBounds(LatLngBounds.Builder().includes(all).build(), intArrayOf(pad, pad, pad, pad))
        }
    val center = camera?.target ?: all.first()
    val to = CameraUpdateFactory.newLatLngZoom(center, minOf(camera?.zoom ?: NEAREST_ZOOM, NEAREST_ZOOM))
    if (animated) animateCamera(to, MOVE_MS) else moveCamera(to)
}
