import Foundation

// Travel time from where you are (docs/domain/travel-time.md): the bundled
// travel table, the pure lookup fix → band, the band labels and the hold.
// Pinned by service/fixtures/travel/cases.json and the `here-*` scenarios.
//
// Everything location-derived lives in process memory only. The fix, band and
// hold types print as `Fix(redacted)`, `Band(redacted)` and `Hold(redacted)`
// (string interpolation, `print`, `dump`, `Mirror`, `String(reflecting:)`),
// so none of them can reach a log, an error message or a crash report.

/// The ways of getting there the travel table knows. Bike reads the table's
/// optional bike layer (travel-time.md "Bike"); a terminal without one is
/// `noTable` for bike.
public enum TravelMode: String, Codable, Hashable, Sendable, CaseIterable {
    case walk, drive, bike

    /// `walk`, `drive` and `bike`; nil for `transit` and `other` (no table).
    public init?(_ mode: AccessMode) {
        switch mode {
        case .walk: self = .walk
        case .drive: self = .drive
        case .bike: self = .bike
        case .transit, .other: return nil
        }
    }

    /// The noun after the minutes: `14 min walk`, `18 min drive`, `9 min
    /// bike ride` (open question B6).
    public var word: String { noun("en") }

    /// The noun in `lang` (`mode.walk`, …).
    public func noun(_ lang: String) -> String { L10n.tr(lang, "mode.\(rawValue)") }
}

/// The pinned tuning (`travel/cases.json` `constants`).
public enum TravelConstants {
    public struct Layer: Sendable {
        /// A band is usable while `now − observedAt ≤ maxAge` (inclusive).
        public var maxAgeSeconds: Int
        /// `hi` assumes the rider moved away for the whole `maxAge`.
        public var agePadMinutes: Int
        /// A fix up to this far ahead of now counts as now.
        public var futureToleranceSeconds: Int
        /// Walk and bike: a fix moving faster than this is from something faster.
        public var movingAboveMps: Double?
        /// `r = ⌈2 × accuracy⌉` above this is `rough`.
        public var maxRadiusMeters: Int
        /// `hiC − loC` above this (table units) is `barrier`.
        public var maxSpread: Int
        /// Added to `hiC` when the fix's own cell has no network.
        public var noNetPad: Int
    }

    public static let walk = Layer(
        maxAgeSeconds: 120, agePadMinutes: 3, futureToleranceSeconds: 5, movingAboveMps: 3.0, maxRadiusMeters: 300, maxSpread: 40,
        noNetPad: 4)
    public static let drive = Layer(
        maxAgeSeconds: 90, agePadMinutes: 3, futureToleranceSeconds: 5, movingAboveMps: nil, maxRadiusMeters: 1500, maxSpread: 45,
        noNetPad: 2)

    public static let bike = Layer(
        maxAgeSeconds: 90, agePadMinutes: 3, futureToleranceSeconds: 5, movingAboveMps: 12.0, maxRadiusMeters: 600, maxSpread: 30,
        noNetPad: 2)
    /// Bike's straight-line reach: 30 km/h, 500 m a minute.
    public static let bikeCrowMetresPerMinute = 500

    public static func layer(_ mode: TravelMode) -> Layer {
        switch mode {
        case .walk: walk
        case .drive: drive
        case .bike: bike
        }
    }

    /// `confident`: accuracy ≤ 30 m, or an agreeing previous band at least
    /// 20 s older whose reach is within 2 min; both near a barrier.
    public static let preciseAccuracyMeters = 30.0
    public static let agreeOlderSeconds = 20
    public static let agreeReachMinutes = 2
    public static let barrierCrowMeters = 1000
    public static let barrierReachFactor = 3

    /// A from-here basis applies only while the typed answer's boat leaves
    /// within this.
    public static let hereHorizonMinutes = 90
    /// A `show` this long after the held band's fix releases the hold.
    public static let holdKeepMinutes = 15
    /// The day's last boat needs the reach to miss it by more than this
    /// before it says `Can't …`.
    public static let lastBoatSlackMinutes = 5

