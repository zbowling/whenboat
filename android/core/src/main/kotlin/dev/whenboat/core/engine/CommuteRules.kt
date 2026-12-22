// The commute model's small shared rules (docs/domain/commute-model.md
// sections 2 and 3), pinned by service/fixtures/pace/cases.json `usualLine`,
// `rowTravel` and `refixAt`. Pure: no clock, no I/O.
package dev.whenboat.core.engine

import java.time.Duration
import java.time.Instant

/**
 * Whether the usual time is a drive's. No leave-by reads it: the boarding line
 * adds no minutes (travel-time.md "Driver defaults"); the migration checks
 * still do. A learned time when it was a drive's; a typed or default time when a drive
 * leg was migrated to it ([drove]), or when the rider has said they drive
 * there (`Drive`: [terminalGettingThere], the terminal's own choice, else the
 * default [gettingThere]) and doesn't reach that terminal their own way.
 */
@Suppress("LongParameterList") // The fixture's inputs.
fun usualTakesLine(
    source: UsualSource,
    mode: TravelMode?,
    gettingThere: GettingThere,
    ownTime: Boolean,
    drove: Boolean,
    terminalGettingThere: String? = null,
): Boolean =
    when {
        source == UsualSource.Learned -> mode == TravelMode.Drive
        drove -> true
        else -> !ownTime && GettingThere.forTerminal(terminalGettingThere, gettingThere) == GettingThere.Drive
    }

/** What set a plan's basis. */
enum class BasisSource { Usual, Band, DriveFloor }

/** One row's travel minutes and whether they are a drive's. */
data class RowTravel(
    val minutes: Int,
    val drives: Boolean,
)

/**
 * The minutes one row's leave-by uses and whether they are a drive's: other
 * days, and today's rows past the horizon on a below-`T` basis, use the usual
 * time ([usualDrives]); today's rows on the basis take the basis's (a band's
 * mode, true for the drive floor).
 */
@Suppress("LongParameterList", "ReturnCount") // The fixture's inputs, one each; other days, past the horizon, then the basis.
fun rowTravel(
    today: Boolean,
    basis: Int,
    usualMinutes: Int,
    source: BasisSource,
    bandMode: TravelMode?,
    usualDrives: Boolean,
    effectiveDeparture: Instant,
    now: Instant,
): RowTravel {
    val usual = RowTravel(usualMinutes, usualDrives)
    if (!today) return usual
    val m = rowBasis(basis, usualMinutes, effectiveDeparture, now)
    if (m == usualMinutes && basis != usualMinutes) return usual
    val drives =
        when (source) {
            BasisSource.Band -> bandMode == TravelMode.Drive
            BasisSource.DriveFloor -> true
            BasisSource.Usual -> usualDrives
        }
    return RowTravel(basis, drives)
}

/** A band as [refixAt] reads it: when its fix was taken and its upper bound. */
data class RefixBand(
    val observedAt: Instant,
    val hiMinutes: Int,
)

private const val REFIX_LEAD_SECONDS = 45L
private val REFIX_LEAD: Duration = Duration.ofSeconds(REFIX_LEAD_SECONDS)

private fun maxAge(mode: TravelMode): Duration = TravelTuning.maxAge(mode)

/** A fix with no band but a straight line, refreshed before it stops counting in [setting]'s way. */
private fun straightDue(
    setting: GettingThere,
    at: Instant?,
): Instant? {
    if (at == null) return null
    val way =
        when (setting) {
            GettingThere.Bike -> TravelMode.Bike
            GettingThere.Drive -> TravelMode.Drive
            else -> TravelMode.Walk
        }
    return at.plus(maxAge(way)).minus(REFIX_LEAD)
}

/**
 * When the next one-shot fix is due while the screen stays visible: before the
 * band the answer uses expires (beyond the walk table, the drive band whose
 * floor it uses), and before a gate fix with no band goes stale. `Custom
 * time` refreshes only the gate; Bike only its own band. A fix with
 * no band in the setting's way but a straight line ([straightAt]: too far, or
 * the straight-line floor) is refreshed before it stops counting too. Null:
 * none is due.
 * Flow: docs/flows/where-you-are.md#fix-again-before-it-expires
 */
fun refixAt(
    setting: GettingThere,
    walkBand: RefixBand?,
    driveBand: RefixBand?,
    gateFixAt: Instant?,
    bikeBand: RefixBand? = null,
    straightAt: Instant? = null,
): Instant? {
    val dues = mutableListOf<Instant>()
    if (setting != GettingThere.Other) {
        val mode =
            chooseMode(
                setting,
                walkBand?.hiMinutes,
                driveBand?.hiMinutes,
                bikeHiMinutes = bikeBand?.hiMinutes,
            ).mode
        val used =
            when {
                mode == TravelMode.Walk && walkBand != null -> walkBand to TravelMode.Walk
                mode == TravelMode.Bike && bikeBand != null -> bikeBand to TravelMode.Bike
                mode == TravelMode.Drive && driveBand != null -> driveBand to TravelMode.Drive
                mode == null && setting == GettingThere.Walk && driveBand != null -> driveBand to TravelMode.Drive
                else -> null
            }
        used?.let { (band, m) -> dues += band.observedAt.plus(maxAge(m)).minus(REFIX_LEAD) }
        dues += listOfNotNull(straightDue(setting, straightAt))
    }
    gateFixAt?.let { dues += it.plus(maxAge(TravelMode.Walk)).minus(REFIX_LEAD) }
    return dues.minOrNull()
}
