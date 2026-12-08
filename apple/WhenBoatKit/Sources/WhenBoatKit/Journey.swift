import Foundation

// The journey line (docs/domain/commute-model.md "The journey line"): one
// quiet line above FROM, `You · 0.6 mi away · 15 min walk`. Engine strings,
// built by hand so every platform renders them identically; the same in 12 h
// and 24 h. Pinned by service/fixtures/labels/cases.json `distanceUnits`,
// `hereDistances`, `legLabels` and `youLines`.

/// The units the journey line's distance is shown in.
public enum DistanceUnits: String, Codable, Hashable, Sendable {
    case mi, km

    /// The phone's own units (commute-model.md "The journey line"; no app
    /// setting yet): miles for the US and UK measurement systems, else
    /// kilometres. Agrees with `Journey.distanceUnits(region:)` for a
    /// region's default system, and follows the rider's override of it.
    public init(locale: Locale) {
        switch locale.measurementSystem {
        case .us, .uk: self = .mi
        default: self = .km
        }
    }

    public static var current: Self { Self(locale: .current) }
}

/// What the app knows about the fix the leave time used.
public enum YouLocation: String, Codable, Hashable, Sendable {
    /// A precise grant and a fix the travel lookup still accepts.
    case fresh
    /// Pending, or older than the lookup accepts.
    case old
    /// A reduced-accuracy grant, or a fix too rough for the lookup.
    case approximate
    /// Switched off, denied or never asked.
    case off
}

/// The line above FROM: `You · 0.6 mi away · 15 min walk`.
public struct YouLine: Hashable, Sendable {
    public var text: String
    public var distance: String
    public var leg: String?
    /// `0.6 miles away in a straight line, 15 minutes' walk`.
    public var spoken: String

    public init(text: String, distance: String, leg: String?, spoken: String) {
        self.text = text; self.distance = distance; self.leg = leg; self.spoken = spoken
    }
}

public enum Journey {
    /// One statute mile in millimetres, exactly.
    static let mileMm: Int64 = 1_609_344
    static let halfMileMm: Int64 = 804_672
    /// Miles for the four regions that use them.
    static let mileRegions: Set<String> = ["US", "GB", "LR", "MM"]
    static let away = " away in a straight line"

    /// The units from the device's region code; no region known reads as
    /// miles (every terminal is in the US). `Locale.current.measurementSystem`
    /// (`.us`, `.uk` → miles) agrees with this table.
    public static func distanceUnits(region: String?) -> DistanceUnits {
        guard let region, !region.isEmpty else { return .mi }
        return mileRegions.contains(region.uppercased()) ? .mi : .km
    }

    /// Tenths with no trailing `.0`: 6 → `0.6`, 10 → `1`, 28 → `2.8`.
    static func tenthsText(_ tenths: Int64) -> String {
        tenths % 10 == 0 ? "\(tenths / 10)" : "\(tenths / 10).\(tenths % 10)"
    }

    /// How far FROM is in a straight line from the fix the leave time used
    /// (`crowMm`, whole millimetres): `0.6 mi away`, `under 0.1 mi away`,
    /// `41 mi away`, `900 m away`, `1 km away`, `under 100 m away`.
    /// Nearest, half up.
    public static func hereDistance(crowMm: Int64, units: DistanceUnits) -> Said {
        let mm = max(0, crowMm)
        switch units {
        case .mi:
            if mm * 10 < mileMm { return Said(text: "under 0.1 mi away", spoken: "under 0.1 miles\(away)") }
            let tenths = (mm * 10 + halfMileMm) / mileMm
            let d = tenths < 100 ? tenthsText(tenths) : "\((mm + halfMileMm) / mileMm)"
            return Said(text: "\(d) mi away", spoken: "\(d) \(d == "1" ? "mile" : "miles")\(away)")
        case .km:
            if mm < 100_000 { return Said(text: "under 100 m away", spoken: "under 100 metres\(away)") }
            let hundreds = (mm + 50_000) / 100_000
            if hundreds < 10 { return Said(text: "\(hundreds * 100) m away", spoken: "\(hundreds * 100) metres\(away)") }
            let d = hundreds < 100 ? tenthsText(hundreds) : "\((mm + 500_000) / 1_000_000)"
            return Said(text: "\(d) km away", spoken: "\(d) \(d == "1" ? "kilometre" : "kilometres")\(away)")
        }
    }

