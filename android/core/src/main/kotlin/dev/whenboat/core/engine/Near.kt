// Where you are (docs/domain/commute-model.md section 2): which terminal a
// fix is at, which of two is plainly nearer, and the closest terminal across
// the whole travel table. Pure and all-integer (except the accuracy radius),
// with the injected `now`. Pinned by
// service/fixtures/near/cases.json (atTerminal, nearerEnd, nearestTerminal).
// TypeScript and Swift implement the same rules.
package dev.whenboat.core.engine

import dev.whenboat.core.model.TRAVEL_TABLE_API_VERSION
import dev.whenboat.core.model.TravelLayer
import dev.whenboat.core.model.TravelTable
import dev.whenboat.core.model.TravelTerminal
import java.time.Duration
import java.time.Instant
import kotlin.math.ceil

/** The platform's location grant. Approximate never picks a terminal, by grant, whatever accuracy a fix reports. */
enum class LocationGrant(
    val wire: String,
) {
    Precise("precise"),
    Approximate("approximate"),
    Denied("denied"),
    ;

    companion object {
        fun of(wire: String?): LocationGrant? = entries.firstOrNull { it.wire == wire }
    }
}

/** The step that decided: at the gate, the walk table, the drive table, the one-sided bridge, the straight line. */
enum class NearVia(
    val wire: String,
) {
    At("at"),
    Walk("walk"),
    Drive("drive"),
    Bridge("bridge"),
    Line("line"),
}

/** Why there is no terminal, in the order the rules check them. */
enum class NearOff(
    val wire: String,
) {
    NoTable("noTable"),
    Denied("denied"),
    Approximate("approximate"),
    NoFix("noFix"),
    Future("future"),
    Stale("stale"),
    Moving("moving"),
    AtOther("atOther"),
    Rough("rough"),
    OutOfArea("outOfArea"),
    OnWater("onWater"),
    WalkTie("walkTie"),
    LineClose("lineClose"),
    Far("far"),
    Ambiguous("ambiguous"),
    ;

    /** About where the rider is, though it names no terminal: [nearHold] keeps its terminal and drops a challenger. */
    val aboutWhere: Boolean get() = this == OutOfArea || this == OnWater || this == Far

    companion object {
        fun of(wire: String?): NearOff? = entries.firstOrNull { it.wire == wire }
    }
}

/** The pinned tuning (service/fixtures/near/cases.json `constants`). */
object NearTuning {
    const val MAX_AGE_SECONDS = 120L
    const val FUTURE_TOLERANCE_SECONDS = 5L
    const val MOVING_ABOVE_MPS = 3.0
    const val MAX_RADIUS_METERS = 1500L
    const val WALK_NO_NET_PAD_UNITS = 4L
    const val DRIVE_NO_NET_PAD_MINUTES = 2L
    const val AT_MAX_ACCURACY_METERS = 30.0
    const val AT_WITHIN_METERS = 100L
    const val PRECISE_ACCURACY_METERS = 30.0

    /** The drive step: `hiMax × 3/2 + 3 min` must be below the other end's `hiMin`. */
    const val DRIVE_FACTOR_NUMERATOR = 3L
    const val DRIVE_FACTOR_DENOMINATOR = 2L
    const val DRIVE_PLUS_MINUTES = 3L
    const val BRIDGE_MAX_ACCURACY_METERS = 150.0
    const val BRIDGE_MAX_DRIVE_MINUTES = 30L
    const val LINE_RATIO = 2L
    const val LINE_CAP_METERS = 20_000L
    const val WALK_UNIT_METERS = 50L
    const val CANDIDATES_MAX = 3

    /** The FROM picker's `Near you` rows, at most. */
    const val NEAR_YOU_MAX = 4

    /** `Near you` lists a terminal beyond the located ones only when its quickest way there is at most this. */
    const val NEAR_YOU_REACH_MINUTES = 30L

    /** Walk cells are 50 m: ⌈units × 3 / 4⌉ minutes, travelBand's walk minutes before its pads. */
    const val WALK_MINUTES_NUMERATOR = 3L
    const val WALK_MINUTES_DENOMINATOR = 4L
    const val HOLD_KEEP_MINUTES = 15L
    const val HOLD_CONFIRM_SECONDS = 20L
}

