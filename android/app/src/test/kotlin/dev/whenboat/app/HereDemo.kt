package dev.whenboat.app

import dev.whenboat.app.data.DemoLocation
import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.here.HereState
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.ui.HereInputs
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.core.engine.Fix

/**
 * Location as the debug demo has it: the synthetic travel table and an
 * injected fix at [spot] (default: the demo's own spot), taken at the inputs'
 * instant and looked up for the route the main screen shows. Shared by both
 * flavors' tests.
 */
object HereDemo {
    fun located(
        inputs: UiInputs,
        spot: DemoLocation = DemoTravel.defaultLocation(),
    ): UiInputs {
        val probe = mainUiState(inputs.copy(here = HereInputs(HereState.Empty, LocationAccess.Precise)), null)
        val route = checkNotNull(probe.hereRoute) { "the switch is off" }
        val fix = Fix(spot.latE6, spot.lonE6, spot.accuracyMeters, null, inputs.now, injected = true)
        return inputs.copy(here = HereInputs(HereState.Empty.located(fix, DemoTravel.table, route, inputs.now), LocationAccess.Precise))
    }

    /** About 2.2 km inland of the Ferry Building: at 5:10 PM the 5:20 can't be walked to. */
    val far = DemoLocation(37_795_500, -122_418_700, 10.0)
}
