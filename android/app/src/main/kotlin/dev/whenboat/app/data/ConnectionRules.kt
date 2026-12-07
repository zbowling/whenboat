// The shuttle-to-ferry connection rules the full timetable labels rows with
// (docs/domain/connections.md). The spec's defaults: towards Oakland only,
// T 7, M 25, San Francisco and South San Francisco; towards Alameda is off in
// v1 (Q5). Until the terminal catalog publishes `connections` (the spec's
// Build order step 3), the rules are these, exactly the fixtures' `config`
// (service/fixtures/connections/cases.json), which ConnectionsTest pins.
// Display only: the answer, main rows, widgets, reminders and notifications
// never read them.
package dev.whenboat.app.data

import dev.whenboat.core.engine.ConnectionKind
import dev.whenboat.core.engine.ConnectionPair
import dev.whenboat.core.engine.ConnectionRule

object ConnectionRules {
    private val sfbay =
        listOf(
            ConnectionRule(
                kind = ConnectionKind.ToFerry,
                shown = ConnectionPair(from = "alameda-bohol-circle", to = "jack-london-water-shuttle"),
                hub = "oakland",
                ferryTerminals = listOf("sf-ferry-building", "south-san-francisco"),
                transferMinutes = 7,
                maxWaitMinutes = 25,
            ),
        )

    /** The region's rules; none for a region without any. */
    fun forRegion(region: String): List<ConnectionRule> = if (region == "sfbay") sfbay else emptyList()
}
