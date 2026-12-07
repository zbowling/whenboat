import Foundation

// A trip's location (docs/domain/live-activity.md, owner decision
// 2026-12-06): continuous updates, only while a trip the rider started with
// On my way runs, only in WhenBoat, and only after `LiveTripGate` passes. The
// fixes stay in memory, as every other fix does.

/// The OS adapter's continuous updates for a trip (CoreLocation's background
/// activity session and live updates, in `CoreLocationProvider` only). The
/// one-shot `LocationProvider` stays the only source for the main screen.
@MainActor
public protocol TripLocationSource: AnyObject {
    /// Starts the trip's updates; each fix arrives on the main actor.
    func startTrip(mode: TravelMode, onFix: @escaping @MainActor (HereFix) -> Void)
    /// Ends them, and the background session with them.
    func stopTrip()
}

extension HereController {
    /// The travel table a trip's bands read (loaded once, as for the main screen).
    public var tripTable: TravelTable? { currentTable() }

    /// The adapter's continuous updates, when it has them (never the demo location).
    public var tripSource: (any TripLocationSource)? { provider as? any TripLocationSource }

    /// `Estimate from my location` is on and the grant is When In Use with precise location.
    public var tripMayLocate: Bool { available && enabled && permission == .granted(precise: true) }
}