    /// `© OpenStreetMap contributors`, linked, wherever a band label shows.
    public static let attributionText = "© OpenStreetMap contributors"
    public static let attributionUrl = "https://www.openstreetmap.org/copyright"
    public static let attributionSpoken = "Copyright OpenStreetMap contributors"
}

// MARK: The table

/// The bundled travel table (`sfbay-travel.deflate`: raw DEFLATE of this
/// JSON). Readers refuse an unknown `apiVersion`: the lookup says `noTable`.
public struct TravelTable: Decodable, Sendable {
    public static let supportedApiVersion = 1

    public var apiVersion: Int
    public var region: String
    public var version: String
    public var synthetic: Bool
    public var attribution: String
    public var attributionUrl: String
    public var terminals: [String: TravelTerminal]

    /// The table from its JSON; nil when it can't be read.
    public static func decode(json: Data) -> Self? { try? JSONDecoder().decode(Self.self, from: json) }

    /// The table from the shipped raw-DEFLATE file; nil when it can't be read.
    public static func decode(deflated: Data) -> Self? {
        guard let raw = try? (deflated as NSData).decompressed(using: .zlib) as Data else { return nil }
        return decode(json: raw)
    }
}

/// One terminal's walk, drive and (optional) bike layers and its buffers (minutes).
public struct TravelTerminal: Decodable, Sendable {
    /// Microdegrees per kilometre `[lat, lon]`, rounded up by the pipeline.
    public var e6PerKm: [Int]
    public var dropOffMinutes: Int
    public var parkAndWalkMinutes: Int
    public var approachDelayMinutes: Int
    public var crossingDelayMinutes: Int
    /// The terminal's boarding-line windows (travel-time.md "Driver
    /// defaults"), which give the line note; empty when the table gives none.
    public var line: [LineWindow]
    public var walk: TravelLayer
    public var drive: TravelLayer
    /// Dismount and wheel the bike to the bike line (travel-time.md "Bike",
    /// B1); present exactly when `bike` is.
    public var bikeBoardingMinutes: Int?
    /// The optional bike layer (minutes); nil in a table built before bike.
    public var bike: TravelLayer?

    enum CodingKeys: String, CodingKey {
        case e6PerKm, dropOffMinutes, parkAndWalkMinutes, approachDelayMinutes, crossingDelayMinutes, line, walk, drive
        case bikeBoardingMinutes, bike
    }

    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        e6PerKm = try c.decode([Int].self, forKey: .e6PerKm)
        dropOffMinutes = try c.decode(Int.self, forKey: .dropOffMinutes)
        parkAndWalkMinutes = try c.decode(Int.self, forKey: .parkAndWalkMinutes)
        approachDelayMinutes = try c.decode(Int.self, forKey: .approachDelayMinutes)
        crossingDelayMinutes = try c.decode(Int.self, forKey: .crossingDelayMinutes)
        line = try c.decodeIfPresent([LineWindow].self, forKey: .line) ?? []
        walk = try c.decode(TravelLayer.self, forKey: .walk)
        drive = try c.decode(TravelLayer.self, forKey: .drive)
        bikeBoardingMinutes = try c.decodeIfPresent(Int.self, forKey: .bikeBoardingMinutes)
        bike = try c.decodeIfPresent(TravelLayer.self, forKey: .bike)
        guard e6PerKm.count == 2, e6PerKm.allSatisfy({ $0 > 0 }) else {
            throw DecodingError.dataCorruptedError(forKey: .e6PerKm, in: c, debugDescription: "e6PerKm")
        }
        // The bike layer comes with its boarding minutes or not at all, and in minutes.
        guard (bike == nil) == (bikeBoardingMinutes == nil), (bikeBoardingMinutes ?? 0) >= 0, bike.map({ $0.unit == 1 }) ?? true
        else { throw DecodingError.dataCorruptedError(forKey: .bike, in: c, debugDescription: "bike layer") }
    }

    /// The layer for `mode`; nil for bike in a table built before bike.
    public func layer(_ mode: TravelMode) -> TravelLayer? {
        switch mode {
        case .walk: walk
        case .drive: drive
        case .bike: bike
        }
    }
}

