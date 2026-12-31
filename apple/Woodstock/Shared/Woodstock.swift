import Foundation
import WhenBoatKit

/// Woodstock by WhenBoat's fixed configuration (docs/design/woodstock.md):
/// its one route, the two directions' labels and the dock labels. Compiled
/// into the Woodstock app and its widget extension. Everything else (the
/// engine, its strings, reminders, advisories, the components) is WhenBoat's
/// shared code; the Info.plist key `WBVariant` selects the palette.
enum Woodstock {
    /// The Oakland–Alameda Water Shuttle: `outbound` is Towards Oakland.
    static let pair = FixedPair.waterShuttle

    static let name = "Woodstock"
    static let byline = "by WhenBoat"

    /// The visible dock labels, keyed by terminal id: what riders, the
    /// operator's shuttle timetable and the design call the docks.
    /// The data's official names are spoken after them. The reminder's words
    /// (the sheet's alert card, the notification) are planned on a board
    /// `named` with them (`AppConfig.terminalLabels`), so they match the rows.
    static let dockLabels: [String: String] = [
        pair.a: "Alameda Landing",
        pair.b: "Jack London Square",
    ]

    /// Live boats shows the two docks and the shuttle: MV Woodstock wherever it is, and any boat running in its place.
    static let liveBoats = LiveBoatsScope(terminals: [pair.a, pair.b], boatName: "Woodstock")

    /// `Towards Oakland`, `Towards Alameda`.
    static func label(_ way: FixedPair.Way) -> String {
        way == .outbound ? String(localized: "Towards Oakland") : String(localized: "Towards Alameda")
    }

    /// The way a state shows (nil for any other pair, which Woodstock never shows).
    static func way(_ s: ClockState) -> FixedPair.Way? { pair.way(from: s.from.id, to: s.to.id) }

    /// `Alameda Landing, Alameda Bohol Circle Dock`: the label, then the
    /// official name from the terminal catalog when it differs.
    static func spoken(_ t: TerminalRef, lang: String) -> String {
        guard let label = dockLabels[t.id], label != t.name else { return t.name }
        return [label, t.name].joined(separator: L10n.tr(lang, "punct.spokenSeparator"))
    }
}
