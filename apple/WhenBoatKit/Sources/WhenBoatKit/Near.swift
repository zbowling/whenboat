import Foundation

// Where you are (docs/domain/commute-model.md section 2, a DRAFT built on its
// recommended defaults): at a terminal, which of two terminals is nearer and
// the closest terminal across the whole travel table. Pure functions over the
// bundled table and one fix, with the injected `now`; integer arithmetic only.
// Pinned by service/fixtures/near/cases.json.
//
// Nothing here is called by the apps yet. Like every location type, the
// results print redacted and live in process memory only.

/// A location-derived value: it prints as `Name(redacted)` every way
/// (interpolation, `print`, `dump`, `Mirror`, `String(reflecting:)`), so it
/// can't reach a log, an error message or a crash report.
public protocol LocationRedacted: CustomStringConvertible, CustomDebugStringConvertible, CustomReflectable {
    static var redactedName: String { get }
}

extension LocationRedacted {
    public var description: String { "\(Self.redactedName)(redacted)" }
    public var debugDescription: String { description }
    public var customMirror: Mirror { Mirror(self, children: [], displayStyle: .struct) }
}

/// The platform's location grant. Approximate location never picks a
/// terminal, by grant and never by the reported accuracy.
public enum LocationGrant: String, Codable, Hashable, Sendable {
    case precise, approximate, denied
}

/// The pinned tuning (`near/cases.json` `constants`; all UNVERIFIED).
public enum NearConstants {
    /// A fix older than this decides nothing (`stale`).
    public static let maxAgeSeconds = 120
    /// A fix up to this far ahead of now counts as now.
    public static let futureToleranceSeconds = 5
    /// Any mode: direction is about where you are, so a moving fix decides nothing.
    public static let movingAboveMps = 3.0
    /// `r = ⌈2 × accuracy⌉` above this is `rough`.
    public static let maxRadiusMeters = 1500
    /// Added to a disc's `hiMax` when the fix's own cell has no network.
    public static let noNetPadWalkUnits = 4
    public static let noNetPadDriveMinutes = 2
    /// `atTerminal`: accuracy at most 30 m, and within 100 m of a gate.
    public static let atTerminalMaxAccuracyMeters = 30.0
    public static let atTerminalWithinMeters = 100
    /// The drive step: `1.5 × hiMax + 3 min` below the other end's `hiMin`.
    public static let driveFactorNumerator = 3
    public static let driveFactorDenominator = 2
    public static let drivePlusMinutes = 3
    /// The one-sided bridge step.
    public static let bridgeMaxAccuracyMeters = 150.0
    public static let bridgeMaxDriveMinutes = 30
    /// The line step: the other end at least twice as far, within 20 km.
    public static let lineRatio = 2
    public static let lineCapMeters = 20_000
    public static let walkUnitMeters = 50
    /// `ambiguous` lists at most this many candidates.
    public static let candidatesMax = 3
    /// The FROM picker's `Near you` rows, at most (`nearYou`).
    public static let nearYouMax = 4
    /// `nearYou` lists a terminal beyond the located ones only when its
    /// quickest way there (walk or drive) is at most this many minutes.
    public static let nearYouReachMinutes = 30
    /// `nearHold`: a show this long after the last confirming fix drops the
    /// terminal; a second fix counts once it is this much later than the first.
    public static let holdKeepMinutes = 15
    public static let holdConfirmSeconds = 20
}

/// The step that decided.
public enum NearVia: String, Codable, Hashable, Sendable {
    case at, walk, drive, bridge, line
}

/// Why nothing was decided, in the order the rules check.
public enum NearOff: String, Codable, Hashable, Sendable {
    case noTable, denied, approximate, noFix, future, stale, moving
    case atOther, rough, outOfArea, onWater, walkTie, lineClose, far, ambiguous