/// A grid of `rows × cols` cells, row 0 the southernmost and col 0 the
/// westernmost, each covering `[origin + i·step, origin + (i+1)·step)`.
/// `lo` and `hi` hold one byte per cell (index `row × cols + col`): walk in
/// units of 50 m, drive and bike in minutes; 254 is no estimate, 255 no network.
public struct TravelLayer: Decodable, Sendable {
    public static let noEstimate: UInt8 = 254
    public static let noNetwork: UInt8 = 255

    public var pointsE6: [[Int]]
    public var originE6: [Int]
    public var stepE6: [Int]
    public var rows: Int
    public var cols: Int
    public var unit: Int
    public var lo: [UInt8]
    public var hi: [UInt8]

    enum CodingKeys: String, CodingKey { case pointsE6, originE6, stepE6, rows, cols, unit, lo, hi }

    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        pointsE6 = try c.decode([[Int]].self, forKey: .pointsE6)
        originE6 = try c.decode([Int].self, forKey: .originE6)
        stepE6 = try c.decode([Int].self, forKey: .stepE6)
        rows = try c.decode(Int.self, forKey: .rows)
        cols = try c.decode(Int.self, forKey: .cols)
        unit = try c.decode(Int.self, forKey: .unit)
        func bytes(_ key: CodingKeys) throws -> [UInt8] {
            guard let data = Data(base64Encoded: try c.decode(String.self, forKey: key)) else {
                throw DecodingError.dataCorruptedError(forKey: key, in: c, debugDescription: "base64")
            }
            return [UInt8](data)
        }
        lo = try bytes(.lo)
        hi = try bytes(.hi)
        guard rows > 0, cols > 0, lo.count == rows * cols, hi.count == rows * cols, originE6.count == 2, stepE6.count == 2,
            stepE6.allSatisfy({ $0 > 0 }), !pointsE6.isEmpty, pointsE6.allSatisfy({ $0.count == 2 })
        else { throw DecodingError.dataCorruptedError(forKey: .lo, in: c, debugDescription: "layer shape") }
    }

    /// `lo` and `hi` as rows of `cols` bytes, row 0 first.
    public var loRows: [[Int]] { grid(lo) }
    public var hiRows: [[Int]] { grid(hi) }
    private func grid(_ b: [UInt8]) -> [[Int]] { (0..<rows).map { r in (0..<cols).map { Int(b[r * cols + $0]) } } }
}

// MARK: Fix and band

/// One position from the OS, already in plain numbers (the platform adapter
/// converts degrees with `⌊deg × 1e6 + 0.5⌋` and stamps `observedAt` through
/// the clock provider). Redacted when printed.
public struct HereFix: Hashable, Sendable {
    public var latE6: Int
    public var lonE6: Int
    public var accuracyMeters: Double
    /// Nil when unknown.
    public var speedMps: Double?
    public var observedAt: Date
    /// A debug-only injected fix (`Demo location`).
    public var injected: Bool

    public init(latE6: Int, lonE6: Int, accuracyMeters: Double, speedMps: Double?, observedAt: Date, injected: Bool) {
        self.latE6 = latE6; self.lonE6 = lonE6; self.accuracyMeters = accuracyMeters; self.speedMps = speedMps
        self.observedAt = observedAt; self.injected = injected
    }
}

