import Foundation

// The journey line (docs/domain/commute-model.md "The journey line"): one
// quiet line above FROM, `You · 0.6 mi away · 15 min walk`. Engine strings,
// built by hand so every platform renders them identically; the same in 12 h
// and 24 h. Pinned by service/fixtures/labels/cases.json `distanceUnits`,
// `hereDistances`, `legLabels`, `youLocations` and `youLines`, and the
// distance itself by near/cases.json `crow`.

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
    /// No fix counts yet and one is on its way. The main screen passes it (`TripHere.you`); `Journey.youLocation` never gives it.
    case finding
    /// Pending, or older than the lookup accepts.
    case old
    /// A reduced-accuracy grant, or a fix too rough for the lookup.
    case approximate
    /// Switched off, denied or never asked.
    case off
}

/// `Journey.youLocation`'s result: how the fix counts, and the last instant
/// it does (nil unless fresh).
public struct YouFix: Hashable, Sendable {
    public var location: YouLocation
    public var until: Date?

    public init(location: YouLocation, until: Date?) { self.location = location; self.until = until }
}

/// The line above FROM: `You · 0.6 mi away · 15 min walk`.
public struct YouLine: Hashable, Sendable {
    public var text: String
    public var distance: String
    public var leg: String?
    /// `You · finding your location…`: no distance yet.
    public var finding: Bool { distance.isEmpty }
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

    /// The journey line's axis limit (near/cases.json `crow`): a walk point
    /// 60 km or more away north–south or east–west is skipped.
    static let crowAxisMm: Int64 = 60_000_000

    /// The journey line's distance (near/cases.json `crow`): the straight
    /// line from `fix` to `terminal`'s nearest walk point, in whole
    /// millimetres. Nil with no readable table, a terminal it doesn't list,
    /// or no walk point under 60 km on both axes, so the line is hidden
    /// past that. In memory only.
    public static func crowMm(table: TravelTable?, terminal: String, fix: HereFix) -> Int64? {
        // Every entry of the terminal (its plain key and its `slug@source` keys); a `slug@source` key is never a terminal.
        guard let table, table.apiVersion == TravelTable.supportedApiVersion,
            let t = NearTerminal.all(table).first(where: { $0.id == terminal })
        else { return nil }
        return NearGeometry(table: table, fix: fix).crowMm(t, skipBeyond: crowAxisMm)
    }

    /// Whether the fix the leave time used still counts for the line, by the
    /// travel lookup's own gates in its order (labels/cases.json
    /// `youLocations`), and the last instant it does: the screen redraws
    /// just after it, so the line goes with the fix. `mode` is the lookup
    /// the answer's number came from (drive for a drive estimate or the
    /// drive floor).
    public static func youLocation(grant: LocationGrant, fix: HereFix?, mode: TravelMode, now: Date) -> YouFix {
        switch grant {
        case .denied: return YouFix(location: .off, until: nil)
        case .approximate: return YouFix(location: .approximate, until: nil)
        case .precise: break
        }
        guard let fix, fix.accuracyMeters.isFinite, fix.accuracyMeters > 0 else { return YouFix(location: .old, until: nil) }
        let k = TravelConstants.layer(mode)
        let nowMs = WBTime.millis(now), fixMs = WBTime.millis(fix.observedAt)
        if fixMs > nowMs + Int64(k.futureToleranceSeconds) * 1000 { return YouFix(location: .old, until: nil) }
        if nowMs - min(fixMs, nowMs) > Int64(k.maxAgeSeconds) * 1000 { return YouFix(location: .old, until: nil) }
        if let limit = k.movingAboveMps, let v = fix.speedMps, v > limit { return YouFix(location: .old, until: nil) }
        if (2 * fix.accuracyMeters).rounded(.up) > Double(k.maxRadiusMeters) { return YouFix(location: .approximate, until: nil) }
        return YouFix(location: .fresh, until: fix.observedAt.addingTimeInterval(Double(k.maxAgeSeconds)))
    }

    /// The units from the device's region code; no region known reads as
    /// miles (every terminal is in the US). `Locale.current.measurementSystem`
    /// (`.us`, `.uk` → miles) agrees with this table.
    /// Not called by the app: it reads the system's own units (`DistanceUnits.init(locale:)`).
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
    public static func hereDistance(crowMm: Int64, units: DistanceUnits, lang: String = "en") -> Said {
        let mm = max(0, crowMm)
        func said(_ key: String, _ d: String? = nil) -> Said {
            let params = d.map { ["d": $0] } ?? [:]
            return Said(text: L10n.tr(lang, "distance.\(key)", params), spoken: L10n.tr(lang, "distance.spoken.\(key)", params))
        }
        switch units {
        case .mi:
            if mm * 10 < mileMm { return said("underTenthMile") }
            let tenths = (mm * 10 + halfMileMm) / mileMm
            return said("miles", tenths < 100 ? tenthsText(tenths) : "\((mm + halfMileMm) / mileMm)")
        case .km:
            if mm < 100_000 { return said("underHundredMetres") }
            let hundreds = (mm + 50_000) / 100_000
            if hundreds < 10 { return said("metres", "\(hundreds * 100)") }
            return said("kilometres", hundreds < 100 ? tenthsText(hundreds) : "\((mm + 500_000) / 1_000_000)")
        }
    }

