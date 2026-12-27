// The journey line (docs/domain/commute-model.md "The journey line"): one
// quiet line above FROM, `You · 0.6 mi away · 15 min walk`. Engine strings,
// built by hand so every platform renders them identically; the same in 12 h
// and 24 h. Pinned by service/fixtures/labels/cases.json `distanceUnits`,
// `hereDistances`, `legLabels`, `youLocations` and `youLines` (the distance
// itself: near/cases.json `crow`, Near.kt `crowMm`).
package dev.whenboat.core.engine

import java.time.Duration
import java.time.Instant
import kotlin.math.ceil

/** The units the journey line's distance is shown in. */
enum class DistanceUnits(
    val wire: String,
) {
    Miles("mi"),
    Kilometres("km"),
    ;

    companion object {
        fun of(wire: String?): DistanceUnits? = entries.firstOrNull { it.wire == wire }
    }
}

/** One statute mile in millimetres, exactly. */
private const val MILE_MM = 1_609_344L
private const val HALF_MILE_MM = 804_672L
private const val TENTH_MM_PER_MM = 10L
private const val HUNDRED_M_MM = 100_000L
private const val HALF_HUNDRED_M_MM = 50_000L
private const val KM_MM = 1_000_000L
private const val HALF_KM_MM = 500_000L
private const val TENTHS_PER_UNIT = 10L
private const val METRES_PER_HUNDRED = 100L

/** Below this many tenths (10 mi or 10 km) one decimal; from it, whole units. */
private const val WHOLE_FROM_TENTHS = 100L

/** Miles for the four regions that use them. */
private val MILE_REGIONS = setOf("US", "GB", "LR", "MM")

/** The units from the device's region code; no region known reads as miles (every terminal is in the US). */
fun distanceUnits(region: String?): DistanceUnits =
    if (region.isNullOrEmpty() || region.uppercase() in MILE_REGIONS) DistanceUnits.Miles else DistanceUnits.Kilometres

/** Tenths with no trailing `.0`: 6 → `0.6`, 10 → `1`, 28 → `2.8`. */
private fun tenthsText(tenths: Long) =
    if (tenths % TENTHS_PER_UNIT == 0L) "${tenths / TENTHS_PER_UNIT}" else "${tenths / TENTHS_PER_UNIT}.${tenths % TENTHS_PER_UNIT}"

private fun distanceWords(
    lang: String,
    key: String,
    d: String? = null,
): Spoken {
    val params = listOfNotNull(d?.let { "d" to it }).toMap()
    return Spoken(trMap(lang, "distance.$key", params), trMap(lang, "distance.spoken.$key", params))
}

private fun miles(
    mm: Long,
    lang: String,
): Spoken {
    if (mm * TENTH_MM_PER_MM < MILE_MM) return distanceWords(lang, "underTenthMile")
    val tenths = (mm * TENTH_MM_PER_MM + HALF_MILE_MM) / MILE_MM
    val d = if (tenths < WHOLE_FROM_TENTHS) tenthsText(tenths) else "${(mm + HALF_MILE_MM) / MILE_MM}"
    return distanceWords(lang, "miles", d)
}

private fun kilometres(
    mm: Long,
    lang: String,
): Spoken {
    val hundreds = (mm + HALF_HUNDRED_M_MM) / HUNDRED_M_MM
    val metres = hundreds * METRES_PER_HUNDRED
    val d = if (hundreds < WHOLE_FROM_TENTHS) tenthsText(hundreds) else "${(mm + HALF_KM_MM) / KM_MM}"
    return when {
        mm < HUNDRED_M_MM -> distanceWords(lang, "underHundredMetres")
        hundreds < TENTHS_PER_UNIT -> distanceWords(lang, "metres", "$metres")
        else -> distanceWords(lang, "kilometres", d)
    }
}

/**
 * How far FROM is in a straight line from the fix the leave time used
 * ([crowMm], whole millimetres): `0.6 mi away`, `under 0.1 mi away`, `41 mi
 * away`, `900 m away`, `1 km away`, `under 100 m away`. Nearest, half up.
 */
fun hereDistance(
    crowMm: Long,
    units: DistanceUnits,
    lang: String = ENGLISH,
): Spoken = if (units == DistanceUnits.Miles) miles(maxOf(0L, crowMm), lang) else kilometres(maxOf(0L, crowMm), lang)

