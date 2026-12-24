// Travel time from where you are: a fix → a band of minutes, from the bundled
// travel table, with no network request. Pure and all-integer (except the
// accuracy radius). Rules: docs/domain/travel-time.md "Lookup: fix → band";
// pinned by service/fixtures/travel/cases.json (decode, lookup, labels).
// TypeScript (web/src/lib/engine) and Swift implement the same rule.
@file:Suppress("TooManyFunctions") // The lookup's steps, one each; Straight.kt reads three of them.

package dev.whenboat.core.engine

import dev.whenboat.core.model.TRAVEL_TABLE_API_VERSION
import dev.whenboat.core.model.TravelLayer
import dev.whenboat.core.model.TravelTable
import dev.whenboat.core.model.TravelTerminal
import java.time.Duration
import java.time.Instant
import java.util.Base64
import kotlin.math.ceil
import kotlin.math.sqrt

/** How the rider gets to the terminal: a commute window's mode, or the browsing mode (walk, bike or drive). */
enum class TravelMode(
    val wire: String,
    /** The footnote's word: `Walk 15 min + 5 min margin`. */
    val label: String,
) {
    Walk("walk", "Walk"),
    Bike("bike", "Bike"),
    Drive("drive", "Drive"),
    Transit("transit", "Transit"),
    Other("other", "Other"),
    ;

    /**
     * Walking, biking and driving have a table (bike: its optional layer,
     * travel-time.md "Bike"); transit and another way keep the rider's own minutes.
     */
    val estimated: Boolean get() = this == Walk || this == Bike || this == Drive

    /** The noun after the minutes: `14 min walk`, `18 min drive`, `9 min bike ride` (open question B6). */
    val word: String get() = if (this == Bike) "bike ride" else wire

    companion object {
        fun of(wire: String?): TravelMode? = entries.firstOrNull { it.wire == wire }
    }
}

/** Why there is no band. The platform passes [NoFix], [Denied] and [Approximate]; the lookup decides the rest. */
enum class OffReason(
    val wire: String,
) {
    NoFix("noFix"),
    Denied("denied"),
    Approximate("approximate"),
    NotEstimated("notEstimated"),
    NoTable("noTable"),
    Future("future"),
    Stale("stale"),
    Moving("moving"),
    Rough("rough"),
    OutOfArea("outOfArea"),
    NoRoute("noRoute"),
    NoNetwork("noNetwork"),
    Barrier("barrier"),
    ;

    /**
     * An attempt that ran and gave nothing usable: near departure the footnote
     * then says `no estimate from here`. [Denied], [Approximate] and
     * [NotEstimated] say nothing, as with location off (travel-time.md "The
     * footnote", item 2; "Off and fallbacks").
     */
    val saysNoEstimate: Boolean get() = this != Denied && this != Approximate && this != NotEstimated

    companion object {
        fun of(wire: String?): OffReason? = entries.firstOrNull { it.wire == wire }
    }
}

/**
 * A position in integer microdegrees (`floor(deg × 1e6 + 0.5)`), stamped
 * through the clock provider: [observedAt] = injected now − the fix's age.
 * [injected] is the debug-only demo location. In memory only: [toString] is
 * redacted, so a log, an exception or a crash report never carries it
 * (travel-time.md "In memory only"); equality still works for tests.
 */
data class Fix(
    val latE6: Long,
    val lonE6: Long,
    val accuracyMeters: Double,
    /** Null when the platform doesn't know it. */
    val speedMps: Double?,
    val observedAt: Instant,
    val injected: Boolean = false,
) {
    override fun toString(): String = "Fix(redacted)"
}

/**
 * Minutes to the terminal from where the rider was at [observedAt]: the label's
 * [loMinutes]–[hiMinutes] (the upper bound is what a leave-by uses) and the
 * running bound [reachMinutes] (the only one that can say "can't"). In memory
 * only, with a redacted [toString].
 */