    /// A fix that says nothing about where the rider is: `nearHold` ignores it.
    public var saysNothing: Bool {
        switch self {
        case .noFix, .future, .stale, .moving, .rough, .approximate, .denied, .noTable: true
        case .atOther, .outOfArea, .onWater, .walkTie, .lineClose, .far, .ambiguous: false
        }
    }
}

/// `nearerEnd`'s answer for a pair of terminals.
public struct NearerEnd: Hashable, Sendable, LocationRedacted {
    public static let redactedName = "NearerEnd"
    public var end: String?
    public var via: NearVia?
    public var off: NearOff?
    /// The fix is inside both ends' walk grids.
    public var close: Bool
    /// Accuracy at most 30 m.
    public var precise: Bool
    public var demo: TravelDemo

    public init(end: String?, via: NearVia?, off: NearOff?, close: Bool, precise: Bool, demo: TravelDemo) {
        self.end = end; self.via = via; self.off = off; self.close = close; self.precise = precise; self.demo = demo
    }
}

/// `nearestTerminal`'s answer across every tabled terminal.
public struct Nearest: Hashable, Sendable, LocationRedacted {
    public static let redactedName = "Nearest"
    public var terminal: String?
    /// The terminal alone, or, when `ambiguous`, the unbeaten terminals, the
    /// quickest to reach first, at most three.
    public var candidates: [String]
    public var via: NearVia?
    public var off: NearOff?
    /// The fix is inside the walk grids of two or more terminals.
    public var close: Bool
    public var precise: Bool
    /// `min(fix.observedAt, now)`; nil for the gates before it is known.
    public var observedAt: Date?
    public var demo: TravelDemo

    public init(
        terminal: String?, candidates: [String], via: NearVia?, off: NearOff?, close: Bool, precise: Bool, observedAt: Date?,
        demo: TravelDemo
    ) {
        self.terminal = terminal; self.candidates = candidates; self.via = via; self.off = off; self.close = close
        self.precise = precise; self.observedAt = observedAt; self.demo = demo
    }
}

// MARK: Geometry

/// A terminal of the table: its slug and every entry for it. A key
/// `slug@source` is another operator's gates at the terminal `slug`
/// (travel-time.md), never a terminal of its own, so no result names it.
struct NearTerminal {
    let id: String
    let entries: [TravelTerminal]

    /// The table's terminals, in code-unit order of their slugs.
    static func all(_ table: TravelTable) -> [Self] {
        var bySlug: [String: [TravelTerminal]] = [:]
        for key in table.terminals.keys.sorted(by: { $0.utf16.lexicographicallyPrecedes($1.utf16) }) {
            let slug = String(key.prefix { $0 != "@" })
            guard !slug.isEmpty, let t = table.terminals[key] else { continue }
            bySlug[slug, default: []].append(t)
        }
        return bySlug.sorted { $0.key.utf16.lexicographicallyPrecedes($1.key.utf16) }.map { Self(id: $0.key, entries: $0.value) }
    }
}

/// One fix against one table: the shared integer geometry.
struct NearGeometry {
    /// What a terminal's disc gives for one mode.
    enum Disc: Equatable {
        case value(loMin: Int, hiMin: Int, hiMax: Int)
        /// The fix's own cell is 254 (no estimate).
        case own254
        case none

        /// A terminal's disc across its entries: a value when any entry has
        /// one, from the entries that have one (an entry with none is
        /// skipped, as a 254 cell inside one disc is): the least `loMin` and
        /// `hiMin`, and the least `hiMax` (the quickest gate's worst case
        /// bounds the terminal's). `own254` only when every entry is. One
        /// entry is unchanged.
        static func merged(_ discs: [Self]) -> Self {
            if discs.allSatisfy({ $0 == .own254 }) { return .own254 }
            var value: (loMin: Int, hiMin: Int, hiMax: Int)?
            for case .value(let lo, let hiMin, let hiMax) in discs {
                let v = value ?? (lo, hiMin, hiMax)
                value = (min(v.loMin, lo), min(v.hiMin, hiMin), min(v.hiMax, hiMax))
            }
            guard let value else { return .none }
            return .value(loMin: value.loMin, hiMin: value.hiMin, hiMax: value.hiMax)
        }

