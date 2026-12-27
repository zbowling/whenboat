#if os(iOS)
import CoreLocation
import Foundation
import WhenBoatKit

/// CoreLocation behind `LocationProvider` (docs/domain/travel-time.md, the
/// Apple row of "Opt-in and permissions"), iPhone and iPad only: When In Use
/// only; walk and bike ask ten metres, drive a hundred, and the one retry the
/// best (`HereController` asks it after a `rough` fix, and, finding the
/// terminal, after one over 30 m near close terminals). One fix reads
/// `startUpdatingLocation()` until a reading is enough (`FixReadings`) or the
/// timeout, then stops: `requestLocation()` says nothing until its one final
/// reading, and the rougher ones before it already give a distance (`early`).
/// A fix is a reading taken after it was asked for (`HereFix.taken`, as the
/// web's `maximumAge: 0`): Core Location's cached reading, which it hands over
/// first, is skipped. After an error the updates start again a second later
/// while the precise grant stands: right after the prompt, Core Location can
/// answer with one.
/// No `NSLocationDefaultAccuracyReduced` and no temporary full accuracy:
/// under Approximate Location there is no estimate.
///
/// The one exception (docs/domain/live-activity.md):
/// a trip the rider started with On my way reads continuous updates, also in
/// the background, through a `CLBackgroundActivitySession` and
/// `CLLocationUpdate.liveUpdates` (`TripLocationSource`). The app's
/// `LiveTripController` starts it only from a rider's tap and only after its
/// gate passes, and stops it when the gate fails. Still When In Use only.
///
/// `CLLocation` never leaves this file. A fix leaves as plain numbers
/// (`HereFix.reading`): its age measured on the real clock
/// (`WBClock.system`, never `Date()` here) and stamped on the app's injected
/// one. Nothing here logs, prints or stores a position.
@MainActor
final class CoreLocationProvider: NSObject, LocationProvider, @preconcurrency CLLocationManagerDelegate {
    private let manager = CLLocationManager()
    #if !WOODSTOCK
    /// A trip's background session and its updates (nil outside a trip; WhenBoat only).
    fileprivate var tripSession: CLBackgroundActivitySession?
    fileprivate var tripUpdates: Task<Void, Never>?
    #endif
    /// The app's instant (pinned under `-WBFixedNow`).
    private let clock: WBClock
    private var permissionWaiters: [CheckedContinuation<LocationPermission, Never>] = []
    private var fixWaiter: CheckedContinuation<HereFix?, Never>?
    /// When the pending fix was asked for, on the real clock: readings from before it are never its answer.
    private var askedAt: Date?
    /// The pending fix's new readings, and who wants the ones before the answer.
    private var readings: FixReadings?
    private var early: (@MainActor (HereFix) -> Void)?
    /// Ends the ask with the best reading so far (`FixReadings.settleSeconds`).
    private var settle: Task<Void, Never>?
    /// The updates' next start after an error.
    private var retry: Task<Void, Never>?
    private var timeout: Task<Void, Never>?
    var onPermissionChange: (@MainActor () -> Void)?
    var injected: Bool { false }

    init(clock: WBClock) {
        self.clock = clock
        super.init()
        manager.delegate = self
    }

    var permission: LocationPermission {
        switch manager.authorizationStatus {
        case .notDetermined: return .notDetermined
        case .authorizedWhenInUse, .authorizedAlways: return .granted(precise: manager.accuracyAuthorization == .fullAccuracy)
        case .denied, .restricted: return .denied
        @unknown default: return .denied
        }
    }

    func requestPermission() async -> LocationPermission {
        guard manager.authorizationStatus == .notDetermined else { return permission }
        return await withCheckedContinuation { c in
            permissionWaiters.append(c)
            manager.requestWhenInUseAuthorization()
        }
    }

    func fix(accuracy: LocationAccuracy, timeout: Duration) async -> HereFix? {
        await fix(accuracy: accuracy, timeout: timeout, early: { _ in })
    }