/** [nearerEnd]'s answer: the nearer [end] and the step that decided, or why neither. */
data class NearerEnd(
    val end: String?,
    val via: NearVia?,
    val off: NearOff?,
    /** The fix is inside both ends' walk grids (the box, not the disc). */
    val close: Boolean,
    /** Accuracy ≤ 30 m. */
    val precise: Boolean,
    val demo: TravelDemo,
)

/**
 * [nearestTerminal]'s answer: the one [terminal] (then [candidates] is just
 * it), or [off]; `ambiguous` lists the unbeaten terminals, quickest to reach
 * first. In memory only: it never carries the fix.
 */
data class Nearest(
    val terminal: String?,
    val candidates: List<String>,
    val via: NearVia?,
    val off: NearOff?,
    /** The fix is inside the walk grids of two or more terminals. */
    val close: Boolean,
    val precise: Boolean,
    /** `min(fix.observedAt, now)`; null for the gates before it is known. */
    val observedAt: Instant?,
    val demo: TravelDemo,
)

private const val CELL_NO_ESTIMATE = 254
private const val CELL_NO_NETWORK = 255
private const val MM_PER_M = 1000L
private const val E6 = 1_000_000L

/** A component past this (2,000 km) is never squared: the sum would overflow a 64-bit integer. */
private const val CROW_COMPONENT_MAX_MM = 2_000_000_000L

/** The straight line to a terminal that far away: beyond every limit, and safe to add to and double. */
private const val CROW_BEYOND_MM = 4_000_000_000_000L

/** The journey line's axis limit (near/cases.json `crow`): a walk point 60 km or more away north–south or east–west is skipped. */
private const val JOURNEY_CROW_AXIS_MM = 60_000_000L

/**
 * The integer straight line from [fix] to [t]'s nearest walk point, in
 * millimetres; [CROW_BEYOND_MM] when every point is [axisMm] or more away on
 * either axis, or with no point.
 */
private fun crowToWalkPoints(
    t: TravelTerminal,
    fix: Fix,
    axisMm: Long = CROW_COMPONENT_MAX_MM,
): Long =
    t.walk.pointsE6.minOfOrNull { (lat, lon) ->
        val dyMm = floorDiv(Math.abs(fix.latE6 - lat) * E6, t.e6PerKm[0])
        val dxMm = floorDiv(Math.abs(fix.lonE6 - lon) * E6, t.e6PerKm[1])
        if (dyMm >= axisMm || dxMm >= axisMm) CROW_BEYOND_MM else isqrt(dxMm * dxMm + dyMm * dyMm)
    } ?: CROW_BEYOND_MM

/**
 * The journey line's `crowMm` (near/cases.json `crow`; commute-model.md "The
 * journey line"): the straight line from [fix] to [terminal]'s nearest walk
 * point over all its entries (its plain key and its `slug@source` keys), in
 * whole millimetres, by the same integer rule the nearest-terminal tests use.
 * Null with no readable table, no such terminal (a `slug@source` key is never
 * one), or no walk point under 60 km on both axes, so the line is hidden past
 * that. Computed on the device and kept in memory only.
 */
fun crowMm(
    table: TravelTable?,
    terminal: String,
    fix: Fix,
): Long? =
    table
        ?.takeIf { it.apiVersion == TRAVEL_TABLE_API_VERSION && terminal.isNotEmpty() && '@' !in terminal }
        ?.terminals
        ?.filterKeys { it.substringBefore('@') == terminal }
        ?.values
        ?.filter { t -> t.e6PerKm.size == 2 && t.e6PerKm.all { it > 0 } }
        ?.minOfOrNull { crowToWalkPoints(it, fix, JOURNEY_CROW_AXIS_MM) }
        ?.takeIf { it < CROW_BEYOND_MM }

private enum class CellKind { Data, NoEstimate, Water }

