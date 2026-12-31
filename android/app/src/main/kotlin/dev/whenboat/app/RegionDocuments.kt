// The region-wide documents beside the timetable: parking (docs/flows/parking.md)
// and past passenger counts (docs/flows/how-full.md).
package dev.whenboat.app

import dev.whenboat.core.model.BusyDoc
import dev.whenboat.core.model.ManifestLinks
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map

/** The saved document, or demo mode's invented one; always null in Woodstock. */
fun AppGraph.passengerCounts(profile: Profile): Flow<BusyDoc?> =
    when {
        !Variant.current.howFull -> flowOf(null)
        profile.kind == ProfileKind.Live -> busy.saved.map { it.doc }
        else -> demoBusy
    }

/** The same while the manifest lists it, for the cars in the 3D map's parking lots (docs/flows/parked-cars.md). */
fun AppGraph.riders(profile: Profile): Flow<BusyDoc?> =
    combine(passengerCounts(profile), profile.timetable.snapshot) { doc, t -> doc.takeIf { t.manifest?.links?.busy != null } }

/** Asks while the answer's rows or the timetable are [shown] and the manifest lists it; never beside demo data. */
suspend fun AppGraph.askForPassengerCounts(
    profile: Profile,
    shown: Flow<Boolean>,
) {
    if (Variant.current.howFull && profile.kind == ProfileKind.Live) busy.askWhile(profile.link(shown) { it.busy })
}

/** The same for parking, whether or not the rider drives. */
suspend fun AppGraph.askForParking(
    profile: Profile,
    shown: Flow<Boolean>,
) {
    if (offersParking && profile.kind == ProfileKind.Live) parking.askWhile(profile.link(shown) { it.parking })
}

private fun Profile.link(
    shown: Flow<Boolean>,
    of: (ManifestLinks) -> String?,
): Flow<String?> =
    combine(shown, timetable.snapshot) { on, t ->
        t.manifest
            ?.links
            ?.let(of)
            .takeIf { on }
    }