    func fix(accuracy: LocationAccuracy, timeout: Duration, early: @escaping @MainActor (HereFix) -> Void) async -> HereFix? {
        finish(nil)
        switch accuracy {
        case .nearestTenMeters: manager.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
        case .hundredMeters: manager.desiredAccuracy = kCLLocationAccuracyHundredMeters
        case .best: manager.desiredAccuracy = kCLLocationAccuracyBest
        }
        return await withCheckedContinuation { c in
            fixWaiter = c
            askedAt = WBClock.system.now()
            readings = FixReadings(accuracy: accuracy)
            self.early = early
            manager.startUpdatingLocation()
            settle = Task { [weak self] in
                try? await Task.sleep(for: .seconds(FixReadings.settleSeconds))
                guard !Task.isCancelled, let best = self?.readings?.best else { return }
                self?.finish(best)
            }
            self.timeout = Task { [weak self] in
                try? await Task.sleep(for: timeout)
                guard !Task.isCancelled else { return }
                self?.finish(self?.readings?.best)
            }
        }
    }

    func cancel() { finish(nil) }

    /// Hands the waiting caller its fix (or none) and stops the request.
    private func finish(_ fix: HereFix?) {
        timeout?.cancel()
        timeout = nil
        settle?.cancel()
        settle = nil
        retry?.cancel()
        retry = nil
        readings = nil
        early = nil
        guard let waiter = fixWaiter else { return }
        fixWaiter = nil
        askedAt = nil
        manager.stopUpdatingLocation()
        waiter.resume(returning: fix)
    }

    /// The updates started again a second later, for the fix asked for at
    /// `asked`; its timeout keeps running from the ask.
    private func askAgain(_ asked: Date) {
        retry?.cancel()
        retry = Task { [weak self] in
            try? await Task.sleep(for: .seconds(1))
            guard !Task.isCancelled, let self, self.fixWaiter != nil, self.askedAt == asked else { return }
            self.manager.stopUpdatingLocation()
            self.manager.startUpdatingLocation()
        }
    }

    // MARK: CLLocationManagerDelegate (delivered on the main thread, where the manager was made)

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard fixWaiter != nil, let asked = askedAt else { return }
        let system = WBClock.system.now()
        // Readings from before the ask (Core Location's cache), and ones with no accuracy, are skipped: the next one comes.
        guard let l = locations.last(where: { HereFix.taken(at: $0.timestamp, forAskAt: asked) }),
            let reading = HereFix.reading(
                latitude: l.coordinate.latitude, longitude: l.coordinate.longitude, horizontalAccuracy: l.horizontalAccuracy,
                speed: l.speed, timestamp: l.timestamp, now: clock.now(), system: system)
        else { return }
        if readings?.take(reading, elapsed: system.timeIntervalSince(asked)) == true {
            finish(readings?.best)
        } else {
            early?(reading)
        }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: any Error) {
        // The error itself is never logged. Without a precise grant there is no fix to wait for (`noFix`).
        guard fixWaiter != nil, let asked = askedAt else { return }
        if permission.asksAgainAfterError { askAgain(asked) } else { finish(nil) }
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        if manager.authorizationStatus != .notDetermined {
            let p = permission
            let waiters = permissionWaiters
            permissionWaiters = []
            for w in waiters { w.resume(returning: p) }
        }
        onPermissionChange?()
    }
}

#if !WOODSTOCK
// MARK: A trip (TripLocationSource), WhenBoat only: Woodstock has no trips (decision 13b).

extension CoreLocationProvider: TripLocationSource {
    /// Navigation-grade updates for a drive; `.fitness` for a walk and a ride
    /// (travel-time.md "The commute model and On my way (bike)"; whether
    /// `.otherNavigation` paces either better is probe P1).
    func startTrip(mode: TravelMode, onFix: @escaping @MainActor (HereFix) -> Void) {
        stopTrip()
        tripSession = CLBackgroundActivitySession()
        let configuration: CLLocationUpdate.LiveConfiguration = mode == .drive ? .automotiveNavigation : .fitness
        let clock = clock
        tripUpdates = Task { @MainActor in
            do {
                for try await update in CLLocationUpdate.liveUpdates(configuration) {
                    if Task.isCancelled { break }
                    guard let l = update.location,
                        let fix = HereFix.reading(
                            latitude: l.coordinate.latitude, longitude: l.coordinate.longitude, horizontalAccuracy: l.horizontalAccuracy,
                            speed: l.speed, timestamp: l.timestamp, now: clock.now(), system: WBClock.system.now())
                    else { continue }
                    onFix(fix)
                }
            } catch {
                // No fix; the error itself is never logged. The claim expires on its own.
            }
        }
    }

    func stopTrip() {
        tripUpdates?.cancel()
        tripUpdates = nil
        tripSession?.invalidate()
        tripSession = nil
    }
}
#endif
#endif