private fun legWords(
    lang: String,
    group: String,
    key: String,
    n: Int,
    mode: TravelMode? = null,
): Spoken {
    val params = listOfNotNull("n" to n, mode?.let { "mode" to modeWord(it, lang) }).toMap()
    return Spoken(trMap(lang, "$group.$key", params), trMap(lang, "$group.spoken.$key", params))
}

/** How a leg that names its way is worded: `at least` already says it isn't exact, so [early] adds nothing to it. */
private fun legKey(
    floor: Boolean,
    early: Boolean,
): String =
    when {
        floor -> "bandAtLeast"
        early -> "bandAbout"
        else -> "band"
    }

/**
 * The journey line's minutes: the one number the leave time used, without
 * `from here` or `at your pace`. `15 min walk`, `at least 14 min walk`, `14
 * min drive`, `15 min to the terminal`, `at least 18 min to the terminal`.
 * A usual time shows only for the rider's own way or when the same fix gave
 * a band to FROM ([hereBand]), so a learned look never drops the leg. Null
 * for a held estimate, a usual time with no estimate from here, and at the
 * terminal.
 * Flow: docs/flows/where-you-are.md#draw-the-journey-line
 */
fun legLabel(
    basis: TravelBasis,
    ownWay: Boolean,
    hereBand: Boolean,
    accessTo: AccessTo,
    lang: String = ENGLISH,
    /** [YouLineInput.early]. */
    early: Boolean = false,
): Spoken? {
    val to = if (accessTo == AccessTo.Dock) "Dock" else "Terminal"
    return when (basis) {
        is TravelBasis.Estimate -> {
            if (basis.from != null) {
                null
            } else {
                val percent = PaceSteps.percent(basis.pace)
                val n = scaleMinutes(basis.band, percent)
                legWords(lang, "leg", legKey(floorWon(basis.band, percent), early), n, basis.mode)
            }
        }

        is TravelBasis.DriveFloor -> {
            legWords(lang, "footnote", "atLeastTo$to", basis.minutes)
        }

        is TravelBasis.Usual -> {
            val n = basis.time.minutes
            val learnedMode = basis.time.mode.takeIf { !ownWay && basis.time.source == UsualSource.Learned && basis.time.pastDate }
            when {
                !ownWay && !hereBand -> null

                // The footnote's own words without `Your usual`: a learned time names its way there, a typed one doesn't.
                learnedMode != null -> legWords(lang, "leg", legKey(floor = false, early), n, learnedMode)

                else -> legWords(lang, "footnote", "to$to", n)
            }
        }

        TravelBasis.AtTerminal -> {
            null
        }
    }
}

/** What the app knows about the fix the leave time used. */
enum class YouLocation(
    val wire: String,
) {
    Fresh("fresh"),

    /** No fix counts yet and one is on its way. The main screen passes it; [youLocation] never gives it. */
    Finding("finding"),
    Old("old"),
    Approximate("approximate"),
    Off("off"),
    ;

    companion object {
        fun of(wire: String?): YouLocation? = entries.firstOrNull { it.wire == wire }
    }
}

/** [youLocation]'s result: how the fix counts, and the last instant it does (null unless fresh). */
data class YouFix(
    val location: YouLocation,
    val until: Instant?,
)

/**
 * Whether the fix the leave time used still counts for the line, by the
 * travel lookup's own gates in its order (labels/cases.json
 * `youLocations`), and the last instant it does: the screen wakes just
 * after it, so the line goes with the fix. [mode] is the lookup the
 * answer's number came from (drive for a drive estimate or the drive floor).
 */