    /// The journey line's minutes: the one number the leave time used,
    /// without `from here` or `at your pace`. `15 min walk`, `at least 14 min
    /// walk`, `14 min drive`, `15 min to the terminal`, `at least 18 min to
    /// the terminal`. A usual time shows only for the rider's own way or when
    /// the same fix gave a band to FROM (`hereBand`), so a learned look never
    /// drops the leg. Nil for a held estimate, a usual time with no estimate
    /// from here, and at the terminal.
    /// Flow: docs/flows/where-you-are.md#draw-the-journey-line
    public static func legLabel(
        basis: FootnoteBasis, ownWay: Bool, hereBand: Bool, accessTo: AccessTarget, early: Bool = false,
        lang: String = "en"
    ) -> Said? {
        func words(_ group: String, _ key: String, _ n: Int, _ mode: TravelMode? = nil) -> Said {
            var params = ["n": "\(n)"]
            if let mode { params["mode"] = mode.noun(lang) }
            return Said(text: L10n.tr(lang, "\(group).\(key)", params), spoken: L10n.tr(lang, "\(group).spoken.\(key)", params))
        }
        // `about` until a sharper reading comes (`YouLineInput.early`).
        let way = early ? "bandAbout" : "band"
        let to = accessTo == .dock ? "Dock" : "Terminal"
        switch basis {
        case .band(let mode, let band, let pace, let from):
            guard from == nil else { return nil }
            let percent = Pace.percent(pace)
            let n = Pace.scaleMinutes(band, percent: percent)
            return words("leg", Pace.floorWon(band, percent: percent) ? "bandAtLeast" : way, n, mode)
        case .driveFloor(let minutes):
            return words("footnote", "atLeastTo\(to)", minutes)
        case .usual(let usual):
            guard ownWay || hereBand else { return nil }
            let n = usual.minutes
            // The footnote's own words without `Your usual`: a learned time names its way there, a typed one doesn't.
            if !ownWay, usual.source == .learned, usual.pastDate, let mode = usual.mode {
                return words("leg", way, n, mode)
            }
            return words("footnote", "to\(to)", n)
        case .atTerminal:
            return nil
        }
    }

    /// The line above FROM, or nil for today's route; and what a screen
    /// reader hears on the FROM stop (`From San Francisco Ferry Building, 0.6
    /// miles away in a straight line, 15 minutes' walk`).
    /// Flow: docs/flows/where-you-are.md#draw-the-journey-line
    public static func youLine(_ input: YouLineInput, lang: String = "en") -> YouLineResult {
        let hidden = YouLineResult(line: nil, spokenFrom: L10n.tr(lang, "you.from", ["from": input.from]))
        if input.location == .finding, !input.atFrom, !input.atTo, input.basis != .atTerminal {
            let spoken = L10n.tr(lang, "you.spokenFinding")
            return YouLineResult(
                line: YouLine(text: L10n.tr(lang, "you.finding"), distance: "", leg: nil, spoken: spoken),
                spokenFrom: L10n.tr(lang, "you.fromSpoken", ["from": input.from, "spoken": spoken]))
        }
        guard input.location == .fresh, !input.atFrom, !input.atTo, let crowMm = input.crowMm else { return hidden }
        switch input.basis {
        case .atTerminal: return hidden
        case .band(_, _, _, let held) where held != nil: return hidden
        default: break
        }
        let distance = hereDistance(crowMm: crowMm, units: input.units, lang: lang)
        let leg = legLabel(
            basis: input.basis, ownWay: input.ownWay, hereBand: input.hereBand, accessTo: input.accessTo,
            early: input.early, lang: lang)
        let spoken = leg.map { L10n.tr(lang, "you.spoken", ["distance": distance.spoken, "leg": $0.spoken]) } ?? distance.spoken
        let text =
            leg.map { L10n.tr(lang, "you.lineLeg", ["distance": distance.text, "leg": $0.text]) }
            ?? L10n.tr(lang, "you.line", ["distance": distance.text])
        return YouLineResult(
            line: YouLine(text: text, distance: distance.text, leg: leg?.text, spoken: spoken),
            spokenFrom: L10n.tr(lang, "you.fromSpoken", ["from": input.from, "spoken": spoken]))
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
    /// The same fix gave a band to FROM in the answer's mode, used or not (`legLabel`).
    public var hereBand: Bool
    /// That fix is a first, rougher reading and a sharper one is on its way: `about 15 min walk`.
    public var early: Bool
    public var accessTo: AccessTarget
    /// FROM's name, for what a screen reader hears.
    public var from: String

    public init(
        location: YouLocation, atFrom: Bool, atTo: Bool, crowMm: Int64?, units: DistanceUnits, basis: FootnoteBasis,
        ownWay: Bool, hereBand: Bool = false, early: Bool = false, accessTo: AccessTarget, from: String
    ) {
        self.location = location; self.atFrom = atFrom; self.atTo = atTo; self.crowMm = crowMm; self.units = units
        self.basis = basis; self.ownWay = ownWay; self.hereBand = hereBand; self.early = early; self.accessTo = accessTo; self.from = from
    }
}

/// `Journey.youLine`'s result: the line (nil for today's route) and what a
/// screen reader hears on FROM.
public struct YouLineResult: Hashable, Sendable {
    public var line: YouLine?
    public var spokenFrom: String

    public init(line: YouLine?, spokenFrom: String) { self.line = line; self.spokenFrom = spokenFrom }
}