        var hiMax: Int? {
            if case .value(_, _, let hiMax) = self { return hiMax }
            return nil
        }
        var hiMin: Int? {
            if case .value(_, let hiMin, _) = self { return hiMin }
            return nil
        }
        var loMin: Int? {
            if case .value(let loMin, _, _) = self { return loMin }
            return nil
        }
    }

    /// Beyond this a straight line is reported as its longer side, never
    /// squared: the sum of two squares stays inside 64 bits.
    static let squareLimitMm: Int64 = 2_000_000_000

    let table: TravelTable
    /// The table's terminals, by slug in code-unit order.
    let terminals: [NearTerminal]
    let lat: Int64
    let lon: Int64
    let r: Int64
    let accuracyMeters: Double
    /// Coordinates outside the earth are in no grid.
    let onEarth: Bool

    /// `terminals`: `NearTerminal.all(table)`, when the caller already has it.
    init(table: TravelTable, fix: HereFix, terminals: [NearTerminal]? = nil) {
        self.table = table
        self.terminals = terminals ?? NearTerminal.all(table)
        lat = Int64(fix.latE6)
        lon = Int64(fix.lonE6)
        accuracyMeters = fix.accuracyMeters
        r = Int64(min((2 * fix.accuracyMeters).rounded(.up), 1_000_000_000))
        onEarth = abs(fix.latE6) <= 90_000_000 && abs(fix.lonE6) <= 180_000_000
    }

    var precise: Bool { accuracyMeters <= TravelConstants.preciseAccuracyMeters }

    /// The fix's own cell, when the layer's grid holds it.
    func cell(_ layer: TravelLayer) -> Int? {
        guard onEarth else { return nil }
        let row = Travel.floorDiv(lat - Int64(layer.originE6[0]), Int64(layer.stepE6[0]))
        let col = Travel.floorDiv(lon - Int64(layer.originE6[1]), Int64(layer.stepE6[1]))
        guard row >= 0, col >= 0, row < Int64(layer.rows), col < Int64(layer.cols) else { return nil }
        return Int(row) * layer.cols + Int(col)
    }

    func inside(_ layer: TravelLayer) -> Bool { cell(layer) != nil }

    /// Any of the terminal's entries' layers holds the fix.
    /// Direction reads the walk and drive layers only, never a bike layer (near `tables.directionWithBike`).
    func inside(_ t: NearTerminal, _ mode: TravelMode) -> Bool {
        guard mode != .bike else { return false }
        return t.entries.contains { inside(mode == .drive ? $0.drive : $0.walk) }
    }

    static func special(_ layer: TravelLayer, _ i: Int, _ byte: UInt8) -> Bool { layer.lo[i] == byte || layer.hi[i] == byte }

    /// The straight line to the nearest walk point of any of the terminal's
    /// entries, in millimetres, as `travelBand` measures it.
    func crowMm(_ t: NearTerminal, skipBeyond: Int64? = nil) -> Int64? {
        t.entries.compactMap { crowMm($0, skipBeyond: skipBeyond) }.min()
    }

    /// The straight line to each of the entry's walk points, in
    /// millimetres, as `travelBand` measures it. `skipBeyond`: a point whose
    /// north or east distance reaches it is left out before squaring.
    func crowMm(_ t: TravelTerminal, skipBeyond: Int64? = nil) -> Int64? {
        guard onEarth else { return nil }
        let kmLat = Int64(t.e6PerKm[0])
        let kmLon = Int64(t.e6PerKm[1])
        var best: Int64?
        for p in t.walk.pointsE6 {
            let dyMm = Travel.floorDiv(abs(lat - Int64(p[0])) * 1_000_000, kmLat)
            let dxMm = Travel.floorDiv(abs(lon - Int64(p[1])) * 1_000_000, kmLon)
            if let skipBeyond, dyMm >= skipBeyond || dxMm >= skipBeyond { continue }
            let crow =
                dyMm > Self.squareLimitMm || dxMm > Self.squareLimitMm ? max(dyMm, dxMm) : Travel.isqrt(dxMm * dxMm + dyMm * dyMm)
            best = min(best ?? crow, crow)
        }
        return best
    }

