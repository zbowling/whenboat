import Foundation

// A trip the rider started with On my way (docs/domain/live-activity.md,
// "Layer 2: on the way"): the gate that says when location must stop, the
// 20-second evaluation spacing, and the bands each fix gives. Pure and in
// memory only: nothing here logs, prints or stores, and every type that holds
// something location-derived prints redacted (`LiveTripRunTests`).

/// Owner decision 2026-12-06: location only during an active trip. One check,
/// run at every launch and before every fix is used. Location may go on only
/// when it returns nil.
public enum LiveTripGate {
    public enum Stop: String, Hashable, Sendable, CaseIterable {
        /// The trip's activity isn't `.active` or `.stale` (ended, dismissed, swiped away).
        case activityGone
        /// The trip started without location, or there is no trip.
        case notLocated
        /// `trip.stopped`: arrived, a last-boat "can't", or the cap.
        case stopped
        /// The followed boat's planned departure (`P`) has come.
        case departed
        /// 90 minutes after On my way.
        case cap
        /// `Estimate from my location` is off.
        case switchOff
        /// The grant isn't When In Use with precise location.
        case notPrecise
        /// Live Activities are off for WhenBoat.
        case activitiesOff
    }

    public struct Inputs: Hashable, Sendable {
        public var activityRunning: Bool
        public var follow: LiveFollow?
        /// `P` of the followed boat, from the content on screen.
        public var departure: Date?
        public var now: Date
        public var switchOn: Bool
        public var precise: Bool
        public var activitiesEnabled: Bool

        public init(
            activityRunning: Bool, follow: LiveFollow?, departure: Date?, now: Date, switchOn: Bool, precise: Bool,
            activitiesEnabled: Bool
        ) {
            self.activityRunning = activityRunning; self.follow = follow; self.departure = departure; self.now = now
            self.switchOn = switchOn; self.precise = precise; self.activitiesEnabled = activitiesEnabled
        }
    }

    /// The first condition that fails, or nil when location may continue.
    public static func check(_ i: Inputs) -> Stop? {
        guard i.activityRunning else { return .activityGone }
        guard let trip = i.follow?.trip, trip.located else { return .notLocated }
        guard trip.stopped == nil else { return .stopped }
        guard let p = i.departure, i.now < p else { return .departed }
        guard i.now < trip.startedAt.addingTimeInterval(Double(LiveConstants.tripCapMinutes) * 60) else { return .cap }
        guard i.switchOn else { return .switchOff }
        guard i.precise else { return .notPrecise }
        guard i.activitiesEnabled else { return .activitiesOff }
        return nil
    }

    /// Whether a trip On my way starts can read location: the switch, a
    /// precise grant, a walk or drive, and an iPhone (owner decision 14: no
    /// trips with location on iPad). Otherwise it is a trip without location.
    public static func canLocate(switchOn: Bool, precise: Bool, mode: TravelMode?, phone: Bool) -> Bool {
        switchOn && precise && mode != nil && phone
    }
}

/// The way of getting there a trip reads location for: walk or drive, from the
/// setting; `auto` follows the estimate the main screen chose; anything else
/// (bike, transit, other, a terminal with its own time) has none.
public enum LiveTripMode {
    public static func mode(gettingThere: String, ownTime: Bool, chosen: TravelMode?) -> TravelMode? {
        guard !ownTime else { return nil }
        switch GettingThere(setting: gettingThere) {
        case .walk: return .walk
        case .drive: return .drive
        case .auto: return chosen
        case .other: return nil
        }
    }
}

/// Turns each fix into the engine's `LiveHere`, at most once every
/// `LiveConstants.cannotSpacingSeconds` (the `agrees` spacing), keeping the
/// previous band per terminal for `agrees`. In memory only.
public struct LiveTripBands: Sendable, LocationRedacted {
    public static let redactedName = "LiveTripBands"
    public let from: String
    public let to: String
    public let mode: TravelMode
    private var previous: [String: TravelBand] = [:]
    private var lastAt: Date?

    public init(from: String, to: String, mode: TravelMode) { self.from = from; self.to = to; self.mode = mode }

    /// Whether a fix observed then should be evaluated (20 s after the last one evaluated).
    public func due(_ observedAt: Date) -> Bool {
        guard let lastAt else { return true }
        return observedAt.timeIntervalSince(lastAt) >= Double(LiveConstants.cannotSpacingSeconds)
    }

