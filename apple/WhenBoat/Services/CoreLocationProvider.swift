#if os(iOS)
import CoreLocation
import Foundation
import WhenBoatKit

/// CoreLocation behind `LocationProvider` (docs/domain/travel-time.md, the
/// Apple row of "Opt-in and permissions"), iPhone and iPad only: When In Use
/// only, never background location; one `requestLocation()` per fix, never
/// continuous updates; walk asks ten metres, drive a hundred, and the one
/// retry after a `rough` fix the best. No `NSLocationDefaultAccuracyReduced`
/// and no temporary full accuracy: under Approximate Location there is no
/// estimate.
///
/// `CLLocation` never leaves this file. A fix leaves as plain numbers
/// (`HereFix.reading`): its age measured on the real clock
/// (`WBClock.system`, never `Date()` here) and stamped on the app's injected
/// one. Nothing here logs, prints or stores a position.
@MainActor
final class CoreLocationProvider: NSObject, LocationProvider, @preconcurrency CLLocationManagerDelegate {
    private let manager = CLLocationManager()
    /// The app's instant (pinned under `-WBFixedNow`).
    private let clock: WBClock
    private var permissionWaiters: [CheckedContinuation<LocationPermission, Never>] = []
    private var fixWaiter: CheckedContinuation<HereFix?, Never>?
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
        finish(nil)
        switch accuracy {
        case .nearestTenMeters: manager.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
        case .hundredMeters: manager.desiredAccuracy = kCLLocationAccuracyHundredMeters
        case .best: manager.desiredAccuracy = kCLLocationAccuracyBest
        }
        return await withCheckedContinuation { c in
            fixWaiter = c
            manager.requestLocation()
            self.timeout = Task { [weak self] in
                try? await Task.sleep(for: timeout)
                guard !Task.isCancelled else { return }
                self?.finish(nil)
            }
        }
    }

    func cancel() { finish(nil) }

    /// Hands the waiting caller its fix (or none) and stops the request.
    private func finish(_ fix: HereFix?) {
        timeout?.cancel()
        timeout = nil
        guard let waiter = fixWaiter else { return }
        fixWaiter = nil
        // Also ends a pending `requestLocation()`.
        manager.stopUpdatingLocation()
        waiter.resume(returning: fix)
    }

    // MARK: CLLocationManagerDelegate (delivered on the main thread, where the manager was made)

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard fixWaiter != nil, let l = locations.last else { return }
        finish(
            HereFix.reading(
                latitude: l.coordinate.latitude, longitude: l.coordinate.longitude, horizontalAccuracy: l.horizontalAccuracy,
                speed: l.speed, timestamp: l.timestamp, now: clock.now(), system: WBClock.system.now()))
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: any Error) {
        // No fix (`noFix`); the error itself is never logged.
        finish(nil)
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
#endif
