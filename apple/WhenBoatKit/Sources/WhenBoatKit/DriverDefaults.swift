import Foundation

// Driver defaults (docs/domain/travel-time.md, "Driver defaults"): what the
// travel table says about parking and the boarding line at each terminal,
// kept beside the rider's settings so every surface plans with it. The table
// itself is in the app only (and its grids load only for a location
// estimate); the widgets, the watch, App Intents and the routine heads-up
// read these few numbers from the settings they already share. A surface
// without them would answer later than the app.

/// Terminal facts copied from the travel table, never a rider's choice and
/// never from location: each terminal's usual `parkAndWalkMinutes` and its
/// boarding-line windows (`line`; only terminals that have one).
public struct DriverDefaults: Codable, Hashable, Sendable {
    /// The editor's `Parking and walk` start before any table said otherwise.
    public static let parkingMinutes = 5

    /// The table these came from (`tt-…`).
    public var tableVersion: String
    public var parking: [String: Int]
    public var line: [String: [LineWindow]]

    public init(tableVersion: String, parking: [String: Int], line: [String: [LineWindow]]) {
        self.tableVersion = tableVersion; self.parking = parking; self.line = line
    }

    /// `table`'s driver defaults; nil without a table or for a format this
    /// reader doesn't know (then nothing is added, as before).
    public init?(table: TravelTable?) {
        guard let table, table.apiVersion == TravelTable.supportedApiVersion else { return nil }
        tableVersion = table.version
        parking = table.terminals.mapValues(\.parkAndWalkMinutes)
        line = table.terminals.compactMapValues { $0.line.isEmpty ? nil : $0.line }
    }

    /// The terminal's usual parking as a commute editor may use it, or nil.
    /// Only a terminal whose driver defaults the owner approved counts, which
    /// for now reads as: it lists a boarding line (Alameda Seaplane alone).
    /// Every other terminal's number is still the band's estimate and nothing
    /// more, so its editor keeps the 5 it always had (owner question D3).
    public static func commuteUsual(_ defaults: Self?, terminal: String) -> Int? {
        guard let defaults, lineMinutes(defaults, terminal: terminal) != nil else { return nil }
        return defaults.parking[terminal]
    }

    /// Where the commute editor's `Parking and walk` starts for a drive to
    /// `terminal`: its approved usual minutes (`commuteUsual`), never under
    /// the 5 it started at before (a default only makes a leave-by earlier);
    /// 5 at every other terminal.
    public static func parkingStart(_ defaults: Self?, terminal: String) -> Int {
        max(parkingMinutes, commuteUsual(defaults, terminal: terminal) ?? parkingMinutes)
    }

    /// The most the line allowance adds at `terminal`, or nil when it has none.
    public static func lineMinutes(_ defaults: Self?, terminal: String) -> Int? {
        guard let most = defaults?.line[terminal]?.map(\.minutes).max(), most > 0 else { return nil }
        return most
    }

    /// The commute editor's help lines under a drive's `Parking and walk`
    /// (the same words on every platform; draft copy, owner to confirm).
    /// `parking` is the drive's own parking, kept apart, or nil when its
    /// minutes are the rider's own total. `name` is the terminal's short name.
    /// - `usual`: the terminal's usual parking, only while the rider's own
    ///   number is under it (a saved number is never rewritten).
    /// - `line`: the allowance the engine adds on the terminal's busy boats,
    ///   only where it does (a drive with more than 0 min of parking apart).
    public static func editorHelp(_ defaults: Self?, terminal: String, name: String, parking: Int?) -> (usual: String?, line: String?) {
        guard let parking else { return (nil, nil) }
        let usual = commuteUsual(defaults, terminal: terminal).flatMap { parking < $0 ? "WhenBoat’s usual for \(name) is \($0) min." : nil }
        let line = lineMinutes(defaults, terminal: terminal).flatMap {
            parking > 0 ? "Busy boats from \(name) get \($0) min more for the boarding line." : nil
        }
        return (usual, line)
    }

    /// A plan's `line` for boats from `terminal` (`Travel.planLine`, from the
    /// kept windows), or nil when the terminal has none.
    public static func planLine(_ defaults: Self?, terminal: String, timeZone: String) -> PlanLine? {
        guard let windows = defaults?.line[terminal], !windows.isEmpty else { return nil }
        return PlanLine(timeZone: timeZone, windows: windows)
    }
}

public extension Plan {
    /// This plan with the boarding-line windows of the terminal it leaves
    /// from. The engine decides per sailing whether they apply
    /// (`Engine.lineMinutes`: a drive with its parking apart, or a drive band).
    func with(line: PlanLine?) -> Self {
        var p = self
        p.line = line
        return p
    }
}

public extension ReminderPlanner {
    /// The travel minutes a leave alert takes when it is set without the
    /// sheet (Siri, Shortcuts, a widget, the control): the sheet's own
    /// default for a typed plan, so the plan's minutes and this boat's line
    /// allowance, once. These surfaces never have a location estimate.
    static func typedAccessMinutes(board: DepartureBoard, sailingId: String, plan: Plan, now: Date) -> Int {
        sheetAccessMinutes(board: board, sailingId: sailingId, plan: plan, here: nil, armedMinutes: nil, now: now, style: .h12).minutes
    }
}
