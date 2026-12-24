import Foundation

// Too far from here (docs/domain/travel-time.md "Too far from here"): what a
// fresh fix says when the travel table gives no estimate, and the
// answer's input when FROM is out of the way's reach. In memory only.

/// What a fresh fix says when FROM is out of the way's reach
/// (`Travel.straightFromHere`): the way (walk or bike), when the fix stops
/// counting (its observedAt + maxAge + 1 ms), and how the demo marks it.
/// In memory only, like the fix.
public struct TooFar: Hashable, Sendable {
    public var mode: TravelMode
    public var until: Date
    public var demo: TravelDemo
    public init(mode: TravelMode, until: Date, demo: TravelDemo = .none) {
        self.mode = mode; self.until = until; self.demo = demo
    }
}

extension Travel {
    /// What a fresh fix says when the table gives no estimate
    /// (travel/cases.json `straight`; travel-time.md "Too far from here").
    public struct Straight: Hashable, Sendable {
        /// The straight line at the way's fastest plausible pace, rounded down.
        public var minutes: Int
        /// Walk and bike: the fix is beyond the grid, or the table says this way can't reach FROM from near it.
        public var tooFar: Bool
        /// min(fix.observedAt, now).
        public var observedAt: Date
    }

    /// Each axis of the straight line is capped here before squaring.
    static let straightAxisCapMm: Int64 = 60_000_000
    /// A moving or rough fix that could be this far off says nothing.
    static let straightMaxRadiusMeters = 60_000.0

    /// The straight line from a fix to `terminal` in `mode`: nil for a way
    /// with no table, a terminal or layer the table lacks, and a noFix, future
    /// or stale fix. A moving or rough fix counts only when all it could cover
    /// is beyond the grid: it can't say where the rider is, but it can say
    /// they're far. `minutes` is the straight line at 6 (walk), 25 (bike) or 100
    /// (drive) km/h, rounded down. `tooFar` (walk, bike): the disk is beyond
    /// the grid, or every cell with a network in the disk grown by one cell
    /// is 254. Drive is never too far: its 254 also marks a toll-bridge route.
    /// Flow: docs/flows/time-to-terminal.md#know-when-its-too-far
    public static func straightFromHere(table: TravelTable?, terminal: String, mode: AccessMode, fix: HereFix, now: Date) -> Straight? {
        guard let m = TravelMode(mode), let table, table.apiVersion == TravelTable.supportedApiVersion,
            let t = table.terminals[terminal], let layer = t.layer(m)
        else { return nil }
        let k = TravelConstants.layer(m)
        let nowMs = WBTime.millis(now)
        if WBTime.millis(fix.observedAt) > nowMs + Int64(k.futureToleranceSeconds) * 1000 { return nil }
        let obs = min(fix.observedAt, now)
        if nowMs - WBTime.millis(obs) > Int64(k.maxAgeSeconds) * 1000 { return nil }
        guard fix.accuracyMeters.isFinite, fix.accuracyMeters > 0 else { return nil }
        let twice = (2 * fix.accuracyMeters).rounded(.up)
        // A moving fix may be as far on as it goes while it counts.
        let speed = fix.speedMps.flatMap { v in k.movingAboveMps.flatMap { v > $0 ? v : nil } }
        let radius = twice + (speed.map { ($0 * Double(k.maxAgeSeconds)).rounded(.up) } ?? 0)
        guard radius <= straightMaxRadiusMeters else { return nil }
        let loose = speed != nil || twice > Double(k.maxRadiusMeters)
        let r = Int64(radius)
        let lat = Int64(fix.latE6), lon = Int64(fix.lonE6)
        // Coordinates outside the earth are no fix (and can't overflow below).
        guard abs(lat) <= 90_000_000, abs(lon) <= 180_000_000 else { return nil }
        let kmLat = Int64(t.e6PerKm[0]), kmLon = Int64(t.e6PerKm[1])

        var crowMm = Int64.max
        for p in layer.pointsE6 {
            let dyMm = min(floorDiv(abs(lat - Int64(p[0])) * 1_000_000, kmLat), straightAxisCapMm)
            let dxMm = min(floorDiv(abs(lon - Int64(p[1])) * 1_000_000, kmLon), straightAxisCapMm)
            crowMm = min(crowMm, isqrt(dxMm * dxMm + dyMm * dyMm))
        }
        let crowM = crowMm == Int64.max ? 0 : max(0, floorDiv(crowMm, 1000) - r)
        let minutes: Int64 =
            switch m {
            case .walk: floorDiv(crowM, 100)
            case .bike: floorDiv(crowM * 3, 1250)
            case .drive: floorDiv(crowM * 3, 5000)
            }
        func out(_ tooFar: Bool) -> Straight { Straight(minutes: Int(minutes), tooFar: tooFar, observedAt: obs) }
        let dLat = ceilDiv(r * kmLat, 1000), dLon = ceilDiv(r * kmLon, 1000)
        let oLat = Int64(layer.originE6[0]), oLon = Int64(layer.originE6[1])
        let sLat = Int64(layer.stepE6[0]), sLon = Int64(layer.stepE6[1])
        let row0 = floorDiv(lat - dLat - oLat, sLat), row1 = floorDiv(lat + dLat - oLat, sLat)
        let col0 = floorDiv(lon - dLon - oLon, sLon), col1 = floorDiv(lon + dLon - oLon, sLon)
        let beyond = row1 < 0 || col1 < 0 || row0 >= Int64(layer.rows) || col0 >= Int64(layer.cols)
        if loose, !beyond { return nil }
        if m == .drive { return out(false) }
        if row0 < 0 || col0 < 0 || row1 >= Int64(layer.rows) || col1 >= Int64(layer.cols) { return out(true) }
        // The disk grown by one cell, clipped: a lone 254 beside cells with values is never too far.
        var noEstimate = false
        for row in Int(max(0, row0 - 1))...Int(min(Int64(layer.rows - 1), row1 + 1)) {
            for col in Int(max(0, col0 - 1))...Int(min(Int64(layer.cols - 1), col1 + 1)) {
                let i = row * layer.cols + col
                let lo = layer.lo[i], hi = layer.hi[i]
                if lo == TravelLayer.noEstimate || hi == TravelLayer.noEstimate {
                    noEstimate = true
                } else if lo != TravelLayer.noNetwork, hi != TravelLayer.noNetwork {
                    return out(false)
                }
            }
        }
        return out(noEstimate)
    }
}