data class Band(
    val loMinutes: Int,
    val hiMinutes: Int,
    val reachMinutes: Int,
    val observedAt: Instant,
    val confident: Boolean,
) {
    override fun toString(): String = "Band(redacted)"
}

/** Demo markers (invariant 6): a synthetic table, an injected fix. */
data class TravelDemo(
    val table: Boolean = false,
    val location: Boolean = false,
)

sealed interface TravelLookup {
    data class Off(
        val reason: OffReason,
    ) : TravelLookup

    data class Found(
        val band: Band,
        val demo: TravelDemo,
    ) : TravelLookup
}

/** The pinned tuning (service/fixtures/travel/cases.json `constants`). */
object TravelTuning {
    const val WALK_MAX_AGE_SECONDS = 120L
    const val DRIVE_MAX_AGE_SECONDS = 90L
    const val AGE_PAD_MINUTES = 3
    const val FUTURE_TOLERANCE_SECONDS = 5L
    const val WALK_MOVING_ABOVE_MPS = 3.0
    const val WALK_MAX_RADIUS_METERS = 300L
    const val DRIVE_MAX_RADIUS_METERS = 1500L
    const val WALK_MAX_SPREAD_UNITS = 40
    const val DRIVE_MAX_SPREAD_MINUTES = 45
    const val WALK_NO_NET_PAD_UNITS = 4
    const val DRIVE_NO_NET_PAD_MINUTES = 2
    const val BIKE_MAX_AGE_SECONDS = 90L
    const val BIKE_MOVING_ABOVE_MPS = 12.0
    const val BIKE_MAX_RADIUS_METERS = 600L
    const val BIKE_MAX_SPREAD_MINUTES = 30
    const val BIKE_NO_NET_PAD_MINUTES = 2

    /** Bike's straight-line reach: 30 km/h, 500 m a minute. */
    const val BIKE_CROW_METRES_PER_MINUTE = 500L
    const val PRECISE_ACCURACY_METERS = 30.0
    const val AGREE_OLDER_SECONDS = 20L
    const val AGREE_REACH_MINUTES = 2
    const val BARRIER_CROW_METERS = 1000L
    const val BARRIER_REACH_FACTOR = 3
    const val HERE_HORIZON_MINUTES = 90L
    const val HOLD_KEEP_MINUTES = 15L
    const val LAST_BOAT_SLACK_MINUTES = 5L

    /** A band is usable, and a fix fresh enough, for this long after it was observed. */
    fun maxAge(mode: TravelMode): Duration =
        Duration.ofSeconds(
            when (mode) {
                TravelMode.Drive -> DRIVE_MAX_AGE_SECONDS
                TravelMode.Bike -> BIKE_MAX_AGE_SECONDS
                else -> WALK_MAX_AGE_SECONDS
            },
        )

    /** The roughest fix the lookup takes: `⌈2 × accuracy⌉` at most this. */
    fun maxRadiusMeters(mode: TravelMode): Long =
        when (mode) {
            TravelMode.Drive -> DRIVE_MAX_RADIUS_METERS
            TravelMode.Bike -> BIKE_MAX_RADIUS_METERS
            else -> WALK_MAX_RADIUS_METERS
        }

    /** A fix moving faster than this is turned away; null for a drive, which has no speed gate. */
    fun movingAboveMps(mode: TravelMode): Double? =
        when (mode) {
            TravelMode.Drive -> null
            TravelMode.Bike -> BIKE_MOVING_ABOVE_MPS
            else -> WALK_MOVING_ABOVE_MPS
        }
}

/** The OpenStreetMap attribution shown with any band label (ODbL). */
object TravelAttribution {
    const val TEXT = "© OpenStreetMap contributors"
    const val URL = "https://www.openstreetmap.org/copyright"
    const val SPOKEN = "Copyright OpenStreetMap contributors"
}

/** A cell with a network in some profile but no trustworthy value in this layer: no estimate. */
internal const val NO_ESTIMATE = 254

/** A cell with nothing of the graph in it (water, unmapped land): ignored. */
internal const val NO_NETWORK = 255

