import Foundation

// The router's answer for a place the rider set (docs/domain/travel-router.md):
// the point asked about, and a routed path as minutes.

/// One path of the router's answer.
public struct RoutedPath: Codable, Hashable, Sendable {
    public var seconds: Int
    public var meters: Int

    public init(seconds: Int, meters: Int) { self.seconds = seconds; self.meters = meters }
}

/// A mode's paths among the terminal's points.
public struct RoutedPaths: Codable, Hashable, Sendable {
    public var quickest: RoutedPath
    public var slowest: RoutedPath

    public init(quickest: RoutedPath, slowest: RoutedPath) { self.quickest = quickest; self.slowest = slowest }
}

/// How a routed path becomes minutes (travel-router.md "From an answer to minutes").
enum RoutedConstants {
    /// The point asked about is up to this far from the pin.
    static let roundingMeters = 40
    /// The same on a bike, wheeled.
    static let bikeRoundingSeconds = 20
    static let freewayKmh = 55
    /// Longer than this is the way around the Bay, which nobody walks or rides to a ferry.
    static func longestMeters(_ mode: TravelMode) -> Int {
        switch mode {
        case .walk: 15_000
        case .bike: 45_000
        case .drive: .max
        }
    }
    /// The router's grid (0.0005°), in millionths.
    static let gridE6 = 500
}

private func floorDiv(_ a: Int, _ b: Int) -> Int { Int((Double(a) / Double(b)).rounded(.down)) }
private func ceilDiv(_ a: Int, _ b: Int) -> Int { -floorDiv(-a, b) }

extension RoutedPaths {
    /// The upper bound and what a quick rider can't beat, without the terminal's allowances.
    /// A drive has the travel table's traffic factors (travel-time.md "Drive cell").
    fileprivate func bounds(_ mode: TravelMode) -> (hi: Int, lo: Int) {
        let t = slowest.seconds
        let quick = quickest.seconds * 7 / 600
        switch mode {
        case .walk: return (ceilDiv((slowest.meters + RoutedConstants.roundingMeters) * 3, 200), quickest.meters / 100)
        case .bike: return (ceilDiv(t * 12 + RoutedConstants.bikeRoundingSeconds * 10, 600), quick)
        case .drive:
            if slowest.meters * 36 >= RoutedConstants.freewayKmh * 10 * t { return (ceilDiv(t, 30), quick) }
            return (ceilDiv(t * (7200 + 4 * min(max(t - 600, 0), 600)), 360_000), quick)
        }
    }
}

extension Engine {
    /// Minutes between a place the rider set and a terminal, from the router's
    /// answer for it. The travel table gives the terminal's allowances.
    /// `parking` is the rider's own parking minutes, or nil for the table's.
    /// Flow: docs/flows/arrive-by.md#time-a-place
    static func routedMinutes(
        table: TravelTable?, terminal: String, mode: AccessMode, routed: RoutedPaths?, leg: PlaceLeg, pace: String, parking: Int?
    ) -> PlaceMinutes {
        guard let m = TravelMode(mode) else { return .off(.notEstimated) }
        guard let table, table.apiVersion == TravelTable.supportedApiVersion, let t = table.terminals[terminal] else {
            return .off(.noTable)
        }
        guard let routed, routed.slowest.meters <= RoutedConstants.longestMeters(m) else { return .off(.noRoute) }
        let (hi, lo) = routed.bounds(m)
        let added =
            switch m {
            case .walk: t.crossingDelayMinutes
            case .bike: (t.bikeBoardingMinutes ?? 0) + t.crossingDelayMinutes
            case .drive: leg == .after ? ArriveConstants.pickupMinutes : (parking ?? t.parkAndWalkMinutes) + t.approachDelayMinutes
            }
        return .minutes(max(1, Pace.pacedMinutes(PaceMinutes(hiMinutes: hi + added, floorMinutes: min(hi, lo) + added), pace: pace)))
    }

    private static func onGrid(_ e6: Int) -> Int {
        floorDiv(e6 + RoutedConstants.gridE6 / 2, RoutedConstants.gridE6) * RoutedConstants.gridE6
    }

    /// The grid point `routerPoint` names, in millionths.
    static func routerPointE6(latE6: Int, lonE6: Int) -> PointE6 { PointE6(latE6: onGrid(latE6), lonE6: onGrid(lonE6)) }

    /// The point a question about a place carries: on the router's grid, so a
    /// finer position never leaves the device.
    /// Flow: docs/flows/arrive-by.md#ask-the-router
    static func routerPoint(latE6: Int, lonE6: Int) -> String {
        [latE6, lonE6].map { e6 in
            let e4 = onGrid(e6) / 100
            let n = abs(e4), rest = String(n % 10_000)
            return "\(e4 < 0 ? "-" : "")\(n / 10_000).\(String(repeating: "0", count: 4 - rest.count))\(rest)"
        }.joined(separator: ",")
    }
}
