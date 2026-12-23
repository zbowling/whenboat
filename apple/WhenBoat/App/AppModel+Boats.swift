import Foundation
import WhenBoatKit
import WhenBoatUI

// The timetable's Likely boat column (docs/flows/likely-boat.md).

extension AppModel {
    static func makeBoats(_ config: AppConfig) -> LikelyBoats {
        LikelyBoats(
            now: { config.clock.now() }, fetch: { [base = config.apiBase] in await LikelyBoatsClient.fetch(base: base, region: $0) })
    }

    /// Asked for only while a timetable is on screen: not under Settings,
    /// the first run's setup, or a picker, a reminder or the notices, in a
    /// sheet or in the menu-bar popover. Never in demo mode, and never by Woodstock, whose boat has the
    /// app's name.
    func followBoats() {
        let uncovered = setupStage == .none && (presentedSheet == nil || presentedSheet == .timetable)
        let main = visibleSurfaces.contains(Self.sceneSurface) && mainTab == .next && uncovered
        let popover = visibleSurfaces.contains { $0 != Self.sceneSurface } && popoverShowsRows
        let shows = (main || popover) && !config.demo && config.fixedPair == nil
        boats.ask(for: shows ? state?.board.region ?? "sfbay" : nil)
    }

    /// The columns for these rows: the boat's only when one of them has a
    /// likely boat, and Woodstock's Leave only when one has a time to leave.
    func table(_ rows: [SailingRowData]) -> SailingTable {
        SailingTable(
            cells: rows.map(\.cells), arrivals: SailingRowData.showsArrivals,
            boats: rows.contains { boats.boat($0.sailing, lang: lang) != nil }, lang: lang)
    }
}