/// Minutes from where the rider was at `observedAt` to the terminal: `lo`–`hi`
/// for the label, `hi` for the leave-by, and `reach`, the running lower bound
/// counted from the fix, the only thing that can say `Can't …`. Redacted when
/// printed.
public struct TravelBand: Hashable, Sendable {
    public var loMinutes: Int
    public var hiMinutes: Int
    public var reachMinutes: Int
    public var observedAt: Date
    public var confident: Bool

    public init(loMinutes: Int, hiMinutes: Int, reachMinutes: Int, observedAt: Date, confident: Bool) {
        self.loMinutes = loMinutes; self.hiMinutes = hiMinutes; self.reachMinutes = reachMinutes
        self.observedAt = observedAt; self.confident = confident
    }

    /// Usable while `now − observedAt ≤ maxAge(mode)` (inclusive, to the millisecond).
    public func usable(_ mode: TravelMode, now: Date) -> Bool {
        WBTime.millis(now) - WBTime.millis(observedAt) <= Int64(TravelConstants.layer(mode).maxAgeSeconds) * 1000
    }

    /// The first instant it isn't usable: `observedAt + maxAge + 1 ms`.
    public func expiry(_ mode: TravelMode) -> Date {
        observedAt.addingTimeInterval(Double(TravelConstants.layer(mode).maxAgeSeconds) + 0.001)
    }
}

/// `demo.table`: a synthetic table; `demo.location`: an injected fix. Each
/// gets its visible marker (invariant 6).
public struct TravelDemo: Hashable, Sendable {
    public var table: Bool
    public var location: Bool
    public init(table: Bool, location: Bool) { self.table = table; self.location = location }
    public static let none = Self(table: false, location: false)
}

/// Why there's no band. `noFix`, `denied` and `approximate` come from the
/// platform; the rest from the lookup, checked in the order listed.
public enum TravelOffReason: String, Codable, Hashable, Sendable {
    case notEstimated, noTable, future, stale, moving, rough, outOfArea, noRoute, noNetwork, barrier
    case noFix, denied, approximate

    /// An attempt that ran and gave nothing usable: near departure the footnote
    /// then says `no estimate from here`. `denied`, `approximate` and
    /// `notEstimated` (bike, transit, other) say nothing, as with location
    /// off (travel-time.md "The footnote", item 2; "Off and fallbacks").
    public var saysNoEstimate: Bool { self != .denied && self != .approximate && self != .notEstimated }
}

/// What a lookup gave.
public enum TravelLookup: Hashable, Sendable {
    case off(TravelOffReason)
    case band(TravelBand, demo: TravelDemo)

    public var band: TravelBand? {
        if case .band(let b, _) = self { return b }
        return nil
    }
    public var offReason: TravelOffReason? {
        if case .off(let r) = self { return r }
        return nil
    }
}

// MARK: The hold

/// What a hold belongs to: the route's from-terminal, the mode and today's
/// typed minutes `T`. A hold with any other key counts as none.
public struct HereHoldKey: Hashable, Sendable {
    public var terminal: String
    public var mode: TravelMode
    public var typedMinutes: Int
    public init(terminal: String, mode: TravelMode, typedMinutes: Int) {
        self.terminal = terminal; self.mode = mode; self.typedMinutes = typedMinutes
    }
}

/// The basis the answer keeps while near departure (never below `T`, and
/// within a visit only rising), and the band that gave it. Process memory
/// only; never stored or restored. Redacted when printed.
public struct HereHold: Hashable, Sendable {
    public var key: HereHoldKey
    public var basisMinutes: Int
    public var band: TravelBand
    public init(key: HereHoldKey, basisMinutes: Int, band: TravelBand) {
        self.key = key; self.basisMinutes = basisMinutes; self.band = band
    }
}

/// One of `Here.ways`: a way, the minutes a tap on it would start from, and
/// its band's fix time. In memory only, redacted when printed.
public struct OtherWay: Hashable, Sendable, LocationRedacted {
    public static let redactedName = "OtherWay"
    public var mode: TravelMode
    public var minutes: Int
    public var observedAt: Date