private class NearLayer(
    val layer: TravelLayer,
    val grid: TravelGrid,
) {
    fun kind(index: Int): CellKind =
        when {
            grid.lo[index] == CELL_NO_ESTIMATE || grid.hi[index] == CELL_NO_ESTIMATE -> CellKind.NoEstimate
            grid.lo[index] == CELL_NO_NETWORK || grid.hi[index] == CELL_NO_NETWORK -> CellKind.Water
            else -> CellKind.Data
        }

    /** The index of the cell holding the fix, or null outside the grid's box. */
    fun own(fix: Fix): Int? {
        val row = floorDiv(fix.latE6 - layer.originE6[0], layer.stepE6[0])
        val col = floorDiv(fix.lonE6 - layer.originE6[1], layer.stepE6[1])
        return if (row in 0 until grid.rows && col in 0 until grid.cols) (row * grid.cols + col).toInt() else null
    }
}

/** One table entry: its decoded layers. */
private class NearGate(
    val terminal: TravelTerminal,
    val walk: NearLayer,
    val drive: NearLayer,
)

/**
 * A terminal of the table: its slug and every entry for it. A key
 * `slug@source` is another operator's gates at the terminal `slug`
 * (travel-time.md), never a terminal of its own, so no result names it.
 */
private class NearSite(
    val id: String,
    val gates: List<NearGate>,
) {
    val walks get() = gates.map { it.walk }
    val drives get() = gates.map { it.drive }
}

/** A disc's data cells in raw table units: the least lower bound, and the least and greatest upper bounds. */
private class DiscValue(
    val loMin: Long,
    val hiMin: Long,
    val hiMax: Long,
)

/** [value] is null for "no value"; [own254] when that is because the fix's own cell is 254. */
private class Disc(
    val value: DiscValue?,
    val own254: Boolean = false,
)

private class Verdict(
    val end: String? = null,
    val via: NearVia? = null,
    val off: NearOff? = null,
)

