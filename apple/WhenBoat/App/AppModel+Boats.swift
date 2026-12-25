import Foundation
import WhenBoatKit
import WhenBoatUI

// The timetable's Likely boat column, and the answer panel's boat (docs/flows/likely-boat.md).

/// The boat the answer's likely boat leads to in Live boats.
struct SoughtBoat: Equatable {
    var boat: Labels.Boat
    /// When the rider tapped it: only a report that lands later says whether it is out.
    var since: Date
    /// Such a report didn't have it.
    var missed = false
}

extension AppModel {
    /// The boat likely to run the ferry the panel shows for `s`; nil when none is known.
    ///
    /// Flow: docs/flows/likely-boat.md#name-it-on-the-answer
    func panelBoat(_ s: ClockState) -> Labels.Boat? { s.answer.primary.flatMap { boats.boat($0.sailing, lang: lang) } }

    /// Live boats, on the answer's likely boat.
    func findBoat(_ boat: Labels.Boat) {
        mainTab = .live
        soughtBoat = SoughtBoat(boat: boat, since: config.clock.now())
    }

    static func makeBoats(_ config: AppConfig) -> LikelyBoats {
        LikelyBoats(
            now: { config.clock.now() }, fetch: { [base = config.apiBase] in await LikelyBoatsClient.fetch(base: base, region: $0) })
    }

    /// Asked for only while a timetable is on screen: not under Settings,
    /// the first run's setup, or a picker, a reminder or the notices, in a
    /// sheet or in the menu-bar popover. Never in demo mode, and never by Woodstock, whose boat has the
    /// app's name.
    func followBoats() {
        let popover = visibleSurfaces.contains { $0 != Self.sceneSurface } && popoverShowsRows
        let shows = (mainShowsRows || popover) && !config.demo && config.fixedPair == nil && AppContent.settings.likelyBoat
        boats.ask(for: shows ? state?.board.region ?? "sfbay" : nil)
        followParking()
    }

    /// The columns for these rows: the boat's only when one of them has a
    /// likely boat, and Woodstock's Leave only when one has a time to leave.
    func table(_ rows: [SailingRowData]) -> SailingTable {
        SailingTable(
            cells: rows.map(\.cells), arrivals: SailingRowData.showsArrivals,
            boats: rows.contains { boats.boat($0.sailing, lang: lang) != nil }, lang: lang)
    }
}
