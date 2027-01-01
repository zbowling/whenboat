// From commutes to the commute model (docs/domain/commute-model.md section 8,
// "Migration from today's commutes"). The rules are core's
// `tripFromCommutes`, pinned by service/fixtures/migration/cases.json with
// the web's and Apple's twins; this file maps the old settings
// (LegacySettings.kt) onto its neutral shape, and its result onto today's.
package dev.whenboat.app.settings

import dev.whenboat.core.engine.LegacyBrowse
import dev.whenboat.core.engine.LegacyCommute
import dev.whenboat.core.engine.LegacyCommuteSettings
import dev.whenboat.core.engine.LegacyLeg
import dev.whenboat.core.engine.PaceSteps
import dev.whenboat.core.engine.TripPair
import dev.whenboat.core.engine.tripFromCommutes as engineTripFromCommutes

private fun WindowSettings.leg() = LegacyLeg(totalAccessMinutes, marginMinutes, mode.wire, start, end)

private fun notesOf(
    legacy: LegacySettings,
    headsUpNote: Boolean,
): List<String> {
    val legs = legacy.commutes.flatMap { listOf(it.morning, it.evening) }
    return listOfNotNull(
        "headsUpRetired".takeIf { headsUpNote },
        "parking".takeIf { legacy.browse.parkingMinutes != null || legs.any { it.parkingAndWalkMinutes != null } },
        "walkTiming".takeIf { legs.any { it.walkWasTimed || it.walkPathMeters != null } },
        "labels".takeIf { legacy.commutes.isNotEmpty() },
    )
}

/** The old settings in the engine's platform-neutral shape. */
fun legacyOf(legacy: LegacySettings): LegacyCommuteSettings =
    LegacyCommuteSettings(
        commutes = legacy.commutes.map { LegacyCommute(it.id, it.home, it.work, it.morning.leg(), it.evening.leg()) },
        defaultCommuteId = legacy.defaultCommuteId,
        firstIsDefault = true,
        browse =
            LegacyBrowse(
                pair = legacy.browse.from?.let { f -> legacy.browse.to?.let { t -> TripPair(f, t) } },
                accessMinutes = legacy.browse.accessMinutes,
                marginMinutes = legacy.browse.marginMinutes,
                mode = legacy.browse.mode.wire,
            ),
        dockMinutes = legacy.minutesToTerminal.takeIf { it.isNotEmpty() },
        headsUp = legacy.hadHeadsUp,
        useLocation = legacy.estimateFromLocation,
    )

/**
 * What [legacy] becomes; the settings it had nothing to do with are the
 * defaults. The default commute becomes the seed and two seeded trips; each
 * terminal keeps the longest time any leg had (a drive leg's with `drove`, so
 * it keeps the boarding line); a changed browse time is carried to every
 * terminal with no time of its own; the buffer is the largest margin
 * anywhere. Other commutes are listed as dropped.
 */
fun tripFromCommutes(legacy: LegacySettings): AppSettings {
    val m = engineTripFromCommutes(legacyOf(legacy))
    val default = legacy.defaultCommute
    return AppSettings(
        useLocation = m.useLocation,
        pace = PaceSteps.DEFAULT.id,
        bufferMinutes = m.bufferMinutes,
        gettingThere = m.gettingThere.wire,
        gettingThereAsked = m.gettingThereAsked,
        terminals =
            m.terminals.mapValuesTo(LinkedHashMap()) { (_, t) -> TerminalTime(t.typedMinutes, t.ownTime, t.drove, t.gettingThere?.wire) },
        carriedMinutes = m.carriedMinutes,
        seed = m.seed?.let { TripSeed(it.from, it.to) },
        carryOver =
            CarryOver(
                pending = true,
                locationWasOn = m.setupShown,
                trips = m.seedEntries.map { SeededTrip(it.from, it.to, it.at, it.picked) },
                dropped = legacy.commutes.filter { it !== default }.map { "${it.home} ⇄ ${it.work}" },
                notes = notesOf(legacy, m.headsUpNote),
            ),
    )
}