/** One fix against one readable table: decoded grids, discs and straight lines, each worked out once. */
private class NearScene(
    table: TravelTable,
    val fix: Fix,
) {
    val synthetic = table.synthetic
    val r: Long = ceil(2 * fix.accuracyMeters).toLong()
    val precise = fix.accuracyMeters <= NearTuning.PRECISE_ACCURACY_METERS
    val sites: Map<String, NearSite> =
        table.terminals
            .mapNotNull { (key, t) ->
                val walk = TravelGrid.of(t.walk)?.let { NearLayer(t.walk, it) }
                val drive = TravelGrid.of(t.drive)?.let { NearLayer(t.drive, it) }
                val shaped = t.e6PerKm.size == 2 && t.e6PerKm.all { it > 0 }
                val slug = key.substringBefore('@').takeIf { it.isNotEmpty() && shaped }
                if (walk != null && drive != null && slug != null) slug to NearGate(t, walk, drive) else null
            }.groupBy({ it.first }, { it.second })
            .mapValues { (slug, gates) -> NearSite(slug, gates) }

    private val discs = HashMap<Pair<String, Boolean>, Disc>()
    private val crows = HashMap<String, Long>()

    fun walkDisc(site: NearSite): Disc =
        discs.getOrPut(site.id to false) { merged(site.gates.map { disc(it.terminal, it.walk, NearTuning.WALK_NO_NET_PAD_UNITS) }) }

    fun driveDisc(site: NearSite): Disc =
        discs.getOrPut(site.id to true) { merged(site.gates.map { disc(it.terminal, it.drive, NearTuning.DRIVE_NO_NET_PAD_MINUTES) }) }

    /**
     * A terminal's disc across its entries: a value when any entry has one,
     * from the entries that have one (an entry with none is skipped, as a 254
     * cell inside one disc is): the least `loMin` and `hiMin`, and the least
     * `hiMax` (the quickest gate's worst case bounds the terminal's).
     * [Disc.own254] only when every entry is. One entry is unchanged.
     */
    private fun merged(discs: List<Disc>): Disc {
        val values = discs.mapNotNull { it.value }
        return when {
            discs.all { it.own254 } -> {
                Disc(null, own254 = true)
            }

            values.isEmpty() -> {
                Disc(null)
            }

            else -> {
                Disc(DiscValue(values.minOf { it.loMin }, values.minOf { it.hiMin }, values.minOf { it.hiMax }))
            }
        }
    }

    /** travelBand's disc for one entry, except that 254 cells other than the fix's own are skipped rather than refused. */
    private fun disc(
        terminal: TravelTerminal,
        l: NearLayer,
        noNetPad: Long,
    ): Disc {
        val (originLat, originLon) = l.layer.originE6
        val (stepLat, stepLon) = l.layer.stepE6
        val dLat = ceilDiv(r * terminal.e6PerKm[0], MM_PER_M)
        val dLon = ceilDiv(r * terminal.e6PerKm[1], MM_PER_M)
        val rows = floorDiv(fix.latE6 - dLat - originLat, stepLat)..floorDiv(fix.latE6 + dLat - originLat, stepLat)
        val cols = floorDiv(fix.lonE6 - dLon - originLon, stepLon)..floorDiv(fix.lonE6 + dLon - originLon, stepLon)
        val inside = rows.first >= 0 && rows.last < l.grid.rows && cols.first >= 0 && cols.last < l.grid.cols
        val own = l.own(fix)?.takeIf { inside } ?: return Disc(null)
        val ownKind = l.kind(own)
        val data = rows.flatMap { row -> cols.map { col -> (row * l.grid.cols + col).toInt() } }.filter { l.kind(it) == CellKind.Data }
        return when {
            ownKind == CellKind.NoEstimate -> {
                Disc(null, own254 = true)
            }

            data.isEmpty() -> {
                Disc(null)
            }

            else -> {
                // A fix centred on water or unmapped land is padded: the nearest path may start farther away.
                val pad = if (ownKind == CellKind.Water) noNetPad else 0L
                val his = data.map { l.grid.hi[it].toLong() }
                Disc(DiscValue(data.minOf { l.grid.lo[it] }.toLong(), his.min(), his.max() + pad))
            }
        }
    }

    /** travelBand's integer straight line to the nearest walk point of any of the terminal's entries, in millimetres, before `− r`. */
    fun crowMm(site: NearSite): Long =
        crows.getOrPut(site.id) { site.gates.minOfOrNull { crowToWalkPoints(it.terminal, fix) } ?: CROW_BEYOND_MM }

    fun crowCeilMeters(site: NearSite): Long = ceilDiv(crowMm(site), MM_PER_M)

    /** The one terminal whose gate the fix is within reach of: the smallest `m(t) ≤ 100`, a tie for the smallest being none. */
    fun at(): String? {
        if (fix.accuracyMeters > NearTuning.AT_MAX_ACCURACY_METERS) return null
        val reach = sites.values.map { it.id to maxOf(0L, floorDiv(crowMm(it), MM_PER_M) - r) }
        val least = reach.minOfOrNull { it.second }?.takeIf { it <= NearTuning.AT_WITHIN_METERS }
        return reach.filter { it.second == least }.singleOrNull()?.first
    }

    /** The fix's own cell in each layer whose grid contains it. */
    private fun covering(layers: List<NearLayer>): List<CellKind> = layers.mapNotNull { l -> l.own(fix)?.let(l::kind) }

    /** `rough`, `outOfArea` or `onWater` over [among]'s layers, or null when the fix is on usable ground. */
    fun groundOff(among: Collection<NearSite>): NearOff? {
        val covering = covering(among.flatMap { it.walks + it.drives })
        return when {
            r > NearTuning.MAX_RADIUS_METERS -> NearOff.Rough
            covering.isEmpty() -> NearOff.OutOfArea
            covering.all { it == CellKind.Water } -> NearOff.OnWater
            else -> null
        }
    }

    /** nearerEnd from step (0) on: [at] is [at]'s answer, [close] the pair's. */
    fun verdict(
        a: NearSite,
        b: NearSite,
        at: String?,
        close: Boolean,
    ): Verdict {
        val off = groundOff(listOf(a, b))
        return when {
            at == a.id || at == b.id -> Verdict(at, NearVia.At)
            at != null -> Verdict(off = NearOff.AtOther)
            off != null -> Verdict(off = off)
            else -> walkStep(a, b) ?: driveStep(a, b) ?: bridgeStep(a, b) ?: lineStep(a, b, close)
        }
    }

    /** (a) The walk table: an end whose worst walk is under the other's best. A tie stops the rule. */
    private fun walkStep(
        a: NearSite,
        b: NearSite,
    ): Verdict? {
        val wa = walkDisc(a).value
        val wb = walkDisc(b).value
        return when {
            wa == null || wb == null -> null
            wa.hiMax < wb.hiMin -> Verdict(a.id, NearVia.Walk)
            wb.hiMax < wa.hiMin -> Verdict(b.id, NearVia.Walk)
            else -> Verdict(off = NearOff.WalkTie)
        }
    }

    /** (b) The drive table: 1.5 × the worst drive + 3 min under the other's best, in integers. */
    private fun driveStep(
        a: NearSite,
        b: NearSite,
    ): Verdict? {
        fun plainly(
            e: DiscValue,
            o: DiscValue,
        ) = NearTuning.DRIVE_FACTOR_NUMERATOR * e.hiMax + NearTuning.DRIVE_FACTOR_DENOMINATOR * NearTuning.DRIVE_PLUS_MINUTES <
            NearTuning.DRIVE_FACTOR_DENOMINATOR * o.hiMin
        val da = driveDisc(a).value
        val db = driveDisc(b).value
        return when {
            da == null || db == null -> null
            plainly(da, db) -> Verdict(a.id, NearVia.Drive)
            plainly(db, da) -> Verdict(b.id, NearVia.Drive)
            else -> null
        }
    }

    /** (b′) One end a short drive away while the other is reached only across a listed bridge (its own cell is 254). */
    private fun bridgeStep(
        a: NearSite,
        b: NearSite,
    ): Verdict? {
        fun short(
            e: NearSite,
            o: NearSite,
        ) = (driveDisc(e).value?.hiMax ?: Long.MAX_VALUE) <= NearTuning.BRIDGE_MAX_DRIVE_MINUTES && driveDisc(o).own254
        return when {
            fix.accuracyMeters > NearTuning.BRIDGE_MAX_ACCURACY_METERS -> null
            short(a, b) -> Verdict(a.id, NearVia.Bridge)
            short(b, a) -> Verdict(b.id, NearVia.Bridge)
            else -> null
        }
    }

    /** The walk path's own floor on the distance to [e], in metres: 0 with no walk value. */
    private fun walkFloor(e: NearSite): Long = walkDisc(e).value?.let { NearTuning.WALK_UNIT_METERS * it.loMin } ?: 0L

    /** (c) Whether the straight line plainly favours [e] over [o], from inside [e]'s own drive grid. */
    private fun lineWins(
        e: NearSite,
        o: NearSite,
        close: Boolean,
    ): Boolean {
        val worst = crowCeilMeters(e) + r
        val floorO = walkFloor(o)
        val best = maxOf(0L, maxOf(floorDiv(crowMm(o), MM_PER_M), floorO) - r)
        val reachable = holds(e.drives) && crowCeilMeters(e) <= NearTuning.LINE_CAP_METERS
        // A short line across water can't beat the path, and fenced land between close ends abstains.
        val plain = best >= NearTuning.LINE_RATIO * worst && best > walkFloor(e)
        return reachable && plain && !(close && floorO == 0L)
    }

    private fun lineStep(
        a: NearSite,
        b: NearSite,
        close: Boolean,
    ): Verdict {
        val holding = listOf(a, b).filter { holds(it.drives) }
        return when {
            holding.isEmpty() -> Verdict(off = NearOff.OutOfArea)
            lineWins(a, b, close) -> Verdict(a.id, NearVia.Line)
            lineWins(b, a, close) -> Verdict(b.id, NearVia.Line)
            holding.all { crowCeilMeters(it) > NearTuning.LINE_CAP_METERS } -> Verdict(off = NearOff.Far)
            else -> Verdict(off = NearOff.LineClose)
        }
    }

    /** Any of these layers' grid boxes holds the fix. */
    private fun holds(layers: List<NearLayer>): Boolean = layers.any { it.own(fix) != null }

    /** The fix is inside the walk grid's box of both, or of two or more of [among]. */
    fun close(among: Collection<NearSite>): Boolean = among.count { holds(it.walks) } >= 2

    /** Every (winner, loser) among the table's pairs, by [verdict] with no terminal step (the caller ran it). */
    private val beats: Set<Pair<String, String>> by lazy {
        val all = sites.values.toList()
        val won = HashSet<Pair<String, String>>()
        for (i in all.indices) {
            for (j in i + 1 until all.size) {
                val end = verdict(all[i], all[j], at = null, close = close(listOf(all[i], all[j]))).end ?: continue
                won += end to (if (end == all[i].id) all[j].id else all[i].id)
            }
        }
        won
    }

    /** Not more than 20 km away by the line step's measure. */
    val notFar: List<NearSite> by lazy { sites.values.filter { crowCeilMeters(it) <= NearTuning.LINE_CAP_METERS } }

    /** The terminals that aren't far and that no terminal beats. */
    private val unbeaten: List<NearSite> by lazy { notFar.filter { e -> beats.none { it.second == e.id } } }

    /** The one unbeaten terminal when it beats every other that isn't far, or `ambiguous`, or `far` with none. */
    fun nearest(): Verdict {
        val one = unbeaten.singleOrNull()?.takeIf { e -> notFar.all { o -> o === e || (e.id to o.id) in beats } }
        return when {
            unbeaten.isEmpty() -> Verdict(off = NearOff.Far)
            one != null -> Verdict(one.id, viaAgainstClosestRival(one))
            else -> Verdict(off = NearOff.Ambiguous)
        }
    }

    /** nearerEnd's step against the other terminal with the smallest straight line (then id), far rivals included. */
    private fun viaAgainstClosestRival(e: NearSite): NearVia? {
        val rival = sites.values.filter { it !== e }.minWithOrNull(compareBy({ crowMm(it) }, { it.id })) ?: return null
        return verdict(e, rival, at = null, close = close(listOf(e, rival))).via
    }

    /** The quickest to reach first: the smaller walk `hiMax`, then drive `hiMax`, then id; no value sorts after every value. */
    val quickest: Comparator<NearSite> =
        compareBy(
            { walkDisc(it).value?.hiMax ?: Long.MAX_VALUE },
            { driveDisc(it).value?.hiMax ?: Long.MAX_VALUE },
            { it.id },
        )

    /** The unbeaten terminals when [nearest] is ambiguous, [quickest] first; at most 3. */
    fun candidates(): List<String> =
        unbeaten
            .sortedWith(quickest)
            .take(NearTuning.CANDIDATES_MAX)
            .map { it.id }

    companion object {
        /** Null with no table or a format this reader doesn't know. */
        fun of(
            table: TravelTable?,
            fix: Fix,
        ): NearScene? = table?.takeIf { it.apiVersion == TRAVEL_TABLE_API_VERSION }?.let { NearScene(it, fix) }
    }
}

