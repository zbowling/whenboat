import Foundation

// The commute model's small shared rules (docs/domain/commute-model.md
// sections 2 and 3), pinned by service/fixtures/pace/cases.json `usualLine`,
// `rowTravel` and `refixAt` with the web's and Android's twins. Pure.

extension Pace {
    /// Whether the usual time is a drive's (no leave-by adds a boarding
    /// line for it): a learned time when it was a drive's; a typed or default
    /// time when a drive leg was migrated to it (`drove`), or when the rider
    /// has said they drive there (`Drive`, the terminal's own choice, else
    /// the default `gettingThere`) and doesn't reach that terminal their own way.
    public static func usualTakesLine(
        usual: UsualTime, gettingThere: String, ownTime: Bool, drove: Bool, terminalGettingThere: String? = nil
    ) -> Bool {
        if usual.source == .learned { return usual.mode == .drive }
        if drove { return true }
        return !ownTime && GettingThere(own: terminalGettingThere, default: gettingThere) == .drive
    }

    /// What set a plan's basis.
    public enum BasisSource: String, Hashable, Sendable { case usual, band, driveFloor }

    /// One row's travel minutes and whether they are a drive's (no leave-by adds a line).
    public struct RowTravel: Hashable, Sendable {
        public var minutes: Int
        public var drives: Bool
        public init(minutes: Int, drives: Bool) { self.minutes = minutes; self.drives = drives }
    }

    // swiftlint:disable function_parameter_count
    /// The minutes one row's leave-by uses and whether they are a drive's:
    /// other days, and today's rows past the horizon on a below-`T` basis,
    /// use the usual time and its flag; today's rows on the basis take the
    /// basis's (a band's mode, true for the drive floor).
    public static func rowTravel(
        today: Bool, basis: Int, usual: Int, source: BasisSource, bandMode: TravelMode?, usualDrives: Bool,
        effectiveDeparture: Date, now: Date
    ) -> RowTravel {
        let onUsual = RowTravel(minutes: usual, drives: usualDrives)
        guard today else { return onUsual }
        let m = rowBasis(basis: basis, usual: usual, effectiveDeparture: effectiveDeparture, now: now)
        if m == usual, basis != usual { return onUsual }
        let drives: Bool =
            switch source {
            case .band: bandMode == .drive
            case .driveFloor: true
            case .usual: usualDrives
            }
        return RowTravel(minutes: basis, drives: drives)
    }
    // swiftlint:enable function_parameter_count

    /// A band as `refixAt` reads it.
    public struct RefixBand: Hashable, Sendable {
        public var observedAt: Date
        public var hiMinutes: Int
        public init(observedAt: Date, hiMinutes: Int) { self.observedAt = observedAt; self.hiMinutes = hiMinutes }
    }

    static let refixLeadSeconds = 45

    /// When the next one-shot fix is due while the screen stays visible:
    /// before the band the answer uses expires (beyond the walk table, the
    /// drive band whose floor it uses), and before a gate fix with no band
    /// goes stale. `Custom time` refreshes only the gate; Bike only
    /// its own band. A fix with no band in the setting's way but a straight
    /// line (too far, or the straight-line floor: `straightAt`) is refreshed
    /// before it stops counting too.
    /// Flow: docs/flows/where-you-are.md#fix-again-before-it-expires
    public static func refixAt(
        setting: String, walkBand: RefixBand?, driveBand: RefixBand?, bikeBand: RefixBand? = nil, gateFixAt: Date?,
        straightAt: Date? = nil
    ) -> Date? {
        var dues: [Date] = []
        func due(_ at: Date, _ mode: TravelMode) -> Date {
            at.addingTimeInterval(Double(TravelConstants.layer(mode).maxAgeSeconds - refixLeadSeconds))
        }
        let known = GettingThere(setting: setting)
        if known != .other {
            let mode = chooseMode(
                setting: setting, walkHiMinutes: walkBand?.hiMinutes, driveHiMinutes: driveBand?.hiMinutes,
                bikeHiMinutes: bikeBand?.hiMinutes
            ).mode
            if mode == .walk, let w = walkBand {
                dues.append(due(w.observedAt, .walk))
            } else if mode == .bike, let b = bikeBand {
                dues.append(due(b.observedAt, .bike))
            } else if mode == .drive, let d = driveBand {
                dues.append(due(d.observedAt, .drive))
            } else if mode == nil, known == .walk, let d = driveBand {
                dues.append(due(d.observedAt, .drive))
            }
            if let at = straightAt {
                dues.append(due(at, known == .bike ? .bike : known == .drive ? .drive : .walk))
            }
        }
        if let gate = gateFixAt { dues.append(due(gate, .walk)) }
        return dues.min()
    }
}