    public init(mode: TravelMode, minutes: Int, observedAt: Date) {
        self.mode = mode; self.minutes = minutes; self.observedAt = observedAt
    }

    /// Usable while `now − observedAt ≤ maxAge(mode)`, as a band.
    public func usable(now: Date) -> Bool {
        WBTime.millis(now) - WBTime.millis(observedAt) <= Int64(TravelConstants.layer(mode).maxAgeSeconds) * 1000
    }

    /// The first instant it isn't usable: `observedAt + maxAge + 1 ms`.
    public var expiry: Date { observedAt.addingTimeInterval(Double(TravelConstants.layer(mode).maxAgeSeconds) + 0.001) }
}

/// The in-memory location state the answer takes (`here`; nil means every
/// rule is today's). Redacted when printed.
public struct Here: Hashable, Sendable {
    public enum Status: String, Codable, Hashable, Sendable { case pending, off, band }

    public var mode: TravelMode
    public var status: Status
    public var offReason: TravelOffReason?
    /// To the route's from-terminal.
    public var band: TravelBand?
    /// To the route's other terminal (the other-end rule).
    public var other: TravelBand?
    public var held: HereHold?
    public var demo: TravelDemo
    /// The rider's other estimated ways from the same fix to the from-terminal
    /// (leave-time.md "A boat still in port"): for each way other than `mode`
    /// with a usable band, the minutes a tap on it would start from (the paced
    /// upper bound, parking included for a drive). Empty: no other way is named.
    public var ways: [OtherWay]

    public init(
        mode: TravelMode, status: Status, offReason: TravelOffReason? = nil, band: TravelBand? = nil, other: TravelBand? = nil,
        held: HereHold? = nil, demo: TravelDemo = .none, ways: [OtherWay] = []
    ) {
        self.mode = mode; self.status = status; self.offReason = offReason; self.band = band; self.other = other
        self.held = held; self.demo = demo; self.ways = ways
    }

    /// The current band while it is usable at `now`.
    public func usableBand(now: Date) -> TravelBand? { band.flatMap { $0.usable(mode, now: now) ? $0 : nil } }

    /// Off for `denied`, `approximate` or `notEstimated`: the switch-off case
    /// ("Off and fallbacks"), so the answer is the typed one and a hold counts
    /// as none.
    public var notInUse: Bool { status == .off && offReason.map { !$0.saysNoEstimate } == true }

    /// The location state a pair's answer takes, where `applies` is
    /// `BoardBuilder.locationApplies(from, to)`. Unchanged when it applies,
    /// with the switch off (nil) or off for a reason that says nothing.
    /// Otherwise the pair has no table to its gates: off for `noTable`, with
    /// no band, other end or hold, so near departure it reads `no estimate
    /// from here` like any terminal without a table, and a band to another
    /// operator's gates is never used. Pinned by `operators/cases.json`
    /// `pairHere`.
    public static func forPair(_ here: Self?, applies: Bool) -> Self? {
        guard !applies, let here, !here.notInUse else { return here }
        return Self(mode: here.mode, status: .off, offReason: .noTable, demo: here.demo)
    }
}

// MARK: Redaction

extension HereFix: CustomStringConvertible, CustomDebugStringConvertible, CustomReflectable {
    public var description: String { "Fix(redacted)" }
    public var debugDescription: String { description }
    public var customMirror: Mirror { Mirror(self, children: [], displayStyle: .struct) }
}

extension TravelBand: CustomStringConvertible, CustomDebugStringConvertible, CustomReflectable {
    public var description: String { "Band(redacted)" }
    public var debugDescription: String { description }
    public var customMirror: Mirror { Mirror(self, children: [], displayStyle: .struct) }
}