/**
 * The quickest way there in minutes from the cells alone:
 * `min(⌈walk hiMax × 3 / 4⌉, drive hiMax)` (walk cells are 50 m, so that is
 * travelBand's walk minutes before its pads). [Long.MAX_VALUE] for no value.
 */
private fun NearScene.wayMinutes(site: NearSite): Long {
    val walk =
        walkDisc(site).value?.hiMax?.let { ceilDiv(it * NearTuning.WALK_MINUTES_NUMERATOR, NearTuning.WALK_MINUTES_DENOMINATOR) }
            ?: Long.MAX_VALUE
    return minOf(walk, driveDisc(site).value?.hiMax ?: Long.MAX_VALUE)
}

/**
 * Every terminal not more than 20 km away whose quickest way there is at most
 * [NearTuning.NEAR_YOU_REACH_MINUTES]: the quicker way first, then the
 * smaller walk `hiMax` (a walk value before none), then id.
 */
private fun NearScene.inReach(): List<String> =
    notFar
        .filter { wayMinutes(it) <= NearTuning.NEAR_YOU_REACH_MINUTES }
        .sortedWith(
            compareBy(
                { wayMinutes(it) },
                { walkDisc(it).value?.hiMax ?: Long.MAX_VALUE },
                { it.id },
            ),
        ).map { it.id }

