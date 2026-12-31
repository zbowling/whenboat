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

    /// A plan's `line` for boats from `terminal` (`Travel.planLine`, from the
    /// kept windows), or nil when the terminal has none.
    public static func planLine(_ defaults: Self?, terminal: String, timeZone: String) -> PlanLine? {
        guard let windows = defaults?.line[terminal], !windows.isEmpty else { return nil }
        return PlanLine(timeZone: timeZone, windows: windows)
    }
}

public extension Plan {
    /// This plan with the boarding-line windows of the terminal it leaves
    /// from. They add no minutes: the engine shows a note when the answer's
    /// sailing is in one (`Engine.inLineWindow`).
    func with(line: PlanLine?) -> Self {
        var p = self
        p.line = line
        return p
    }
}

public extension ReminderPlanner {
    /// The travel minutes a leave alert takes when it is set without the
    /// sheet (Siri, Shortcuts, a widget, the control): the sheet's own
    /// default for a typed plan, the plan's minutes. These surfaces never
    /// have a location estimate.
    static func typedAccessMinutes(board: DepartureBoard, sailingId: String, plan: Plan, now: Date) -> Int {
        sheetAccessMinutes(board: board, sailingId: sailingId, plan: plan, here: nil, armedMinutes: nil, now: now, style: .h12).minutes
    }
}
