import Foundation

// The router's answer for where the rider is (docs/domain/travel-time.md "More
// exact times"): when it is asked, and how an answer narrows the travel
// table's band. Pure. Pinned by service/fixtures/arrive/cases.json `exact` and
// `asks`.

public enum ExactConstants {
    /// A rougher fix neither asks nor uses an answer.
    static let accuracyMeters = 50.0
    /// Faster than this, the rider is somewhere else by the time an answer comes.
    static let movingAboveMps = 3.0
    /// An answer this close stands: no new question.
    static let askBeyondMeters: Int64 = 75
    /// An answer counts for a fix up to this far from its point.
    static let usedWithinMeters: Int64 = 200
    fileprivate static let axisCapMm: Int64 = 60_000_000
}

/// A point the router was asked about.
public struct PointE6: Codable, Hashable, Sendable, LocationRedacted {
    public static let redactedName = "PointE6"
    public var latE6: Int
    public var lonE6: Int

    public init(latE6: Int, lonE6: Int) { self.latE6 = latE6; self.lonE6 = lonE6 }
}

extension Engine {
    private static func listed(_ table: TravelTable?, _ terminal: String) -> TravelTerminal? {
        table.flatMap { $0.apiVersion == TravelTable.supportedApiVersion ? $0.terminals[terminal] : nil }
    }

    private static func sharp(_ fix: HereFix) -> Bool {
        fix.accuracyMeters > 0 && fix.accuracyMeters <= ExactConstants.accuracyMeters
    }

    /// The straight line in meters, rounded up; a very long one where an axis passes 60 km.
    private static func apart(_ t: TravelTerminal, _ fix: HereFix, _ point: PointE6) -> Int64 {
        func mm(_ delta: Int, _ perKm: Int) -> Int64 { Travel.floorDiv(Int64(abs(delta)) * 1_000_000, Int64(perKm)) }
        let dy = mm(fix.latE6 - point.latE6, t.e6PerKm[0]), dx = mm(fix.lonE6 - point.lonE6, t.e6PerKm[1])
        guard max(dy, dx) <= ExactConstants.axisCapMm else { return .max }
        return Travel.ceilDiv(Travel.isqrt(dy * dy + dx * dx), 1000)
    }

    /// Whichever of `points` is nearest `fix`, and how far it is in meters; nil with none.
    static func nearestPoint(
        table: TravelTable?, terminal: String, fix: HereFix, points: some Collection<PointE6>
    ) -> (point: PointE6, meters: Int64)? {
        listed(table, terminal).flatMap { t in
            points.map { (point: $0, meters: apart(t, fix, $0)) }.min { $0.meters < $1.meters }
        }
    }

    /// Whether the router is asked about where the rider is. `near`: the
    /// answer's boat is inside the 90-minute horizon. `banded`: the table gave
    /// the rider's way a band. `answered`: the points with a kept answer.
    /// Flow: docs/flows/time-to-terminal.md#ask-for-a-more-exact-time
    static func asksHere(
        table: TravelTable?, terminal: String, fix: HereFix, near: Bool, banded: Bool, answered: some Collection<PointE6>
    ) -> Bool {
        guard near, banded, sharp(fix), (fix.speedMps ?? 0) <= ExactConstants.movingAboveMps, listed(table, terminal) != nil else {
            return false
        }
        let nearest = nearestPoint(table: table, terminal: terminal, fix: fix, points: answered)
        return nearest.map { $0.meters > ExactConstants.askBeyondMeters } ?? true
    }

    /// The table's `band` narrowed by the router's answer for a point near the
    /// fix, or nil where the answer doesn't count. It never makes the estimate
    /// longer, and `reach`, the only bound that says a boat can't be made,
    /// stays the table's.
    /// Flow: docs/flows/time-to-terminal.md#narrow-the-estimate
    static func exactBand(
        table: TravelTable?, terminal: String, mode: TravelMode, fix: HereFix, point: PointE6, routed: RoutedPaths?, band: PaceBand
    ) -> PaceBand? {
        guard let t = listed(table, terminal), let routed, sharp(fix), routed.slowest.meters <= RoutedConstants.longestMeters(mode)
        else { return nil }
        let d = apart(t, fix, point)
        guard d <= ExactConstants.usedWithinMeters else { return nil }
        let extra = Int(Travel.ceilDiv(3 * (d + Int64(fix.accuracyMeters.rounded(.up))), 2))
        let m = exactMinutes(t, mode, routed, extraMeters: extra)
        // The two disagree: the point may be on the other shore.
        guard m.hi >= band.loMinutes else { return nil }
        var out = band
        out.hiMinutes = min(band.hiMinutes, m.hi)
        out.loMinutes = min(out.hiMinutes, max(band.loMinutes, m.lo))
        out.floorMinutes = min(out.hiMinutes, max(band.floorMinutes, m.floor))
        out.exact = true
        return out
    }

    /// The router's bounds with the terminal's allowances and the age pad.
    private static func exactMinutes(
        _ t: TravelTerminal, _ mode: TravelMode, _ routed: RoutedPaths, extraMeters: Int
    ) -> (lo: Int, hi: Int, floor: Int) {
        func up(_ a: Int, _ b: Int) -> Int { Int(Travel.ceilDiv(Int64(a), Int64(b))) }
        let extraSeconds = up(extraMeters, 4)
        let pad = TravelConstants.layer(mode).agePadMinutes
        let ridden = max(0, routed.quickest.seconds - extraSeconds) * 7 / 600
        let slow = routed.slowest, s = slow.seconds + extraSeconds
        switch mode {
        case .walk:
            let lo = max(0, routed.quickest.meters - extraMeters) / 100
            let added = pad + t.crossingDelayMinutes
            return (lo, up((slow.meters + extraMeters) * 3, 200) + added, lo + added)
        case .bike:
            let boarding = t.bikeBoardingMinutes ?? 0
            let added = boarding + pad + t.crossingDelayMinutes
            return (ridden + boarding, up(s * 12, 600) + added, ridden + added)
        case .drive:
            let added = t.parkAndWalkMinutes + pad + t.approachDelayMinutes
            let freeway = slow.meters * 36 >= RoutedConstants.freewayKmh * 10 * slow.seconds
            let driven = freeway ? up(s, 30) : up(s * (7200 + 4 * min(max(s - 600, 0), 600)), 360_000)
            return (ridden + t.dropOffMinutes, driven + added, ridden + added)
        }
    }
}