private const val BYTE_MASK = 0xFF
internal const val MILLI = 1000L
internal const val MICRO = 1_000_000L

// The minute conversions of the rule, as integer ratios.
private const val WALK_REACH_NUM = 3L // reach: loC × 50 m at 10 km/h = loC × 3 / 10 min
private const val WALK_REACH_DEN = 10L
private const val WALK_LO_DEN = 2L // label lower bound: loC × 50 m at 6 km/h = loC / 2 min
private const val WALK_HI_NUM = 3L // upper bound: hiC × 50 m at 4 km/h = hiC × 3 / 4 min
private const val WALK_HI_DEN = 4L
private const val WALK_CROW_REACH_DEN = 500L // straight line at 10 km/h
private const val WALK_CROW_LO_DEN = 100L // straight line at 6 km/h: crowM / 100 min
private const val CROW_REACH_NUM = 3L // straight-line running bounds: crowM × 3 / 500 (walk) or / 5000 (drive) min
private const val DRIVE_CROW_REACH_DEN = 5000L // straight line at 100 km/h

/** Mathematical floor division (Kotlin's `/` truncates toward zero, which is wrong for negatives). */
internal fun floorDiv(
    a: Long,
    b: Long,
): Long = Math.floorDiv(a, b)

internal fun ceilDiv(
    a: Long,
    b: Long,
): Long = -Math.floorDiv(-a, b)

/** The exact integer square root: `s² ≤ x < (s+1)²`, whatever the platform's `sqrt` does. */
internal fun isqrt(x: Long): Long {
    var s = sqrt(x.toDouble()).toLong()
    while (s * s > x) s--
    while ((s + 1) * (s + 1) <= x) s++
    return s
}

/** A layer's cells, decoded: [lo] and [hi] one unsigned byte per cell, row-major (index = row × cols + col). */
class TravelGrid(
    val rows: Int,
    val cols: Int,
    val lo: IntArray,
    val hi: IntArray,
) {
    /** Row [row] (0 the southernmost) of [cells] as a list, for reading and tests. */
    fun row(
        cells: IntArray,
        row: Int,
    ): List<Int> = cells.copyOfRange(row * cols, (row + 1) * cols).toList()

    companion object {
        /** Null for a malformed layer: its base64 isn't `rows × cols` bytes, or its origin or step isn't a positive pair. */
        fun of(layer: TravelLayer): TravelGrid? {
            val shaped = layer.rows > 0 && layer.cols > 0 && layer.originE6.size == 2 && layer.stepE6.size == 2
            if (!shaped || layer.stepE6.any { it <= 0 } || layer.pointsE6.any { it.size != 2 }) return null

            fun cells(b64: String) =
                runCatching { Base64.getDecoder().decode(b64) }
                    .getOrNull()
                    ?.map { it.toInt() and BYTE_MASK }
                    ?.toIntArray()
                    ?.takeIf { it.size == layer.rows * layer.cols }
            val lo = cells(layer.lo)
            val hi = cells(layer.hi)
            return if (lo != null && hi != null) TravelGrid(layer.rows, layer.cols, lo, hi) else null
        }
    }
}

/** The disk's cells: the least lower bound and greatest upper bound over cells with data, or why there is none. */
private sealed interface Cells {
    data class Off(
        val reason: OffReason,
    ) : Cells

    data class Data(
        val loC: Long,
        val hiC: Long,
    ) : Cells
}