extension HereHold: CustomStringConvertible, CustomDebugStringConvertible, CustomReflectable {
    public var description: String { "Hold(redacted)" }
    public var debugDescription: String { description }
    public var customMirror: Mirror { Mirror(self, children: [], displayStyle: .struct) }
}

extension Here: CustomStringConvertible, CustomDebugStringConvertible, CustomReflectable {
    public var description: String { "Here(redacted)" }
    public var debugDescription: String { description }
    public var customMirror: Mirror { Mirror(self, children: [], displayStyle: .struct) }
}

extension TravelLookup: CustomStringConvertible, CustomDebugStringConvertible, CustomReflectable {
    public var description: String {
        switch self {
        case .off(let r): "off(\(r.rawValue))"
        case .band: "Band(redacted)"
        }
    }
    public var debugDescription: String { description }
    public var customMirror: Mirror { Mirror(self, children: [], displayStyle: .enum) }
}

// MARK: Lookup, labels, hold

public enum Travel {
    /// Mathematical floor division (Swift's `/` truncates toward zero).
    static func floorDiv(_ a: Int64, _ b: Int64) -> Int64 { (a - ((a % b) + b) % b) / b }
    static func ceilDiv(_ a: Int64, _ b: Int64) -> Int64 { -floorDiv(-a, b) }

    /// The exact integer square root: `s² ≤ x < (s+1)²`, whatever `sqrt` does.
    static func isqrt(_ x: Int64) -> Int64 {
        guard x > 0 else { return 0 }
        var s = Int64(Double(x).squareRoot())
        while s * s > x { s -= 1 }
        while (s + 1) * (s + 1) <= x { s += 1 }
        return s
    }

    /// `planLine(table, terminal, timeZone)`: a plan's `line` for a board from
    /// `terminal` (travel-time.md "Driver defaults"; pinned by travel `line`):
    /// the table's windows for it, in the board's zone. Nil without a table,
    /// for a format this reader doesn't know, and for a terminal with no
    /// boarding-line window.
    public static func planLine(table: TravelTable?, terminal: String, timeZone: String) -> PlanLine? {
        guard let table, table.apiVersion == TravelTable.supportedApiVersion, let t = table.terminals[terminal], !t.line.isEmpty
        else { return nil }
        return PlanLine(timeZone: timeZone, windows: t.line)
    }