fun youLocation(
    grant: LocationGrant,
    fix: Fix?,
    mode: TravelMode,
    now: Instant,
): YouFix {
    val maxAge = TravelTuning.maxAge(mode)
    val speed = fix?.speedMps
    val maxRadius = TravelTuning.maxRadiusMeters(mode)
    val movingAbove = TravelTuning.movingAboveMps(mode)
    val location =
        when {
            grant == LocationGrant.Denied -> YouLocation.Off
            grant == LocationGrant.Approximate -> YouLocation.Approximate
            fix == null || !(fix.accuracyMeters > 0.0) || fix.accuracyMeters.isInfinite() -> YouLocation.Old
            fix.observedAt > now.plusSeconds(TravelTuning.FUTURE_TOLERANCE_SECONDS) -> YouLocation.Old
            Duration.between(minOf(fix.observedAt, now), now) > maxAge -> YouLocation.Old
            movingAbove != null && speed != null && speed > movingAbove -> YouLocation.Old
            ceil(2 * fix.accuracyMeters) > maxRadius -> YouLocation.Approximate
            else -> YouLocation.Fresh
        }
    return YouFix(location, fix?.observedAt?.plus(maxAge)?.takeIf { location == YouLocation.Fresh })
}

/** [youLine]'s input. */
data class YouLineInput(
    val location: YouLocation,
    /** The answer's own at-the-terminal test. */
    val atFrom: Boolean,
    /** The rider stands at TO (`atTerminal` = TO). */
    val atTo: Boolean,
    /** From the fix the leave time used; null when there is none. Never a newer fix's. */
    val crowMm: Long?,
    val units: DistanceUnits,
    val basis: TravelBasis,
    val ownWay: Boolean,
    /** The same fix gave a band to FROM in the answer's mode, used or not ([legLabel]). */
    val hereBand: Boolean,
    /** That fix is a first, rougher reading and a sharper one is on its way: `about 15 min walk`. */
    val early: Boolean,
    val accessTo: AccessTo,
    /** FROM's name, for what a screen reader hears. */
    val from: String,
)

/** The line above FROM: `You · 0.6 mi away · 15 min walk`. */
data class YouLine(
    val text: String,
    val distance: String,
    val leg: String?,
    /** `0.6 miles away in a straight line, 15 minutes' walk`. */
    val spoken: String,
) {
    /** `You · finding your location…`: no distance yet. */
    val finding: Boolean get() = distance.isEmpty()
}

/** [youLine]'s result: the line (null for today's route) and what a screen reader hears on FROM. */
data class YouLineResult(
    val line: YouLine?,
    val spokenFrom: String,
)

/**
 * The line above FROM, or null for today's route; and what a screen reader
 * hears on the FROM stop (`From San Francisco Ferry Building, 0.6 miles away
 * in a straight line, 15 minutes' walk`).
 * Flow: docs/flows/where-you-are.md#draw-the-journey-line
 */
fun youLine(
    input: YouLineInput,
    lang: String = ENGLISH,
): YouLineResult {
    val basis = input.basis
    val crowMm = input.crowMm
    val atAnEnd = input.atFrom || input.atTo || basis == TravelBasis.AtTerminal
    if (input.location == YouLocation.Finding && !atAnEnd) {
        return findingLine(input.from, lang)
    }
    val held = basis is TravelBasis.Estimate && basis.from != null
    val shown = input.location == YouLocation.Fresh && !atAnEnd && !held
    return if (!shown || crowMm == null) {
        YouLineResult(null, tr(lang, "you.from", "from" to input.from))
    } else {
        shownLine(input, crowMm, lang)
    }
}

/** The first fix is on its way: the line holds its place and says so. */
private fun findingLine(
    from: String,
    lang: String,
): YouLineResult {
    val spoken = tr(lang, "you.spokenFinding")
    return YouLineResult(
        YouLine(tr(lang, "you.finding"), "", null, spoken),
        tr(lang, "you.fromSpoken", "from" to from, "spoken" to spoken),
    )
}

private fun shownLine(
    input: YouLineInput,
    crowMm: Long,
    lang: String,
): YouLineResult {
    val distance = hereDistance(crowMm, input.units, lang)
    val leg = legLabel(input.basis, input.ownWay, input.hereBand, input.accessTo, lang, input.early)
    val spoken = if (leg != null) tr(lang, "you.spoken", "distance" to distance.spoken, "leg" to leg.spoken) else distance.spoken
    val text =
        if (leg != null) {
            tr(lang, "you.lineLeg", "distance" to distance.text, "leg" to leg.text)
        } else {
            tr(lang, "you.line", "distance" to distance.text)
        }
    return YouLineResult(
        YouLine(text, distance.text, leg?.text, spoken),
        tr(
            lang,
            "you.fromSpoken",
            "from" to input.from,
            "spoken" to spoken,
        ),
    )
}