    /// The journey line's minutes: the one number the leave time used,
    /// without `from here` or `at your pace`. `15 min walk`, `at least 14 min
    /// walk`, `14 min drive`, `15 min to the terminal` (the rider's own way
    /// only), `at least 18 min to the terminal`. Nil for a held estimate, a
    /// usual time that isn't the rider's own way, and at the terminal.
    public static func legLabel(basis: FootnoteBasis, ownWay: Bool, accessTo: AccessTarget) -> Said? {
        switch basis {
        case .band(let mode, let band, let pace, let from):
            guard from == nil else { return nil }
            let percent = Pace.percent(pace)
            let n = Pace.scaleMinutes(band, percent: percent)
            let least = Pace.floorWon(band, percent: percent) ? "at least " : ""
            return Said(text: "\(least)\(n) min \(mode.rawValue)", spoken: "\(least)\(Words.possessive(n)) \(mode.rawValue)")
        case .driveFloor(let minutes):
            return Said(
                text: "at least \(minutes) min to the \(accessTo.rawValue)",
                spoken: "at least \(Words.minutes(minutes)) to the \(accessTo.rawValue)")
        case .usual(let usual):
            guard ownWay else { return nil }
            return Said(
                text: "\(usual.minutes) min to the \(accessTo.rawValue)",
                spoken: "\(Words.minutes(usual.minutes)) to the \(accessTo.rawValue)")
        case .atTerminal:
            return nil
        }
    }

    /// The line above FROM, or nil for today's route; and what a screen
    /// reader hears on the FROM stop (`From San Francisco Ferry Building, 0.6
    /// miles away in a straight line, 15 minutes' walk`).
    public static func youLine(_ input: YouLineInput) -> YouLineResult {
        let hidden = YouLineResult(line: nil, spokenFrom: "From \(input.from)")
        guard input.location == .fresh, !input.atFrom, !input.atTo, let crowMm = input.crowMm else { return hidden }
        switch input.basis {
        case .atTerminal: return hidden
        case .band(_, _, _, let held) where held != nil: return hidden
        default: break
        }
        let distance = hereDistance(crowMm: crowMm, units: input.units)
        let leg = legLabel(basis: input.basis, ownWay: input.ownWay, accessTo: input.accessTo)
        let spoken = leg.map { "\(distance.spoken), \($0.spoken)" } ?? distance.spoken
        let text = leg.map { "You · \(distance.text) · \($0.text)" } ?? "You · \(distance.text)"
        return YouLineResult(
            line: YouLine(text: text, distance: distance.text, leg: leg?.text, spoken: spoken),
            spokenFrom: "From \(input.from), \(spoken)")
    }
}

/// `Journey.youLine`'s input.
public struct YouLineInput: Hashable, Sendable {
    public var location: YouLocation
    /// The answer's own at-the-terminal test.
    public var atFrom: Bool
    /// The rider stands at TO (`atTerminal` = TO).
    public var atTo: Bool
    /// From the fix the leave time used; nil when there is none. Never a newer fix's.
    public var crowMm: Int64?
    public var units: DistanceUnits
    public var basis: FootnoteBasis
    public var ownWay: Bool
    public var accessTo: AccessTarget
    /// FROM's name, for what a screen reader hears.
    public var from: String

    public init(
        location: YouLocation, atFrom: Bool, atTo: Bool, crowMm: Int64?, units: DistanceUnits, basis: FootnoteBasis,
        ownWay: Bool, accessTo: AccessTarget, from: String
    ) {
        self.location = location; self.atFrom = atFrom; self.atTo = atTo; self.crowMm = crowMm; self.units = units
        self.basis = basis; self.ownWay = ownWay; self.accessTo = accessTo; self.from = from
    }
}

/// `Journey.youLine`'s result: the line (nil for today's route) and what a
/// screen reader hears on FROM.
public struct YouLineResult: Hashable, Sendable {
    public var line: YouLine?
    public var spokenFrom: String

    public init(line: YouLine?, spokenFrom: String) { self.line = line; self.spokenFrom = spokenFrom }
}