    /// `travelBand(table, terminal, mode, fix, now, parking, previous)`: the
    /// integer rule of travel-time.md "Lookup: fix → band". `parking` is the
    /// rider's parking minutes for drive (nil: the table's park-and-walk);
    /// `previous` the last usable band for this terminal and mode (only
    /// `confident` uses it). Off reasons are checked in the order
    /// notEstimated, noTable, future, stale, moving, rough, outOfArea, noRoute,
    /// noNetwork, barrier.
    public static func band(
        table: TravelTable?, terminal: String, mode: AccessMode, fix: HereFix, now: Date, parking: Int?, previous: TravelBand?
    ) -> TravelLookup {
        guard let m = TravelMode(mode) else { return .off(.notEstimated) }
        // A table built before bike has no bike layer: no table for bike, never a walk or drive figure.
        guard let table, table.apiVersion == TravelTable.supportedApiVersion, let t = table.terminals[terminal],
            let layer = t.layer(m)
        else { return .off(.noTable) }
        let k = TravelConstants.layer(m)
        let nowMs = WBTime.millis(now)
        if WBTime.millis(fix.observedAt) > nowMs + Int64(k.futureToleranceSeconds) * 1000 { return .off(.future) }
        let obs = min(fix.observedAt, now)
        let obsMs = WBTime.millis(obs)
        if nowMs - obsMs > Int64(k.maxAgeSeconds) * 1000 { return .off(.stale) }
        if let limit = k.movingAboveMps, let v = fix.speedMps, v > limit { return .off(.moving) }
        guard fix.accuracyMeters.isFinite, fix.accuracyMeters > 0 else { return .off(.noFix) }
        let twice = (2 * fix.accuracyMeters).rounded(.up)
        if twice > Double(k.maxRadiusMeters) { return .off(.rough) }
        let r = Int64(twice)

        let lat = Int64(fix.latE6), lon = Int64(fix.lonE6)
        // Coordinates outside the earth can't be in any grid (and can't overflow below).
        guard abs(lat) <= 90_000_000, abs(lon) <= 180_000_000 else { return .off(.outOfArea) }
        let kmLat = Int64(t.e6PerKm[0]), kmLon = Int64(t.e6PerKm[1])
        let dLat = ceilDiv(r * kmLat, 1000), dLon = ceilDiv(r * kmLon, 1000)
        let oLat = Int64(layer.originE6[0]), oLon = Int64(layer.originE6[1])
        let sLat = Int64(layer.stepE6[0]), sLon = Int64(layer.stepE6[1])
        let row0 = floorDiv(lat - dLat - oLat, sLat), row1 = floorDiv(lat + dLat - oLat, sLat)
        let col0 = floorDiv(lon - dLon - oLon, sLon), col1 = floorDiv(lon + dLon - oLon, sLon)
        if row0 < 0 || col0 < 0 || row1 >= Int64(layer.rows) || col1 >= Int64(layer.cols) { return .off(.outOfArea) }

        var loC = Int64.max, hiC = Int64.min
        var data = false
        for row in Int(row0)...Int(row1) {
            for col in Int(col0)...Int(col1) {
                let i = row * layer.cols + col
                let lo = layer.lo[i], hi = layer.hi[i]
                if lo == TravelLayer.noEstimate || hi == TravelLayer.noEstimate { return .off(.noRoute) }
                if lo == TravelLayer.noNetwork || hi == TravelLayer.noNetwork { continue }
                data = true
                loC = min(loC, Int64(lo))
                hiC = max(hiC, Int64(hi))
            }
        }
        guard data else { return .off(.noNetwork) }
        let centre = Int(floorDiv(lat - oLat, sLat)) * layer.cols + Int(floorDiv(lon - oLon, sLon))
        if layer.lo[centre] == TravelLayer.noNetwork || layer.hi[centre] == TravelLayer.noNetwork { hiC += Int64(k.noNetPad) }
        if hiC - loC > Int64(k.maxSpread) { return .off(.barrier) }

        var crowMm = Int64.max
        for p in layer.pointsE6 {
            let dyMm = floorDiv(abs(lat - Int64(p[0])) * 1_000_000, kmLat)
            let dxMm = floorDiv(abs(lon - Int64(p[1])) * 1_000_000, kmLon)
            crowMm = min(crowMm, isqrt(dxMm * dxMm + dyMm * dyMm))
        }
        let crowM = max(0, floorDiv(crowMm, 1000) - r)

        let pad = Int64(k.agePadMinutes)
        let mins = minutes(m, t, loC: loC, hiC: hiC, crowM: crowM, parking: parking, pad: pad)
        let reach = mins.reach, crowReach = mins.crowReach
        var lo = mins.lo, hi = mins.hi
        lo = max(lo, reach)
        hi = max(hi, lo)

        let precise = fix.accuracyMeters <= TravelConstants.preciseAccuracyMeters
        let agrees =
            previous.map {
                WBTime.millis($0.observedAt) <= obsMs - Int64(TravelConstants.agreeOlderSeconds) * 1000
                    && abs(Int64($0.reachMinutes) - reach) <= Int64(TravelConstants.agreeReachMinutes)
            } ?? false
        let barrierDominated =
            crowM < Int64(TravelConstants.barrierCrowMeters) && reach > Int64(TravelConstants.barrierReachFactor) * max(1, crowReach)
        let confident = barrierDominated ? (precise && agrees) : (precise || agrees)
        return .band(
            TravelBand(loMinutes: Int(lo), hiMinutes: Int(hi), reachMinutes: Int(reach), observedAt: obs, confident: confident),
            demo: TravelDemo(table: table.synthetic, location: fix.injected))
    }