    /// `⌈crowMm / 1000⌉`, or more than any cap when there is no line.
    func crowCeilMeters(_ t: NearTerminal) -> Int64 { crowMm(t).map { Travel.ceilDiv($0, 1000) } ?? Int64.max / 4 }
    func crowFloorMeters(_ t: NearTerminal) -> Int64 { crowMm(t).map { Travel.floorDiv($0, 1000) } ?? Int64.max / 4 }

    /// The terminal's disc for the mode, merged across its entries.
    func disc(_ t: NearTerminal, _ mode: TravelMode) -> Disc { .merged(t.entries.map { disc($0, mode) }) }

    /// `travelBand`'s disc for one entry and mode, in raw table units.
    func disc(_ t: TravelTerminal, _ mode: TravelMode) -> Disc {
        // Direction reads the walk and drive layers only, never a bike layer (near `tables.directionWithBike`).
        guard mode != .bike else { return .none }
        let layer = mode == .drive ? t.drive : t.walk
        guard let own = cell(layer) else { return .none }
        let dLat = Travel.ceilDiv(r * Int64(t.e6PerKm[0]), 1000)
        let dLon = Travel.ceilDiv(r * Int64(t.e6PerKm[1]), 1000)
        let oLat = Int64(layer.originE6[0])
        let oLon = Int64(layer.originE6[1])
        let sLat = Int64(layer.stepE6[0])
        let sLon = Int64(layer.stepE6[1])
        let row0 = Travel.floorDiv(lat - dLat - oLat, sLat)
        let row1 = Travel.floorDiv(lat + dLat - oLat, sLat)
        let col0 = Travel.floorDiv(lon - dLon - oLon, sLon)
        let col1 = Travel.floorDiv(lon + dLon - oLon, sLon)
        if row0 < 0 || col0 < 0 || row1 >= Int64(layer.rows) || col1 >= Int64(layer.cols) { return .none }
        if Self.special(layer, own, TravelLayer.noEstimate) { return .own254 }
        var loMin = Int.max
        var hiMin = Int.max
        var hiMax = Int.min
        for row in Int(row0)...Int(row1) {
            for col in Int(col0)...Int(col1) {
                let i = row * layer.cols + col
                if Self.special(layer, i, TravelLayer.noEstimate) || Self.special(layer, i, TravelLayer.noNetwork) { continue }
                loMin = min(loMin, Int(layer.lo[i]))
                hiMin = min(hiMin, Int(layer.hi[i]))
                hiMax = max(hiMax, Int(layer.hi[i]))
            }
        }
        guard hiMax != Int.min else { return .none }
        if Self.special(layer, own, TravelLayer.noNetwork) {
            hiMax += mode == .walk ? NearConstants.noNetPadWalkUnits : NearConstants.noNetPadDriveMinutes
        }
        return .value(loMin: loMin, hiMin: hiMin, hiMax: hiMax)
    }

    /// `outOfArea` when no layer of these terminals holds the fix, `onWater`
    /// when every layer that holds it is 255 there.
    func coverOff(_ terminals: [NearTerminal]) -> NearOff? {
        var covered = false
        var land = false
        for t in terminals.flatMap(\.entries) {
            for layer in [t.walk, t.drive] {
                guard let i = cell(layer) else { continue }
                covered = true
                if !Self.special(layer, i, TravelLayer.noNetwork) { land = true }
            }
        }
        return !covered ? .outOfArea : !land ? .onWater : nil
    }