private fun grantOff(grant: LocationGrant): NearOff? =
    when (grant) {
        LocationGrant.Denied -> NearOff.Denied
        LocationGrant.Approximate -> NearOff.Approximate
        LocationGrant.Precise -> null
    }

/** The gates on the fix itself, in the pinned order: noFix, future, stale, moving. */
private fun nearFixOff(
    fix: Fix,
    now: Instant,
): NearOff? {
    val obs = minOf(fix.observedAt, now)
    val speed = fix.speedMps
    return when {
        !(fix.accuracyMeters > 0.0) || fix.accuracyMeters.isInfinite() -> NearOff.NoFix

        fix.observedAt > now.plusSeconds(NearTuning.FUTURE_TOLERANCE_SECONDS) -> NearOff.Future

        Duration.between(obs, now) > Duration.ofSeconds(NearTuning.MAX_AGE_SECONDS) -> NearOff.Stale

        // Any mode: direction is about where you are, so a moving fix decides nothing.
        speed != null && speed > NearTuning.MOVING_ABOVE_MPS -> NearOff.Moving

        else -> null
    }
}

/**
 * The terminal whose gate the rider is at, or null: a cell-free test, so it
 * answers at a gate whose own cell has no estimate. Null with no readable
 * table, without a precise [grant] (the platform's, never inferred from the
 * reported accuracy), when the fix fails a gate (no accuracy, future, stale,
 * moving) or is rougher than 30 m, and on a tie. Pinned by near `atTerminal`.
 * Flow: docs/flows/where-you-are.md#check-for-a-terminals-gate
 */