    /// The engine's input for a fix: the band to FROM and the one to TO (the other-end rule).
    public mutating func here(table: TravelTable?, fix: HereFix, now: Date) -> LiveHere {
        lastAt = min(fix.observedAt, now)
        let demo = TravelDemo(table: table?.synthetic == true, location: fix.injected)
        let main = band(table, terminal: from, fix: fix, now: now)
        let other = band(table, terminal: to, fix: fix, now: now)
        guard let b = main.band else {
            return LiveHere(mode: mode, status: .off, offReason: main.off ?? .noFix, other: other.band, demo: demo)
        }
        return LiveHere(mode: mode, status: .band, band: b, other: other.band, demo: demo)
    }

    /// Before the first fix lands.
    public var pending: LiveHere { LiveHere(mode: mode, status: .pending) }

    private mutating func band(_ table: TravelTable?, terminal: String, fix: HereFix, now: Date) -> (band: LiveBand?, off: TravelOffReason?)
    {
        let last = previous[terminal].flatMap { $0.usable(mode, now: now) ? $0 : nil }
        let result = Travel.band(table: table, terminal: terminal, mode: mode.accessMode, fix: fix, now: now, parking: nil, previous: last)
        guard let b = result.band, let t = table?.terminals[terminal] else { return (nil, result.offReason) }
        previous[terminal] = b
        let floor = Pace.bandFloor(
            mode: mode, loMinutes: b.loMinutes, hiMinutes: b.hiMinutes, reachMinutes: b.reachMinutes,
            crossingDelayMinutes: t.crossingDelayMinutes, approachDelayMinutes: t.approachDelayMinutes,
            parkingMinutes: mode == .drive ? t.parkAndWalkMinutes : nil)
        let agrees =
            last.map {
                WBTime.millis($0.observedAt) <= WBTime.millis(b.observedAt) - Int64(TravelConstants.agreeOlderSeconds) * 1000
                    && abs($0.reachMinutes - b.reachMinutes) <= TravelConstants.agreeReachMinutes
            } ?? false
        return (
            LiveBand(
                loMinutes: b.loMinutes, hiMinutes: b.hiMinutes, reachMinutes: b.reachMinutes, floorMinutes: floor, observedAt: b.observedAt,
                confident: b.confident, precise: fix.accuracyMeters <= TravelConstants.preciseAccuracyMeters, agrees: agrees),
            nil
        )
    }
}

/// Debug-only scripted trips for demo mode, screenshots and UI tests (never
/// OS location): a band chosen so the engine gives the named claim for the
/// followed boat at `now`, tagged `Demo location` and `Demo travel times`.
public enum LiveDemoTrip: String, CaseIterable, Sendable {
    case onTrack, close, cannot, arrived

    /// `face` is the content without location at `now` (its be-there-by and end).
    public func scripted(face: LiveFace, now: Date) -> (LiveHere, LiveMemory) {
        let toG = max(0, Int(face.beThereBy.timeIntervalSince(now) / 60))
        let toR = max(0, Int(face.endAt.timeIntervalSince(now) / 60))
        let demo = TravelDemo(table: true, location: true)
        func band(lo: Int, hi: Int, reach: Int) -> LiveBand {
            LiveBand(
                loMinutes: lo, hiMinutes: hi, reachMinutes: reach, floorMinutes: min(hi, lo + TravelConstants.layer(.walk).agePadMinutes),
                observedAt: now, confident: true, precise: true, agrees: true)
        }
        switch self {
        case .onTrack:
            let hi = max(1, toG - 2)
            return (
                LiveHere(mode: .walk, status: .band, band: band(lo: max(0, hi - 5), hi: hi, reach: max(0, hi - 7)), demo: demo),
                LiveMemory()
            )
        case .close:
            let hi = toG + 3
            let reach = max(0, min(toR - 2, hi - 4))
            return (LiveHere(mode: .walk, status: .band, band: band(lo: reach + 1, hi: hi, reach: reach), demo: demo), LiveMemory())
        case .cannot:
            let reach = toR + 4
            let seen = LiveMemory.Seen(sailingId: face.sailingId, observedAt: now.addingTimeInterval(-30))
            return (
                LiveHere(mode: .walk, status: .band, band: band(lo: reach + 2, hi: reach + 10, reach: reach), demo: demo),
                LiveMemory(cannotSeen: seen)
            )
        case .arrived:
            return (LiveHere(mode: .walk, status: .band, band: band(lo: 0, hi: 3, reach: 0), demo: demo), LiveMemory())
        }
    }
}