    /// `atTerminal`'s cell-free test, for a fix that passed the gates.
    func atTerminal() -> String? {
        guard accuracyMeters <= NearConstants.atTerminalMaxAccuracyMeters else { return nil }
        var best: (id: String, meters: Int64)?
        var tie = false
        for t in terminals {
            guard let crow = crowMm(t, skipBeyond: 1_000_000) else { continue }
            let m = max(0, Travel.floorDiv(crow, 1000) - r)
            guard m <= Int64(NearConstants.atTerminalWithinMeters) else { continue }
            if let b = best, m >= b.meters {
                if m == b.meters { tie = true }
                continue
            }
            best = (t.id, m)
            tie = false
        }
        return tie ? nil : best?.id
    }

    /// The pair rule after the gates and the terminal step: rough, the
    /// covering cells, then walk, drive, bridge and line.
    func pair(_ ta: NearTerminal, _ tb: NearTerminal, close: Bool) -> (end: String?, via: NearVia?, off: NearOff?) {
        let (a, b) = (ta.id, tb.id)
        if r > Int64(NearConstants.maxRadiusMeters) { return (nil, nil, .rough) }
        if let off = coverOff([ta, tb]) { return (nil, nil, off) }

        let walkA = disc(ta, .walk)
        let walkB = disc(tb, .walk)
        if case .value(_, let minA, let maxA) = walkA, case .value(_, let minB, let maxB) = walkB {
            if maxA < minB { return (a, .walk, nil) }
            if maxB < minA { return (b, .walk, nil) }
            return (nil, nil, .walkTie)
        }

        let driveA = disc(ta, .drive)
        let driveB = disc(tb, .drive)
        if case .value(_, let minA, let maxA) = driveA, case .value(_, let minB, let maxB) = driveB {
            let n = NearConstants.driveFactorNumerator
            let d = NearConstants.driveFactorDenominator
            let plus = d * NearConstants.drivePlusMinutes
            if n * maxA + plus < d * minB { return (a, .drive, nil) }
            if n * maxB + plus < d * minA { return (b, .drive, nil) }
        }

        if accuracyMeters <= NearConstants.bridgeMaxAccuracyMeters {
            if let hi = driveA.hiMax, hi <= NearConstants.bridgeMaxDriveMinutes, driveB == .own254 { return (a, .bridge, nil) }
            if let hi = driveB.hiMax, hi <= NearConstants.bridgeMaxDriveMinutes, driveA == .own254 { return (b, .bridge, nil) }
        }
        return line(a, ta, walkA, b, tb, walkB, close: close)
    }

    private func line(
        _ a: String, _ ta: NearTerminal, _ walkA: Disc, _ b: String, _ tb: NearTerminal, _ walkB: Disc, close: Bool
    ) -> (end: String?, via: NearVia?, off: NearOff?) {
        let insideA = inside(ta, .drive)
        let insideB = inside(tb, .drive)
        guard insideA || insideB else { return (nil, nil, .outOfArea) }
        let cap = Int64(NearConstants.lineCapMeters)
        let unit = Int64(NearConstants.walkUnitMeters)
        let floorA = unit * Int64(walkA.loMin ?? 0)
        let floorB = unit * Int64(walkB.loMin ?? 0)

        func wins(_ e: NearTerminal, _ insideE: Bool, _ floorE: Int64, over o: NearTerminal, _ floorO: Int64) -> Bool {
            guard insideE, crowCeilMeters(e) <= cap else { return false }
            let worst = crowCeilMeters(e) + r
            let best = max(0, max(crowFloorMeters(o), floorO) - r)
            return best >= Int64(NearConstants.lineRatio) * worst && best > floorE && !(close && floorO == 0)
        }
        let aWins = wins(ta, insideA, floorA, over: tb, floorB)
        let bWins = wins(tb, insideB, floorB, over: ta, floorA)
        if aWins != bWins { return (aWins ? a : b, .line, nil) }
        let everyHolderIsFar = (!insideA || crowCeilMeters(ta) > cap) && (!insideB || crowCeilMeters(tb) > cap)
        return (nil, nil, everyHolderIsFar ? .far : .lineClose)
    }
}

// MARK: The rules