    /// The band label: `11–21 min walk from here`, `14 min walk …` (equal
    /// bounds), `up to 6 min walk …` (lo 0), `… drive …`, `… bike ride …`, and with `from`
    /// (a held band's fix) `… from where you were at 4:40` (h24 `16:40`).
    /// Heard: `11 to 21 minutes' walk from here`, `14 minutes' …`, `1 minute's
    /// …`, `up to 6 minutes' …`, `… from where you were at 4:40 PM`.
    public static func label(
        loMinutes lo: Int, hiMinutes hi: Int, mode: TravelMode, from: Date?, timeZone: String, style: ClockStyle,
        lang: String = "en"
    ) -> (text: String, spoken: String) {
        let kind = lo == hi ? "exact" : lo == 0 ? "upTo" : "range"
        let bounds = ["lo": "\(lo)", "hi": "\(hi)"]
        func place(_ minutes: String, _ time: String?) -> String {
            let way = mode.noun(lang)
            guard let time else { return L10n.tr(lang, "band.fromHere", ["minutes": minutes, "mode": way]) }
            return L10n.tr(lang, "band.fromWhere", ["minutes": minutes, "mode": way, "time": time])
        }
        return (
            place(L10n.tr(lang, "band.\(kind)", bounds), from.map { WBTime.clock($0, timeZone, style) }),
            place(L10n.tr(lang, "band.spoken.\(kind)", bounds), from.map { WBTime.full($0, timeZone, style, lang: lang) })
        )
    }

    /// The held band's label: `from here` while it is the current usable
    /// band, else `from where you were at {its fix time}`.
    static func heldLabel(
        _ held: HereHold, here: Here, now: Date, timeZone: String, style: ClockStyle, lang: String = "en"
    ) -> (text: String, spoken: String) {
        let current = here.usableBand(now: now) == held.band
        return label(
            loMinutes: held.band.loMinutes, hiMinutes: held.band.hiMinutes, mode: held.key.mode,
            from: current ? nil : held.band.observedAt, timeZone: timeZone, style: style, lang: lang)
    }

    public enum HoldEvent: String, Sendable { case lookup, show }

    /// `T` when your own minutes fit the band, else `max(T, band.hi)`: never below `T`.
    public static func candidate(_ band: TravelBand, typedMinutes t: Int, ownMinutes: Bool) -> Int {
        ownMinutes && band.loMinutes <= t && t <= band.hiMinutes ? t : max(t, band.hiMinutes)
    }

    /// `holdBasis(held, band, T, ownMinutes, near, now, event)`: pure and
    /// idempotent. A hold with another key counts as none. `lookup`: near
    /// with a usable band starts a hold at the candidate, or raises one (a
    /// candidate equal to the held value renews its band, so a rider standing
    /// still keeps `from here`; a lower one never replaces it); otherwise
    /// unchanged. `show`: released once `now` is more than 15 min after the
    /// held band's fix; otherwise unchanged.
    public static func holdBasis(
        _ held: HereHold?, band: TravelBand?, key: HereHoldKey, ownMinutes: Bool, near: Bool, now: Date, event: HoldEvent
    ) -> HereHold? {
        let held = held?.key == key ? held : nil
        switch event {
        case .show:
            guard let h = held else { return nil }
            let keep = h.band.observedAt.addingTimeInterval(Double(TravelConstants.holdKeepMinutes * 60))
            return WBTime.millis(now) > WBTime.millis(keep) ? nil : h
        case .lookup:
            guard near, let band, band.usable(key.mode, now: now) else { return held }
            let c = candidate(band, typedMinutes: key.typedMinutes, ownMinutes: ownMinutes)
            if let h = held, c < h.basisMinutes { return h }
            return HereHold(key: key, basisMinutes: c, band: band)
        }
    }
}
