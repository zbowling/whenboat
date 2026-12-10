// Debug-only demo location (docs/domain/travel-time.md, "Advisories, demo,
// telemetry"): a synthetic travel table (`Demo travel times`) and an injected
// fix (`Demo location`) for screenshots and acceptance runs. Demo mode never
// calls an OS location API, and production never ships a synthetic table:
// none of this is in release builds (src/release has no factory).
package dev.whenboat.app.data

import dev.whenboat.app.Variant
import dev.whenboat.app.here.LocationSource
import dev.whenboat.app.settings.WEEKDAYS
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.model.LineWindow
import dev.whenboat.core.model.TRAVEL_TABLE_API_VERSION
import dev.whenboat.core.model.TravelLayer
import dev.whenboat.core.model.TravelLicense
import dev.whenboat.core.model.TravelTable
import dev.whenboat.core.model.TravelTerminal
import java.util.Base64
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.hypot

/**
 * A smooth synthetic field around each demo terminal: path length a fixed
 * factor of the straight line, walk out to ±4 km at about 125 m a cell, drive
 * out to ±20 km at about 500 m and bike out to ±8 km at about 250 m (and,
 * like the shipped table, a minute to wheel the bike aboard), in the shipped
 * format. Terminal positions are approximate and the minutes are made up:
 * every band from it says `Demo travel times`.
 */
object DemoTravel {
    /** Microdegrees per kilometre [lat, lon] around 37.8° N, rounded up (the pipeline's convention). */
    private val E6_PER_KM = e6("8994,11381")

    /** Approximate terminal positions, `latE6,lonE6` (synthetic: only the demo uses them). */
    private val TERMINALS =
        mapOf(
            "sf-ferry-building" to "37795500,-122393700",
            "alameda-seaplane" to "37776400,-122298700",
            "main-street-alameda" to "37790200,-122294400",
            "oakland" to "37795400,-122279500",
            "harbor-bay" to "37736000,-122257000",
            "alameda-bohol-circle" to "37790900,-122279400",
            "jack-london-water-shuttle" to "37794600,-122277800",
        ).mapValues { (_, v) -> e6(v) }

    /**
     * The default spot's offset from the product's first terminal, microdegrees
     * [lat, lon]: 1.4 km west of San Francisco; about 730 m south-east of Alameda Landing.
     */
    private val WHENBOAT_SPOT = e6("0,-15900")
    private val WOODSTOCK_SPOT = e6("-6300,2300")

    private fun e6(pair: String): List<Long> = pair.split(',').map { it.trim().toLong() }

    private const val WALK_CELLS = 64
    private val WALK_STEP = e6("1125,1423")
    private const val WALK_UNIT = 50
    private const val DRIVE_UNIT = 1
    private const val WALK_UNIT_METERS = 50.0
    private const val WALK_LO_FACTOR = 1.2
    private const val WALK_HI_FACTOR = 1.35

    private const val DRIVE_CELLS = 80
    private val DRIVE_STEP = e6("4497,5691")
    private const val DRIVE_LO_MIN_PER_KM = 1.6
    private const val DRIVE_HI_MIN_PER_KM = 2.6

    private const val BIKE_CELLS = 64
    private val BIKE_STEP = e6("2249,2846")
    private const val BIKE_LO_MIN_PER_KM = 2.4
    private const val BIKE_HI_MIN_PER_KM = 5.5
    private const val BIKE_BOARDING_MINUTES = 1

    private const val MAX_DATA = 253
    private const val METERS_PER_KM = 1000.0

    /**
     * Where the injected fix is without `--es whenboat.demo.location`: about
     * 1.4 km inland of the demo's first terminal (WhenBoat: San Francisco;
     * Woodstock: Alameda Landing), accuracy 10 m.
     */
    fun defaultLocation(): DemoLocation {
        val woodstock = Variant.current == Variant.Woodstock
        val (lat, lon) = TERMINALS.getValue(if (woodstock) "alameda-bohol-circle" else "sf-ferry-building")
        val (dLat, dLon) = if (woodstock) WOODSTOCK_SPOT else WHENBOAT_SPOT
        return DemoLocation(lat + dLat, lon + dLon, ACCURACY_METERS)
    }

    private const val ACCURACY_METERS = 10.0

    /** The demo's one-shot fix: [location] (or the default spot), observed now, marked injected (`Demo location`). */
    fun source(location: DemoLocation?): LocationSource {
        val at = location ?: defaultLocation()
        return LocationSource { _, now, _ -> Fix(at.latE6, at.lonE6, at.accuracyMeters, null, now(), injected = true) }
    }