extension Travel {
    /// The fix's own gates, in order: `noFix`, `future`, `stale`, `moving`.
    static func nearGate(_ fix: HereFix, now: Date) -> NearOff? {
        guard fix.accuracyMeters.isFinite, fix.accuracyMeters > 0 else { return .noFix }
        let nowMs = WBTime.millis(now)
        let fixMs = WBTime.millis(fix.observedAt)
        if fixMs > nowMs + Int64(NearConstants.futureToleranceSeconds) * 1000 { return .future }
        if nowMs - min(fixMs, nowMs) > Int64(NearConstants.maxAgeSeconds) * 1000 { return .stale }
        if let v = fix.speedMps, v > NearConstants.movingAboveMps { return .moving }
        return nil
    }

    static func readable(_ table: TravelTable?) -> TravelTable? {
        guard let table, table.apiVersion == TravelTable.supportedApiVersion else { return nil }
        return table
    }

    /// `atTerminal(table, fix, grant, now)`: the one terminal whose gate the
    /// fix is within about 100 m of, at an accuracy of 30 m or better; nil for
    /// a tie, for no table, without a precise grant (the platform's, never
    /// inferred from the reported accuracy) and for a fix that fails a gate.
    /// Cell-free, so it answers at a gate whose own cell is 254.
    public static func atTerminal(table: TravelTable?, fix: HereFix, grant: LocationGrant, now: Date) -> String? {
        guard let table = readable(table), grant == .precise, nearGate(fix, now: now) == nil else { return nil }
        return NearGeometry(table: table, fix: fix).atTerminal()
    }

    /// `onLand(table, fix)` (near `land`): whether the fix lies on land as the
    /// travel table sees it. True when its own cell has a value (0–253) in the
    /// walk or drive layer of any entry of the table, `slug@source` keys
    /// included, so a path or a road reaches it. A cell that is 254 (no
    /// estimate) or 255 (no network) in every layer that holds it, or a fix
    /// no layer holds, is not land: the real table marks open water 255, or
    /// 254 inside an island terminal's grid. False with no readable table.
    /// Only the fix's latitude and longitude are read, with no gate:
    /// `TripChooser.choose`'s rule 5 reads it, so a fix taken out on the water
    /// never turns the trip round. In memory only.
    public static func onLand(table: TravelTable?, fix: HereFix) -> Bool {
        guard let table = readable(table) else { return false }
        let g = NearGeometry(table: table, fix: fix)
        for t in g.terminals.flatMap(\.entries) {
            for layer in [t.walk, t.drive] {
                guard let i = g.cell(layer) else { continue }
                if !NearGeometry.special(layer, i, TravelLayer.noNetwork), !NearGeometry.special(layer, i, TravelLayer.noEstimate) {
                    return true
                }
            }
        }
        return false
    }

    /// `nearerEnd(table, a, b, fix, grant, now)`: which of two terminals is
    /// plainly quicker to reach, or why nothing is decided. The walk table
    /// first; the straight line is the last step, floored by walk paths.
    public static func nearerEnd(table: TravelTable?, a: String, b: String, fix: HereFix, grant: LocationGrant, now: Date) -> NearerEnd {
        let known = readable(table)
        let demo = TravelDemo(table: known?.synthetic ?? false, location: fix.injected)
        func gated(_ off: NearOff) -> NearerEnd { NearerEnd(end: nil, via: nil, off: off, close: false, precise: false, demo: demo) }
        guard let known else { return gated(.noTable) }
        let terminals = NearTerminal.all(known)
        guard let ta = terminals.first(where: { $0.id == a }), let tb = terminals.first(where: { $0.id == b }) else {
            return gated(.noTable)
        }
        if grant == .denied { return gated(.denied) }
        if grant == .approximate { return gated(.approximate) }
        if let off = nearGate(fix, now: now) { return gated(off) }
        // Only after the gates: the geometry needs a finite accuracy.
        let g = NearGeometry(table: known, fix: fix, terminals: terminals)

        let close = g.inside(ta, .walk) && g.inside(tb, .walk)
        func result(_ end: String?, _ via: NearVia?, _ off: NearOff?) -> NearerEnd {
            NearerEnd(end: end, via: via, off: off, close: close, precise: g.precise, demo: demo)
        }
        if let at = g.atTerminal() { return at == a || at == b ? result(at, .at, nil) : result(nil, nil, .atOther) }
        let p = g.pair(ta, tb, close: close)
        return result(p.end, p.via, p.off)
    }