fun atTerminal(
    table: TravelTable?,
    fix: Fix,
    grant: LocationGrant,
    now: Instant,
): String? = NearScene.of(table, fix)?.takeIf { grantOff(grant) == null && nearFixOff(fix, now) == null }?.at()

/**
 * Which of [a] and [b] is plainly quicker to reach from [fix], by
 * commute-model.md "Which of two is nearer": the gates, then the terminal
 * step, the walk table, the drive table, the one-sided bridge and last the
 * straight line, floored by walk paths. It abstains wherever the answer is
 * unclear, and doesn't depend on which end is called [a]. Mode-independent.
 * Pinned by near `nearerEnd`.
 * Flow: docs/flows/where-you-are.md#compare-two-terminals
 */
@Suppress("LongParameterList") // The spec's signature.
fun nearerEnd(
    table: TravelTable?,
    a: String,
    b: String,
    fix: Fix,
    grant: LocationGrant,
    now: Instant,
): NearerEnd {
    val scene = NearScene.of(table, fix)
    val demo = TravelDemo(table = scene?.synthetic == true, location = fix.injected)
    val ends = listOfNotNull(scene?.sites?.get(a), scene?.sites?.get(b))
    val gate = if (scene == null || ends.size < 2) NearOff.NoTable else grantOff(grant) ?: nearFixOff(fix, now)
    return if (scene == null || gate != null) {
        NearerEnd(null, null, gate, close = false, precise = false, demo = demo)
    } else {
        val close = scene.close(ends)
        val v = scene.verdict(ends[0], ends[1], scene.at(), close)
        NearerEnd(v.end, v.via, v.off, close, scene.precise, demo)
    }
}

/**
 * Whether [fix] lies on land as the travel table sees it (near/cases.json
 * `land`): its own cell has a value (0–253) in the walk or drive layer of any
 * entry of the table, `slug@source` keys included, so a path or a road
 * reaches it. A cell that is 254 (no estimate) or 255 (no network) in every
 * layer that holds it, or a fix no layer holds, is not land: the real table
 * marks open water 255, or 254 inside an island terminal's grid. False with
 * no readable table. Only the fix's latitude and longitude are read, with no
 * gate: [chooseTrip]'s rule 5 reads it, so a fix taken out on the water never
 * turns the trip round. In memory only.
 */
