import Foundation

// The time to the terminal (docs/domain/commute-model.md section 3): the
// rider's pace on the estimate, the
// floor it can never go below, the way of getting there, the usual time, the
// buffer and whether the rider is at the terminal. Pure functions with the
// injected `now`. Pinned by service/fixtures/pace/cases.json; the hold is in
// PaceHold.swift and the strings in PaceText.swift.
//
// Each choice lives in one place: `Pace.steps` (the pace steps),
// `Pace.gettingThere` (the ways of getting there) and `PaceConstants` (the
// tuning). Changing one edits those tables, not the rules.

/// One step of `Your pace`.
public struct PaceStep: Hashable, Sendable {
    /// Stored in settings.
    public var id: String
    /// Scales the estimate's upper bound.
    public var percent: Int
    /// UI copy.
    public var label: String
    public var line: String?
    /// The step a rider who never opens Settings has.
    public var isDefault: Bool
}

/// How the rider gets to the terminal: four explicit choices. `Walk or
/// drive` (`auto`) was removed in 1.1; a stored
/// `auto` is migrated to walk once (`SettingsCodec`), and reads as walk here.
public enum GettingThere: String, Codable, Hashable, Sendable, CaseIterable {
    case walk, bike, drive, other

    /// A setting this build doesn't know is the walk (`auto` included): WhenBoat never assumes a car.
    public init(setting: String) { self = Self(rawValue: setting) ?? .walk }

    /// The way of getting to one terminal (pace/cases.json `gettingThereFor`):
    /// the terminal's own
    /// choice, else the app-wide setting, the default. Either way a value
    /// this build doesn't know is the walk, and a terminal's own unknown value
    /// never falls through to the default.
    public init(own: String?, default setting: String) { self.init(setting: own ?? setting) }

    /// The way a Live Activity starts with before a trip chooses (drive and
    /// bike as set; anything else the walk, never a car).
    public var liveMode: TravelMode {
        switch self {
        case .drive: .drive
        case .bike: .bike
        case .walk, .other: .walk
        }
    }
}

public struct GettingThereOption: Hashable, Sendable {
    public var id: GettingThere
    public var label: String
    public var line: String?
    public var isDefault: Bool
}

/// The pinned tuning (`pace/cases.json` `constants`).
public enum PaceConstants {
    /// What the fix's age adds to a floor.
    public static let agePadMinutes = 3
    /// The usual time before anything is typed or learned.
    public static let defaultMinutes = 10
    public static let typedChoices = [5, 10, 15, 20, 30, 45, 60]
    /// A learned usual time needs estimates on this many dates to stand alone.
    public static let usualDates = 5
    /// `Arrive early` on a new install, Reset, or settings without the key (WhenBoat).
    public static let bufferDefaultMinutes = 5
    /// Woodstock's own: its short shuttle needs little, so 2.
    public static let woodstockBufferDefaultMinutes = 2
    public static let bufferMinMinutes = 0
    public static let bufferMaxMinutes = 30
    /// A below-usual basis applies only to boats leaving within this.
    public static let hereHorizonMinutes = 90
    public static let holdKeepMinutes = 15
}

/// What the pace reads of a band: its upper bound and the floor.
public struct PaceMinutes: Hashable, Sendable, LocationRedacted {
    public static let redactedName = "PaceMinutes"
    public var hiMinutes: Int
    public var floorMinutes: Int

    public init(hiMinutes: Int, floorMinutes: Int) { self.hiMinutes = hiMinutes; self.floorMinutes = floorMinutes }
}

/// A band as section 3 takes it: `travelBand`'s minutes plus the floor,
/// `precise` and `agrees`.
public struct PaceBand: Hashable, Sendable, LocationRedacted {
    public static let redactedName = "PaceBand"
    public var loMinutes: Int
    public var hiMinutes: Int
    public var reachMinutes: Int
    public var floorMinutes: Int
    /// Accuracy at most 30 m.
    public var precise: Bool
    /// An agreeing previous band at least 20 s older.
    public var agrees: Bool
    public var observedAt: Date
    /// Narrowed by the router's answer (`Engine.exactBand`).
    public var exact = false

    public init(
        loMinutes: Int, hiMinutes: Int, reachMinutes: Int, floorMinutes: Int, precise: Bool, agrees: Bool, observedAt: Date
    ) {
        self.loMinutes = loMinutes; self.hiMinutes = hiMinutes; self.reachMinutes = reachMinutes
        self.floorMinutes = floorMinutes; self.precise = precise; self.agrees = agrees; self.observedAt = observedAt
    }

    /// A fix of 30 m or better that agrees with one at least 20 s older.
    public var firm: Bool { precise && agrees }
    public var minutes: PaceMinutes { PaceMinutes(hiMinutes: hiMinutes, floorMinutes: floorMinutes) }
}