    val table: TravelTable by lazy {
        TravelTable(
            apiVersion = TRAVEL_TABLE_API_VERSION,
            region = "sfbay",
            version = "tt-demo-synthetic",
            synthetic = true,
            license = TravelLicense("ODbL-1.0", "https://opendatacommons.org/licenses/odbl/1-0/"),
            attribution = "© OpenStreetMap contributors",
            attributionUrl = "https://www.openstreetmap.org/copyright",
            notice = "Synthetic demo travel times. Not from OpenStreetMap or any real route.",
            terminals = TERMINALS.mapValues { (id, at) -> terminal(at[0], at[1], id == LINE_TERMINAL) },
        )
    }

    /**
     * The demo's one terminal with driver defaults like the region's
     * (docs/domain/travel-time.md, "Driver defaults"): 12 min to park and
     * walk, and a boarding-line window on weekday departures from 6:00 to
     * 9:30 (8 min in the data; the engine shows its note and adds no
     * minutes). Made up like the rest of this table.
     */
    private const val LINE_TERMINAL = "alameda-seaplane"
    private const val LINE_PARKING_MINUTES = 12
    private const val PARKING_MINUTES = 10
    private const val LINE_MINUTES = 8
    private val LINE = listOf(LineWindow(minutes = LINE_MINUTES, days = WEEKDAYS, from = "06:00", to = "09:30"))

    private fun terminal(
        lat: Long,
        lon: Long,
        line: Boolean,
    ) = TravelTerminal(
        e6PerKm = E6_PER_KM,
        dropOffMinutes = 2,
        parkAndWalkMinutes = if (line) LINE_PARKING_MINUTES else PARKING_MINUTES,
        approachDelayMinutes = 0,
        crossingDelayMinutes = 0,
        line = if (line) LINE else emptyList(),
        walk = layer(lat, lon, WALK_CELLS, WALK_STEP) { m -> walkUnits(m, WALK_LO_FACTOR) to walkUnits(m, WALK_HI_FACTOR) + 1 },
        drive =
            layer(lat, lon, DRIVE_CELLS, DRIVE_STEP) { m ->
                val km = m / METERS_PER_KM
                floor(km * DRIVE_LO_MIN_PER_KM).toInt() to ceil(km * DRIVE_HI_MIN_PER_KM).toInt() + 1
            },
        bikeBoardingMinutes = BIKE_BOARDING_MINUTES,
        bike =
            layer(lat, lon, BIKE_CELLS, BIKE_STEP) { m ->
                val km = m / METERS_PER_KM
                floor(km * BIKE_LO_MIN_PER_KM).toInt() to ceil(km * BIKE_HI_MIN_PER_KM).toInt() + 1
            },
    )

    private fun walkUnits(
        meters: Double,
        factor: Double,
    ) = ceil(meters * factor / WALK_UNIT_METERS).toInt()

    /** A square grid centred on the terminal; [value] gives a cell's (lo, hi) from its centre's distance in metres. */
    private fun layer(
        lat: Long,
        lon: Long,
        cells: Int,
        step: List<Long>,
        value: (Double) -> Pair<Int, Int>,
    ): TravelLayer {
        val origin = listOf(lat - cells / 2 * step[0], lon - cells / 2 * step[1])
        val lo = ByteArray(cells * cells)
        val hi = ByteArray(cells * cells)
        for (row in 0 until cells) {
            for (col in 0 until cells) {
                val dyKm = (origin[0] + row * step[0] + step[0] / 2 - lat).toDouble() / E6_PER_KM[0]
                val dxKm = (origin[1] + col * step[1] + step[1] / 2 - lon).toDouble() / E6_PER_KM[1]
                val (l, h) = value(hypot(dxKm, dyKm) * METERS_PER_KM)
                lo[row * cells + col] = l.coerceAtMost(MAX_DATA).toByte()
                hi[row * cells + col] = h.coerceAtMost(MAX_DATA).toByte()
            }
        }
        val b64 = Base64.getEncoder()
        return TravelLayer(
            listOf(listOf(lat, lon)),
            origin,
            step,
            cells,
            cells,
            if (step == WALK_STEP) WALK_UNIT else DRIVE_UNIT,
            b64.encodeToString(lo),
            b64.encodeToString(hi),
        )
    }
}
