// The terminal picker's dots, names and lines on open water, where the real map
// would be: the basemap needs a graphics chip (docs/flows/terminal-picker.md).
package dev.whenboat.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import dev.whenboat.app.ui.CREDIT_DP
import dev.whenboat.app.ui.TerminalDots
import dev.whenboat.app.ui.TerminalMapLook
import dev.whenboat.app.ui.rememberDotNames
import dev.whenboat.app.ui.rememberEngineLanguage
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.waterColor
import dev.whenboat.core.engine.TerminalMapSpace
import dev.whenboat.core.engine.TerminalMapUi
import dev.whenboat.core.engine.drawnDots
import kotlin.math.PI
import kotlin.math.ln
import kotlin.math.tan

internal const val CITY_HALL_LAT = 37.7652
internal const val CITY_HALL_LON = -122.2428

private const val PAD = 52.0

private fun mercator(
    lat: Double,
    lon: Double,
) = Math.toRadians(lon) to -ln(tan(PI / 4 + Math.toRadians(lat) / 2))

@Composable
internal fun MapOnWater(
    ui: TerminalMapUi,
    look: TerminalMapLook,
    modifier: Modifier,
) = BoxWithConstraints(modifier.background(Color(android.graphics.Color.parseColor(waterColor(WB.colors.dark))))) {
    val names = rememberDotNames()
    val width = maxWidth.value.toDouble()
    val height = maxHeight.value.toDouble()
    val at =
        (ui.dots.filter { it.id in look.ids }.map { it.lat to it.lon } + listOfNotNull(ui.you.takeIf { look.you }))
            .map { (lat, lon) -> mercator(lat, lon) }
    val (left, right) = at.minOf { it.first } to at.maxOf { it.first }
    val (top, bottom) = at.minOf { it.second } to at.maxOf { it.second }
    val scale = minOf((width - 2 * PAD) / (right - left), (height - 2 * PAD) / (bottom - top))
    val place = { lat: Double, lon: Double ->
        val (x, y) = mercator(lat, lon)
        (width / 2 + (x - (left + right) / 2) * scale) to (height / 2 + (y - (top + bottom) / 2) * scale)
    }
    val density = LocalDensity.current.density
    val space = TerminalMapSpace(width, height - CREDIT_DP, place, names::widthDp, names.heightDp)
    TerminalDots(
        ui,
        drawnDots(ui, space, rememberEngineLanguage()),
        names,
        namesRider = true,
        at = { lat, lon -> place(lat, lon).let { (x, y) -> Offset((x * density).toFloat(), (y * density).toFloat()) } },
        modifier = Modifier.fillMaxSize(),
    )
}