@Suppress("ReturnCount") // One return per off reason, in the pinned order.
private fun diskCells(
    grid: TravelGrid,
    t: TravelTerminal,
    mode: TravelMode,
    fix: Fix,
    r: Long,
): Cells {
    val layer = checkNotNull(t.layer(mode))
    val (originLat, originLon) = layer.originE6
    val (stepLat, stepLon) = layer.stepE6
    val dLat = ceilDiv(r * t.e6PerKm[0], MILLI)
    val dLon = ceilDiv(r * t.e6PerKm[1], MILLI)
    val rows = floorDiv(fix.latE6 - dLat - originLat, stepLat)..floorDiv(fix.latE6 + dLat - originLat, stepLat)
    val cols = floorDiv(fix.lonE6 - dLon - originLon, stepLon)..floorDiv(fix.lonE6 + dLon - originLon, stepLon)
    val rowsInside = rows.first >= 0 && rows.last < grid.rows
    val colsInside = cols.first >= 0 && cols.last < grid.cols
    if (!rowsInside || !colsInside) return Cells.Off(OffReason.OutOfArea)
    val indexes = rows.flatMap { row -> cols.map { col -> (row * grid.cols + col).toInt() } }
    if (indexes.any { grid.lo[it] == NO_ESTIMATE || grid.hi[it] == NO_ESTIMATE }) return Cells.Off(OffReason.NoRoute)
    val data = indexes.filter { grid.lo[it] != NO_NETWORK && grid.hi[it] != NO_NETWORK }
    if (data.isEmpty()) return Cells.Off(OffReason.NoNetwork)
    // A fix centred on water or unmapped land is padded: the nearest path may start farther away.
    val centre = (floorDiv(fix.latE6 - originLat, stepLat) * grid.cols + floorDiv(fix.lonE6 - originLon, stepLon)).toInt()
    val pad =
        when {
            grid.lo[centre] != NO_NETWORK -> 0
            mode == TravelMode.Drive -> TravelTuning.DRIVE_NO_NET_PAD_MINUTES
            mode == TravelMode.Bike -> TravelTuning.BIKE_NO_NET_PAD_MINUTES
            else -> TravelTuning.WALK_NO_NET_PAD_UNITS
        }
    return Cells.Data(data.minOf { grid.lo[it] }.toLong(), data.maxOf { grid.hi[it] }.toLong() + pad)
}

/**
 * The layer for [mode]. Bike's is optional and read only with its boarding
 * minutes and in minutes (unit 1): a half pair or another unit is no table
 * for bike, never a walk or drive figure.
 */
internal fun TravelTerminal.layer(mode: TravelMode): TravelLayer? =
    when (mode) {
        TravelMode.Drive -> drive
        TravelMode.Bike -> bike?.takeIf { bikeBoardingMinutes != null && bikeBoardingMinutes >= 0 && it.unit == 1 }
        else -> walk
    }

/** Whether the table can say how long [mode] to [terminal] takes at all. */
fun estimates(
    terminal: TravelTerminal,
    mode: TravelMode,
): Boolean = terminal.layer(mode) != null

/** Metres in a straight line to the nearest access point, less the accuracy radius [r], never below 0. */
private fun crowMeters(
    points: List<List<Long>>,
    fix: Fix,
    r: Long,
    e6PerKm: List<Long>,
): Long {
    val nearestMm =
        points.minOfOrNull { (lat, lon) ->
            val dyMm = floorDiv(Math.abs(fix.latE6 - lat) * MICRO, e6PerKm[0])
            val dxMm = floorDiv(Math.abs(fix.lonE6 - lon) * MICRO, e6PerKm[1])
            isqrt(dxMm * dxMm + dyMm * dyMm)
        } ?: 0L
    return maxOf(0L, floorDiv(nearestMm, MILLI) - r)
}

/** The straight line's own running bound: walk 10 km/h, bike 30 km/h, drive 100 km/h. */
private fun crowReach(
    mode: TravelMode,
    crowM: Long,
): Long =
    when (mode) {
        TravelMode.Drive -> floorDiv(crowM * CROW_REACH_NUM, DRIVE_CROW_REACH_DEN)
        TravelMode.Bike -> floorDiv(crowM, TravelTuning.BIKE_CROW_METRES_PER_MINUTE)
        else -> floorDiv(crowM * CROW_REACH_NUM, WALK_CROW_REACH_DEN)
    }

