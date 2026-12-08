// The journey line (docs/domain/commute-model.md "The journey line"): one
// quiet line above FROM, `You · 0.6 mi away · 15 min walk`. Engine strings,
// built by hand so every platform renders them identically; the same in 12 h
// and 24 h. Pinned by service/fixtures/labels/cases.json `distanceUnits`,
// `hereDistances`, `legLabels` and `youLines`.
package dev.whenboat.core.engine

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

private const val AWAY = " away in a straight line"

private fun miles(mm: Long): Spoken {
    if (mm * TENTH_MM_PER_MM < MILE_MM) return Spoken("under 0.1 mi away", "under 0.1 miles$AWAY")
    val tenths = (mm * TENTH_MM_PER_MM + HALF_MILE_MM) / MILE_MM
    val d = if (tenths < WHOLE_FROM_TENTHS) tenthsText(tenths) else "${(mm + HALF_MILE_MM) / MILE_MM}"
    return Spoken("$d mi away", "$d ${if (d == "1") "mile" else "miles"}$AWAY")
}

private fun kilometres(mm: Long): Spoken {
    val hundreds = (mm + HALF_HUNDRED_M_MM) / HUNDRED_M_MM
    val metres = hundreds * METRES_PER_HUNDRED
    val d = if (hundreds < WHOLE_FROM_TENTHS) tenthsText(hundreds) else "${(mm + HALF_KM_MM) / KM_MM}"
    return when {
        mm < HUNDRED_M_MM -> Spoken("under 100 m away", "under 100 metres$AWAY")
        hundreds < TENTHS_PER_UNIT -> Spoken("$metres m away", "$metres metres$AWAY")
        else -> Spoken("$d km away", "$d ${if (d == "1") "kilometre" else "kilometres"}$AWAY")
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
): Spoken = if (units == DistanceUnits.Miles) miles(maxOf(0L, crowMm)) else kilometres(maxOf(0L, crowMm))

/**
 * The journey line's minutes: the one number the leave time used, without
 * `from here` or `at your pace`. `15 min walk`, `at least 14 min walk`, `14
 * min drive`, `15 min to the terminal` (the rider's own way only), `at least
 * 18 min to the terminal`. Null for a held estimate, a usual time that isn't
 * the rider's own way, and at the terminal.
 */
fun legLabel(
    basis: TravelBasis,
    ownWay: Boolean,
    accessTo: AccessTo,
): Spoken? =
    when (basis) {
        is TravelBasis.Estimate -> {
            if (basis.from != null) {
                null
            } else {
                val percent = PaceSteps.percent(basis.pace)
                val n = scaleMinutes(basis.band, percent)
                val least = if (floorWon(basis.band, percent)) "at least " else ""
                val how = if (basis.mode == TravelMode.Drive) "drive" else "walk"
                Spoken("$least$n min $how", "$least${minutesPossessive(n)} $how")
            }
        }

        is TravelBasis.DriveFloor -> {
            Spoken(
                "at least ${basis.minutes} min to the ${accessTo.wire}",
                "at least ${minutesHeard(basis.minutes)} to the ${accessTo.wire}",
            )
        }

        is TravelBasis.Usual -> {
            if (ownWay) {
                Spoken("${basis.time.minutes} min to the ${accessTo.wire}", "${minutesHeard(basis.time.minutes)} to the ${accessTo.wire}")
            } else {
                null
            }
        }

        TravelBasis.AtTerminal -> {
            null
        }
    }

/** What the app knows about the fix the leave time used. */
enum class YouLocation(
    val wire: String,
) {
    Fresh("fresh"),
    Old("old"),
    Approximate("approximate"),
    Off("off"),
    ;

    companion object {
        fun of(wire: String?): YouLocation? = entries.firstOrNull { it.wire == wire }
    }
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
)

/** [youLine]'s result: the line (null for today's route) and what a screen reader hears on FROM. */
data class YouLineResult(
    val line: YouLine?,
    val spokenFrom: String,
)

/**
 * The line above FROM, or null for today's route; and what a screen reader
 * hears on the FROM stop (`From San Francisco Ferry Building, 0.6 miles away
 * in a straight line, 15 minutes' walk`).
 */
fun youLine(input: YouLineInput): YouLineResult {
    val basis = input.basis
    val crowMm = input.crowMm
    val atAnEnd = input.atFrom || input.atTo || basis == TravelBasis.AtTerminal
    val held = basis is TravelBasis.Estimate && basis.from != null
    val shown = input.location == YouLocation.Fresh && !atAnEnd && !held
    if (!shown || crowMm == null) return YouLineResult(null, "From ${input.from}")
    val distance = hereDistance(crowMm, input.units)
    val leg = legLabel(basis, input.ownWay, input.accessTo)
    val spoken = if (leg != null) "${distance.spoken}, ${leg.spoken}" else distance.spoken
    val text = if (leg != null) "You · ${distance.text} · ${leg.text}" else "You · ${distance.text}"
    return YouLineResult(YouLine(text, distance.text, leg?.text, spoken), "From ${input.from}, $spoken")
}