    /// `nearestTerminal(table, fix, grant, now)`: the terminal that beats
    /// every other one by `nearerEnd`, or the unbeaten candidates when none
    /// does (`ambiguous`, which is normal between terminals a short way apart).
    public static func nearestTerminal(table: TravelTable?, fix: HereFix, grant: LocationGrant, now: Date) -> Nearest {
        let known = readable(table)
        let demo = TravelDemo(table: known?.synthetic ?? false, location: fix.injected)
        func nowhere(_ off: NearOff, close: Bool = false, precise: Bool = false, at observed: Date? = nil) -> Nearest {
            Nearest(terminal: nil, candidates: [], via: nil, off: off, close: close, precise: precise, observedAt: observed, demo: demo)
        }
        guard let known else { return nowhere(.noTable) }
        if grant == .denied { return nowhere(.denied) }
        if grant == .approximate { return nowhere(.approximate) }
        let obs = min(fix.observedAt, now)
        if let off = nearGate(fix, now: now) { return nowhere(off, at: off == .noFix || off == .future ? nil : obs) }

        let g = NearGeometry(table: known, fix: fix)
        let terminals = g.terminals
        let ids = terminals.map(\.id)
        let close = terminals.filter { g.inside($0, .walk) }.count >= 2
        func found(_ id: String, _ via: NearVia?) -> Nearest {
            Nearest(terminal: id, candidates: [id], via: via, off: nil, close: close, precise: g.precise, observedAt: obs, demo: demo)
        }
        if let at = g.atTerminal() { return found(at, .at) }
        if g.r > Int64(NearConstants.maxRadiusMeters) { return nowhere(.rough, close: close, precise: g.precise, at: obs) }
        if let off = g.coverOff(terminals) { return nowhere(off, close: close, precise: g.precise, at: obs) }

        func step(_ i: Int, _ j: Int) -> (end: String?, via: NearVia?, off: NearOff?) {
            g.pair(terminals[i], terminals[j], close: g.inside(terminals[i], .walk) && g.inside(terminals[j], .walk))
        }
        let far = terminals.map { g.crowCeilMeters($0) > Int64(NearConstants.lineCapMeters) }
        var beaten = [Bool](repeating: false, count: ids.count)
        var beats = [Set<Int>](repeating: [], count: ids.count)
        for i in ids.indices {
            for j in ids.indices where j > i {
                guard let end = step(i, j).end else { continue }
                let (winner, loser) = end == ids[i] ? (i, j) : (j, i)
                beaten[loser] = true
                beats[winner].insert(loser)
            }
        }
        let unbeaten = ids.indices.filter { !far[$0] && !beaten[$0] }
        guard let first = unbeaten.first else { return nowhere(.far, close: close, precise: g.precise, at: obs) }
        if unbeaten.count == 1, ids.indices.allSatisfy({ $0 == first || far[$0] || beats[first].contains($0) }) {
            let rival = ids.indices.filter { $0 != first }.min {
                let (x, y) = (g.crowCeilRank(terminals[$0]), g.crowCeilRank(terminals[$1]))
                return x != y ? x < y : $0 < $1
            }
            return found(ids[first], rival.flatMap { step(first, $0).via })
        }
        let order = unbeaten.sorted {
            let (x, y) = (g.reachRank(terminals[$0]), g.reachRank(terminals[$1]))
            return x != y ? x.lexicographicallyPrecedes(y) : $0 < $1
        }
        return Nearest(
            terminal: nil, candidates: order.prefix(NearConstants.candidatesMax).map { ids[$0] }, via: nil, off: .ambiguous, close: close,
            precise: g.precise, observedAt: obs, demo: demo)
    }