/// The usual time to a terminal, and where it came from.
public struct UsualTime: Hashable, Sendable {
    public enum Source: String, Codable, Hashable, Sendable {
        case typed, learned
        case standard = "default"
    }

    public var minutes: Int
    /// The footnote reads `Your usual …` only for `learned` with `pastDate`.
    public var source: Source
    /// The learned entry's mode, else nil.
    public var mode: TravelMode?
    /// A learned time the dates before today alone give too. False for typed
    /// and default, and for a number resting on today's looks alone (a first
    /// run): still the number, but not yet the rider's usual.
    public var pastDate: Bool

    public init(minutes: Int, source: Source, mode: TravelMode?, pastDate: Bool = false) {
        self.minutes = minutes; self.source = source; self.mode = mode; self.pastDate = pastDate
    }
}

/// What the usual time reads of the rider's settings.
public struct UsualSettings: Hashable, Sendable {
    public struct Terminal: Hashable, Sendable {
        public var typedMinutes: Int?
        /// `Use my own time` for this terminal.
        public var ownTime: Bool
        /// The terminal's own way of getting there; nil reads the default (`gettingThere`).
        public var gettingThere: String?
        public init(typedMinutes: Int?, ownTime: Bool, gettingThere: String? = nil) {
            self.typedMinutes = typedMinutes; self.ownTime = ownTime; self.gettingThere = gettingThere
        }
    }

    /// The rider's wish AND the OS grant (`TripChooser.setupState`).
    public var locationOn: Bool
    /// The default way of getting there, for a terminal with no choice of its own.
    public var gettingThere: String
    public var terminals: [String: Terminal]

    public init(locationOn: Bool, gettingThere: String, terminals: [String: Terminal]) {
        self.locationOn = locationOn; self.gettingThere = gettingThere; self.terminals = terminals
    }
}

public enum Pace {
    /// `Your pace`, in three steps (docs/domain/commute-model.md "Pace").
    public static let steps: [PaceStep] = [
        PaceStep(id: "quick", percent: 80, label: "I'm quick", line: "I get going and don't hang about.", isDefault: false),
        PaceStep(id: "usual", percent: 100, label: "About right", line: "WhenBoat's estimate suits me.", isDefault: true),
        PaceStep(
            id: "unhurried", percent: 125, label: "I need a few more minutes", line: "Stairs, bags, kids or a slow elevator.",
            isDefault: false),
    ]

    /// Open question 6 (recommended: start at walk, never assume a car).
    public static let gettingThere: [GettingThereOption] = [
        GettingThereOption(id: .walk, label: "Walk", line: nil, isDefault: true),
        GettingThereOption(id: .bike, label: "Bike", line: nil, isDefault: false),
        GettingThereOption(id: .drive, label: "Drive", line: nil, isDefault: false),
        GettingThereOption(id: .other, label: "Custom time", line: "You choose the time.", isDefault: false),
    ]

    /// `steps`' labels and lines in `lang` (Settings → Your pace).
    public static func paceSteps(_ lang: String) -> [PaceStep] {
        steps.map {
            var p = $0
            p.label = L10n.tr(lang, "pace.\(p.id).label")
            p.line = L10n.tr(lang, "pace.\(p.id).line")
            return p
        }
    }

    /// `gettingThere`'s labels and lines in `lang` (Settings → Getting there).
    public static func gettingThereChoices(_ lang: String) -> [GettingThereOption] {
        gettingThere.map {
            var g = $0
            g.label = L10n.tr(lang, "gettingThere.\(g.id.rawValue).label")
            if g.line != nil { g.line = L10n.tr(lang, "gettingThere.\(g.id.rawValue).line") }
            return g
        }
    }

    /// `From {terminal}`: which terminal Settings' `Getting there` applies to
    /// (pace/cases.json `gettingThereFrom`).
    public static func gettingThereFrom(_ terminalName: String, lang: String) -> String {
        L10n.tr(lang, "gettingThere.from", ["terminal": terminalName])
    }

    /// A step id this build doesn't know is 100%.
    public static func percent(_ pace: String) -> Int { steps.first { $0.id == pace }?.percent ?? 100 }

    static func ceilDiv(_ a: Int, _ b: Int) -> Int { Int(Travel.ceilDiv(Int64(a), Int64(b))) }

    // MARK: The band, the floor and the pace