fun onLand(
    table: TravelTable?,
    fix: Fix,
): Boolean =
    NearScene
        .of(table, fix)
        ?.sites
        ?.values
        .orEmpty()
        .flatMap { it.walks + it.drives }
        .any { l -> l.own(fix)?.let(l::kind) == CellKind.Data }

/**
 * The closest terminal across the whole table: [nearerEnd] over every pair.
 * A terminal at whose gate the rider stands wins at once; else the one
 * terminal no other beats, when it beats every other that isn't more than
 * 20 km away; else `ambiguous` with the unbeaten terminals, quickest first
 * (normal between terminals a short way apart). Pinned by near
 * `nearestTerminal`.
 * Flow: docs/flows/where-you-are.md#name-the-closest-terminal
 */
fun nearestTerminal(
    table: TravelTable?,
    fix: Fix,
    grant: LocationGrant,
    now: Instant,
): Nearest {
    val scene = NearScene.of(table, fix)
    val demo = TravelDemo(table = scene?.synthetic == true, location = fix.injected)
    val early = if (scene == null) NearOff.NoTable else grantOff(grant) ?: nearFixOff(fix, now)
    val timed = early == null || early == NearOff.Stale || early == NearOff.Moving
    val obs = minOf(fix.observedAt, now).takeIf { timed }
    if (scene == null || early != null) {
        return Nearest(null, emptyList(), null, early, close = false, precise = false, observedAt = obs, demo = demo)
    }
    val close = scene.close(scene.sites.values)
    val at = scene.at()
    val off = scene.groundOff(scene.sites.values)
    val v =
        when {
            at != null -> Verdict(at, NearVia.At)
            off != null -> Verdict(off = off)
            else -> scene.nearest()
        }
    val candidates = if (v.off == NearOff.Ambiguous) scene.candidates() else listOfNotNull(v.end)
    return Nearest(v.end, candidates, v.via, v.off, close, scene.precise, obs, demo)
}

/**
 * A result [nearHold] acts on: it names a terminal or candidates, and isn't
 * a close fix too rough to count. The fix behind it is the one [nearYou] reads.
 */
val Nearest.places: Boolean get() = (terminal != null || candidates.isNotEmpty()) && !(close && !precise)

/**
 * The FROM picker's `Near you` rows (commute-model.md, "The one-tap
 * override"; near/cases.json `nearYou`): the hold's terminal or candidates
 * ([held]), then the terminals the rider could start from by [fix] (its
 * closest terminal or candidates, then every other terminal not more than
 * 20 km away whose quickest way there is at most 30 minutes, the quickest
 * first), each once, only those in [listed] (its order isn't read), at most
 * 4. None with nothing held, no readable table or no precise [grant], and
 * none when the rows would be one terminal (`Closest to me` already names
 * it) or every terminal in [listed]. [fix] is the
 * last fix [nearHold] acted on, with the [now] it was read at. Names only; it
 * changes no trip or answer. In memory only.
 * Flow: docs/flows/where-you-are.md#list-the-terminals-near-you
 */
@Suppress("LongParameterList") // The spec's signature.
fun nearYou(
    table: TravelTable?,
    fix: Fix?,
    grant: LocationGrant,
    now: Instant,
    held: List<String>,
    listed: Collection<String>,
): List<String> {
    val readable = table?.apiVersion == TRAVEL_TABLE_API_VERSION
    if (held.isEmpty() || !readable || grantOff(grant) != null) return emptyList()
    val result = fix?.let { nearestTerminal(table, it, grant, now) }?.takeIf { it.places }
    val reach =
        if (fix == null || result == null) {
            emptyList()
        } else {
            listOfNotNull(result.terminal).ifEmpty { result.candidates } + NearScene.of(table, fix)?.inReach().orEmpty()
        }
    val allowed = listed.toSet()
    val shown = (held + reach).filter { it in allowed }.distinct().take(NearTuning.NEAR_YOU_MAX)
    return if (shown.size <= 1 || shown.size == allowed.size) emptyList() else shown
}