/** The accuracy radius above which a fix is `rough`. */
private fun maxRadius(mode: TravelMode): Long =
    when (mode) {
        TravelMode.Drive -> TravelTuning.DRIVE_MAX_RADIUS_METERS
        TravelMode.Bike -> TravelTuning.BIKE_MAX_RADIUS_METERS
        else -> TravelTuning.WALK_MAX_RADIUS_METERS
    }

/** The speed above which a fix is from something faster than the mode (`moving`); none for a drive. */
internal fun movingAbove(mode: TravelMode): Double? =
    when (mode) {
        TravelMode.Drive -> null
        TravelMode.Bike -> TravelTuning.BIKE_MOVING_ABOVE_MPS
        else -> TravelTuning.WALK_MOVING_ABOVE_MPS
    }

/** Whether the fix itself can be used at [now]: a reason when it is in the future, too old, moving (walk, bike) or too rough. */
internal fun fixOff(
    mode: TravelMode,
    fix: Fix,
    now: Instant,
): OffReason? {
    val obs = minOf(fix.observedAt, now)
    val speed = fix.speedMps
    val movingAbove = movingAbove(mode)
    return when {
        !(fix.accuracyMeters > 0.0) || fix.accuracyMeters.isInfinite() -> OffReason.NoFix
        fix.observedAt > now.plusSeconds(TravelTuning.FUTURE_TOLERANCE_SECONDS) -> OffReason.Future
        Duration.between(obs, now) > TravelTuning.maxAge(mode) -> OffReason.Stale
        movingAbove != null && speed != null && speed > movingAbove -> OffReason.Moving
        radius(fix) > maxRadius(mode) -> OffReason.Rough
        else -> null
    }
}

/** `r = ⌈2 × accuracy⌉` integer metres (about 95–99% of unbiased fixes). */
internal fun radius(fix: Fix): Long = ceil(2 * fix.accuracyMeters).toLong()

/** The band's minutes from the disk's cells and the straight line: `[reach, lo, hi]`. */
private fun minutes(
    t: TravelTerminal,
    mode: TravelMode,
    cells: Cells.Data,
    crowM: Long,
    parking: Int?,
): Triple<Long, Long, Long> {
    val agePad = TravelTuning.AGE_PAD_MINUTES.toLong()
    val reach: Long
    val lo: Long
    val hi: Long
    if (mode == TravelMode.Drive) {
        reach = maxOf(cells.loC, crowReach(mode, crowM))
        lo = reach + t.dropOffMinutes
        hi = cells.hiC + (parking ?: t.parkAndWalkMinutes) + agePad + t.approachDelayMinutes
    } else if (mode == TravelMode.Bike) {
        // Parking, drop-off and the approach delay are a drive's and never read.
        val boarding = (t.bikeBoardingMinutes ?: 0).toLong()
        reach = maxOf(cells.loC, crowReach(mode, crowM))
        lo = reach + boarding
        hi = cells.hiC + boarding + agePad + t.crossingDelayMinutes
    } else {
        reach = maxOf(floorDiv(cells.loC * WALK_REACH_NUM, WALK_REACH_DEN), crowReach(mode, crowM))
        lo = maxOf(floorDiv(cells.loC, WALK_LO_DEN), floorDiv(crowM, WALK_CROW_LO_DEN))
        hi = ceilDiv(cells.hiC * WALK_HI_NUM, WALK_HI_DEN) + agePad + t.crossingDelayMinutes
    }
    val atLeastReach = maxOf(lo, reach)
    return Triple(reach, atLeastReach, maxOf(hi, atLeastReach))
}

/**
 * Only a confident band may say `cannot`: precise (accuracy ≤ 30 m) or an
 * agreeing previous band (≥ 20 s older, reach within 2 min); both near a
 * barrier, where a fix on the wrong shore flips the answer.
 */