    /// Everything a fast rider can't beat: the fix's age, the crossing delay,
    /// for a bike the minute to wheel it aboard and, for a drive, parking.
    /// `parkingMinutes` is what the band's `hi` used (the rider's, or the
    /// table's park-and-walk minutes); a bike never reads it, nor the approach
    /// delay.
    /// Flow: docs/flows/time-to-terminal.md#scale-by-pace
    public static func bandFloor(
        mode: TravelMode, loMinutes: Int, hiMinutes: Int, reachMinutes: Int, crossingDelayMinutes: Int, approachDelayMinutes: Int,
        parkingMinutes: Int?, bikeBoardingMinutes: Int? = nil
    ) -> Int {
        let beat =
            switch mode {
            case .walk: loMinutes + PaceConstants.agePadMinutes + crossingDelayMinutes
            case .bike: reachMinutes + (bikeBoardingMinutes ?? 0) + PaceConstants.agePadMinutes + crossingDelayMinutes
            case .drive: reachMinutes + (parkingMinutes ?? 0) + PaceConstants.agePadMinutes + approachDelayMinutes
            }
        return min(hiMinutes, beat)
    }

    /// `max(floor, ⌈hi × percent / 100⌉)`: always rounded up, never below the floor.
    public static func scaleMinutes(_ band: PaceMinutes, percent: Int) -> Int {
        max(band.floorMinutes, ceilDiv(band.hiMinutes * percent, 100))
    }

    /// The estimate at the rider's pace.
    /// Flow: docs/flows/time-to-terminal.md#scale-by-pace
    public static func pacedMinutes(_ band: PaceMinutes, pace: String) -> Int { scaleMinutes(band, percent: percent(pace)) }

    /// The floor won: the scaled estimate fell below it.
    static func floorWon(_ band: PaceMinutes, percent: Int) -> Bool { band.floorMinutes > ceilDiv(band.hiMinutes * percent, 100) }

    // MARK: Getting there

    /// What `chooseMode` answers: the estimate to use (nil for none).
    public struct ModeChoice: Hashable, Sendable {
        public var mode: TravelMode?
    }

    /// Which estimate to use. Each setting reads its own band and never
    /// another (nil means no usable band): walk the walk however long, bike
    /// the bike, drive the drive, `Custom time` none. A setting this
    /// build doesn't know is the walk: WhenBoat never assumes a car.
    /// Flow: docs/flows/time-to-terminal.md#read-the-way-for-this-terminal
    public static func chooseMode(
        setting: String, walkHiMinutes: Int?, driveHiMinutes: Int?, bikeHiMinutes: Int? = nil
    ) -> ModeChoice {
        let mode: TravelMode? =
            switch GettingThere(setting: setting) {
            case .other: nil
            case .bike: bikeHiMinutes == nil ? nil : .bike
            case .drive: driveHiMinutes == nil ? nil : .drive
            case .walk: walkHiMinutes == nil ? nil : .walk
            }
        return ModeChoice(mode: mode)
    }

    /// The basis beyond the walk table, and what names it in the footnote.
    public struct BeyondWalk: Hashable, Sendable {
        public enum Source: String, Codable, Hashable, Sendable { case usual, driveFloor }
        public var minutes: Int
        public var source: Source
    }

    /// Beyond the walk table (the walk setting, no usable walk band, a usable
    /// drive band): the usual time, raised to the drive figure when that is
    /// longer. The drive figure can only add time. A tie is the usual time.
    /// Flow: docs/flows/time-to-terminal.md#know-when-its-too-far
    public static func beyondWalkBasis(usual: Int, driveBand: PaceMinutes, pace: String) -> BeyondWalk {
        let drive = pacedMinutes(driveBand, pace: pace)
        return drive > usual ? BeyondWalk(minutes: drive, source: .driveFloor) : BeyondWalk(minutes: usual, source: .usual)
    }

    // MARK: The usual time