    /// `nearYou(table, fix, grant, now, held, listed)`: the FROM picker's
    /// `Near you` rows (commute-model.md "Near you: the picker's closest
    /// terminals"; near/cases.json `nearYou`). The hold's terminal or
    /// candidates (`held`), then the terminals the rider could start from by
    /// `fix`: its closest terminal or candidates, then every other terminal
    /// not more than 20 km away whose quickest way there is at most
    /// `NearConstants.nearYouReachMinutes`, the quickest first
    /// (`NearGeometry.wayRank`). Each once, only those in `listed` (the ids
    /// `All terminals` lists; its order is not read), at most
    /// `NearConstants.nearYouMax`. None with nothing held, no readable table
    /// or no precise grant, and none when the rows would be one terminal
    /// (`Closest to me` names it) or every listed terminal. A fix that places
    /// nobody leaves the held rows alone. `fix` is the last fix `nearHold`
    /// acted on, with its `now`. Names only; it changes no trip or answer.
    public static func nearYou(
        table: TravelTable?, fix: HereFix?, grant: LocationGrant, now: Date, held: [String], listed: [String]
    ) -> [String] {
        guard !held.isEmpty, let known = readable(table), grant == .precise else { return [] }
        var reach: [String] = []
        if let fix {
            let result = nearestTerminal(table: known, fix: fix, grant: grant, now: now)
            let lead = result.terminal.map { [$0] } ?? result.candidates
            // Only a fix that places the rider, as `nearHold` reads it: an imprecise close fix counts for nothing.
            // A lead means every gate passed, so the geometry has a finite accuracy.
            if !lead.isEmpty, !(result.close && !result.precise) {
                let g = NearGeometry(table: known, fix: fix)
                let cap = Int64(NearConstants.lineCapMeters)
                let inReach = g.terminals.indices.filter { i in
                    let t = g.terminals[i]
                    return g.crowCeilMeters(t) <= cap && g.wayRank(t)[0] <= NearConstants.nearYouReachMinutes
                }
                let ordered = inReach.sorted {
                    let (x, y) = (g.wayRank(g.terminals[$0]), g.wayRank(g.terminals[$1]))
                    return x != y ? x.lexicographicallyPrecedes(y) : $0 < $1
                }
                reach = lead + ordered.map { g.terminals[$0].id }
            }
        }
        let allowed = Set(listed)
        var rows: [String] = []
        for id in held + reach where allowed.contains(id) && !rows.contains(id) { rows.append(id) }
        let shown = Array(rows.prefix(NearConstants.nearYouMax))
        return shown.count <= 1 || shown.count == allowed.count ? [] : shown
    }
}

extension NearGeometry {
    /// The straight line in millimetres, for ordering rivals.
    func crowCeilRank(_ t: NearTerminal) -> Int64 { crowMm(t) ?? Int64.max }

    /// A candidate's order: the smaller walk `hiMax`, then the smaller drive
    /// `hiMax`; a terminal with no value sorts after every terminal with one.
    func reachRank(_ t: NearTerminal) -> [Int] { [disc(t, .walk).hiMax ?? Int.max, disc(t, .drive).hiMax ?? Int.max] }

    /// `nearYou`'s order: `min(⌈walk hiMax × 3 / 4⌉, drive hiMax)` minutes
    /// (walk cells are 50 m), then walk `hiMax`; `Int.max` for no value.
    func wayRank(_ t: NearTerminal) -> [Int] {
        let walk = disc(t, .walk).hiMax
        let walkMinutes = walk.map { Int(Travel.ceilDiv(Int64($0) * 3, 4)) } ?? Int.max
        return [min(walkMinutes, disc(t, .drive).hiMax ?? Int.max), walk ?? Int.max]
    }
}