private fun confident(
    fix: Fix,
    obs: Instant,
    reach: Long,
    barrierDominated: Boolean,
    previous: Band?,
): Boolean {
    val precise = fix.accuracyMeters <= TravelTuning.PRECISE_ACCURACY_METERS
    val agrees =
        previous != null &&
            previous.observedAt <= obs.minusSeconds(TravelTuning.AGREE_OLDER_SECONDS) &&
            Math.abs(previous.reachMinutes - reach) <= TravelTuning.AGREE_REACH_MINUTES
    return if (barrierDominated) precise && agrees else precise || agrees
}

/**
 * A plan's `line` for a board from [terminal] (docs/domain/travel-time.md
 * "Driver defaults"; pinned by travel `line`): the table's windows for it, in
 * the board's zone. Null without a table, for a format this reader doesn't
 * know, and for a terminal with no boarding-line window.
 */
fun planLine(
    table: TravelTable?,
    terminal: String,
    timeZone: String,
): PlanLine? =
    table
        ?.takeIf { it.apiVersion == TRAVEL_TABLE_API_VERSION }
        ?.terminals
        ?.get(terminal)
        ?.line
        ?.takeIf { it.isNotEmpty() }
        ?.let { PlanLine(timeZone, it) }

/**
 * A fix → a band of minutes to [terminal], or why there is none, by the
 * integer rule of docs/domain/travel-time.md ("Lookup: fix → band"), checked
 * in the order notEstimated, noTable, future, stale, moving, rough, outOfArea,
 * noRoute, noNetwork, barrier. [parking] is the rider's parking minutes for a
 * drive (null: the table's park-and-walk). [previous] is the last usable band
 * for this terminal and mode, used only to decide `confident`.
 * Flow: docs/flows/time-to-terminal.md#look-the-fix-up
 */
@Suppress("LongParameterList", "ReturnCount") // The spec's signature; one return per off reason, in the pinned order.
fun travelBand(
    table: TravelTable?,
    terminal: String,
    mode: TravelMode,
    fix: Fix,
    now: Instant,
    parking: Int?,
    previous: Band?,
): TravelLookup {
    if (!mode.estimated) return TravelLookup.Off(OffReason.NotEstimated)
    val t =
        table?.takeIf { it.apiVersion == TRAVEL_TABLE_API_VERSION }?.terminals?.get(terminal)
            ?: return TravelLookup.Off(OffReason.NoTable)
    // A table built before bike has no bike layer: no table for bike, never a walk or drive figure.
    val layer = t.layer(mode) ?: return TravelLookup.Off(OffReason.NoTable)
    val grid =
        TravelGrid.of(layer)?.takeIf { t.e6PerKm.size == 2 && t.e6PerKm.all { it > 0 } }
            ?: return TravelLookup.Off(OffReason.NoTable)
    fixOff(mode, fix, now)?.let { return TravelLookup.Off(it) }
    val r = radius(fix)
    val cells =
        when (val c = diskCells(grid, t, mode, fix, r)) {
            is Cells.Off -> return TravelLookup.Off(c.reason)
            is Cells.Data -> c
        }
    val maxSpread =
        when (mode) {
            TravelMode.Drive -> TravelTuning.DRIVE_MAX_SPREAD_MINUTES
            TravelMode.Bike -> TravelTuning.BIKE_MAX_SPREAD_MINUTES
            else -> TravelTuning.WALK_MAX_SPREAD_UNITS
        }
    if (cells.hiC - cells.loC > maxSpread) return TravelLookup.Off(OffReason.Barrier)
    val crowM = crowMeters(layer.pointsE6, fix, r, t.e6PerKm)
    val (reach, lo, hi) = minutes(t, mode, cells, crowM, parking)
    val obs = minOf(fix.observedAt, now)
    // Within 1 km, a reach far beyond the straight line's: a barrier (water, a fence) between the fix and the gate.
    val barrierDominated =
        crowM < TravelTuning.BARRIER_CROW_METERS &&
            reach > TravelTuning.BARRIER_REACH_FACTOR * maxOf(1L, crowReach(mode, crowM))
    return TravelLookup.Found(
        Band(lo.toInt(), hi.toInt(), reach.toInt(), obs, confident(fix, obs, reach, barrierDominated, previous)),
        TravelDemo(table = table.synthetic, location = fix.injected),
    )
}