    /// The time to a terminal when there is no estimate from here: typed, the
    /// default 10, or learned from the estimates of the last five dates, at
    /// the rider's pace. A learned time can only add time until five dates
    /// exist. `now` in `timeZone` dates today as `TripMemory.record` dates a
    /// look: a learned time is `pastDate` only when the dates before today
    /// alone give it too.
    /// Flow: docs/flows/time-to-terminal.md#know-the-usual-time
    public static func usualMinutes(
        terminal: String, settings: UsualSettings, memory: [TripEntry], pace: String, now: Date, timeZone: String
    ) -> UsualTime {
        let own = settings.terminals[terminal]
        let base =
            own?.typedMinutes.map { UsualTime(minutes: $0, source: .typed, mode: nil) }
            ?? UsualTime(minutes: PaceConstants.defaultMinutes, source: .standard, mode: nil)
        // The way of getting to THIS terminal (its own choice, else the default); one this build doesn't know is the walk.
        let setting = GettingThere(own: own?.gettingThere, default: settings.gettingThere)
        if own?.ownTime == true || setting == .other { return base }
        if !settings.locationOn, own?.typedMinutes != nil { return base }

        func gives(_ mode: TravelMode) -> Bool {
            switch setting {
            case .drive: mode == .drive
            // Bike learns from bike dates only.
            case .bike: mode == .bike
            // A setting this build doesn't know (`auto` included) counts as walk.
            case .walk, .other: mode == .walk
            }
        }
        let counted = memory.compactMap { e in e.from == terminal ? e.est.flatMap { gives($0.mode) ? (e.date, $0) : nil } : nil }
        let dates = Set(Set(counted.map(\.0)).sorted(by: >).prefix(PaceConstants.usualDates))
        // The longest of the dates `only` keeps (equal hi: the larger floor), at the rider's pace.
        func longest(_ only: (String) -> Bool) -> (est: TripEstimate, minutes: Int)? {
            var longest: TripEstimate?
            for (date, est) in counted where dates.contains(date) && only(date) {
                if let l = longest, !(est.hi > l.hi || (est.hi == l.hi && est.floor > l.floor)) { continue }
                longest = est
            }
            return longest.map { ($0, pacedMinutes(PaceMinutes(hiMinutes: $0.hi, floorMinutes: $0.floor), pace: pace)) }
        }
        guard let all = longest({ _ in true }) else { return base }
        // Today's looks count toward the number; `Your usual` needs the dates before today to give it too, in the same mode.
        let today = WBTime.localDate(now, timeZone)
        let past = longest({ $0 < today })
        let learned = UsualTime(
            minutes: all.minutes, source: .learned, mode: all.est.mode,
            pastDate: past?.minutes == all.minutes && past?.est.mode == all.est.mode)
        // Open question 18 lives on this line: with five dates the learned time replaces a typed or default one, shorter or not.
        if dates.count >= PaceConstants.usualDates { return learned }
        return learned.minutes > base.minutes ? learned : base
    }

    // MARK: The basis for one row, and the buffer

    /// A below-`T` basis applies only inside the 90-minute horizon. For
    /// today's sailings; other days use `T`.
    /// Flow: docs/flows/time-to-terminal.md#give-each-sailing-its-minutes
    public static func rowBasis(basis: Int, usual: Int, effectiveDeparture: Date, now: Date) -> Int {
        let horizon = WBTime.millis(now) + Int64(PaceConstants.hereHorizonMinutes) * 60_000
        return basis < usual && WBTime.millis(effectiveDeparture) > horizon ? usual : basis
    }

    /// `departure − travel − buffer`, in instants. The buffer is never scaled
    /// by the pace; a stored buffer that is nil or negative counts as 0, so
    /// it can never make a leave-by later.
    public static func leaveBy(effectiveDeparture: Date, travelMinutes: Int, bufferMinutes: Int?) -> Date {
        let buffer = max(0, bufferMinutes ?? 0)
        return WBTime.date(millis: WBTime.millis(effectiveDeparture) - Int64(travelMinutes + buffer) * 60_000)
    }

    // MARK: At the terminal

    public struct AtFrom: Hashable, Sendable {
        /// The rider is at the trip's FROM terminal.
        public var atFrom: Bool
        /// Standing at another terminal while a pick or a trip keeps FROM:
        /// reach classes are suppressed.
        public var suppressReach: Bool
    }

    /// `band` is the usable band to FROM (nil for none) in `mode` (nil for
    /// none); `atTerminal` is `Travel.atTerminal`'s result for the fix (nil
    /// without a precise grant). A band counts only when it is firm (precise
    /// AND agrees: stricter than the spec's `confident`, because basis 0 is
    /// the least conservative state in the model), and never with no mode.
    /// Flow: docs/flows/time-to-terminal.md#notice-the-rider-is-at-the-terminal
    public static func atFrom(mode: TravelMode?, band: PaceBand?, atTerminal: String?, from: String) -> AtFrom {
        let byBand =
            band.map { b in
                // A bike's band never says "at the gate": its reach 0 is anything within about 500 m and
                // may come from a cell across the water. A bike is at the terminal only through atTerminal.
                b.precise && b.agrees
                    && ((mode == .walk && b.loMinutes == 0) || (mode == .drive && b.reachMinutes == 0))
            } ?? false
        return AtFrom(atFrom: byBand || atTerminal == from, suppressReach: atTerminal != nil && atTerminal != from)
    }

    /// The `est` a look gives `recordLook`: the estimate as it is, never
    /// scaled by the pace. Nil at the terminal (a look at the gate is never a
    /// date for the usual time), with no estimate mode, and with no band.
    /// Pinned by pace `lookEstimate`.
    public static func lookEstimate(atFrom: Bool, mode: TravelMode?, band: PaceMinutes?) -> TripEstimate? {
        guard !atFrom, let mode, let band else { return nil }
        return TripEstimate(mode: mode, hi: band.hiMinutes, floor: band.floorMinutes)
    }
}

extension WBTime {
    /// The instant a whole number of milliseconds after 1970.
    static func date(millis: Int64) -> Date { Date(timeIntervalSince1970: Double(millis) / 1000) }
}