/**
 * [band] (as [travelBand] found it for [fix]) with the three outputs the
 * commute model adds: the floor a fast rider can't beat, `precise` (accuracy
 * ≤ 30 m) and `agrees` (an agreeing [previous] band at least 20 s older,
 * reach within 2 min), exactly as `confident` reads them. Null without the
 * terminal in the table.
 */
@Suppress("LongParameterList") // travelBand's inputs, and the band it found.
fun paceBand(
    table: TravelTable?,
    terminal: String,
    mode: TravelMode,
    fix: Fix,
    parking: Int?,
    previous: Band?,
    band: Band,
): PaceBand? {
    val t = table?.terminals?.get(terminal) ?: return null
    val agrees =
        previous != null &&
            previous.observedAt <= band.observedAt.minusSeconds(TravelTuning.AGREE_OLDER_SECONDS) &&
            Math.abs(previous.reachMinutes - band.reachMinutes) <= TravelTuning.AGREE_REACH_MINUTES
    val parts =
        FloorParts(
            mode = mode,
            loMinutes = band.loMinutes,
            hiMinutes = band.hiMinutes,
            reachMinutes = band.reachMinutes,
            crossingDelayMinutes = t.crossingDelayMinutes,
            approachDelayMinutes = t.approachDelayMinutes,
            parkingMinutes = (parking ?: t.parkAndWalkMinutes).takeIf { mode == TravelMode.Drive },
            bikeBoardingMinutes = t.bikeBoardingMinutes.takeIf { mode == TravelMode.Bike },
        )
    return PaceBand(
        loMinutes = band.loMinutes,
        hiMinutes = band.hiMinutes,
        reachMinutes = band.reachMinutes,
        floorMinutes = bandFloor(parts),
        precise = fix.accuracyMeters <= TravelTuning.PRECISE_ACCURACY_METERS,
        agrees = agrees,
        observedAt = band.observedAt,
    )
}

/** A string and how it is heard. */
data class Spoken(
    val text: String,
    val spoken: String,
)

/** The noun after the minutes in [lang]: `walk`, `drive`, `bike ride` (TypeScript's `modeWord`). */
fun modeWord(
    mode: TravelMode,
    lang: String = ENGLISH,
): String = tr(lang, "mode.${mode.wire}")

/**
 * A band's label: `11–21 min walk from here`, `14 min walk from here` (equal
 * bounds), `up to 6 min walk from here` (lower bound 0), or with [from] (a held
 * band's observedAt) `… from where you were at 4:40`. Heard `11 to 21 minutes'
 * walk from here`, `1 minute's …`, `… at 4:40 PM`. Pinned by travel `labels`.
 */
@Suppress("LongParameterList") // The pinned label's inputs (travel `labels`), and how to render a time.
fun bandLabel(
    loMinutes: Int,
    hiMinutes: Int,
    mode: TravelMode,
    from: Instant?,
    timeZone: String,
    clock: ClockFormat,
    lang: String = ENGLISH,
): Spoken {
    val kind =
        when {
            loMinutes == hiMinutes -> "exact"
            loMinutes == 0 -> "upTo"
            else -> "range"
        }
    val how = modeWord(mode, lang)

    fun label(
        minutes: String,
        time: String?,
    ) = if (time == null) {
        tr(lang, "band.fromHere", "minutes" to minutes, "mode" to how)
    } else {
        tr(lang, "band.fromWhere", "minutes" to minutes, "mode" to how, "time" to time)
    }
    val bounds = mapOf("lo" to loMinutes, "hi" to hiMinutes)
    return Spoken(
        label(trMap(lang, "band.$kind", bounds), from?.let { clockTime(it, timeZone, clock) }),
        label(trMap(lang, "band.spoken.$kind", bounds), from?.let { fullTime(it, timeZone, clock, lang) }),
    )
}
