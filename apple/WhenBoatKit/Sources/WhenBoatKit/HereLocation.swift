import Foundation

// The platform's side of "from where you are" (docs/domain/travel-time.md,
// "Input" and "Opt-in and permissions"): what the OS allows, the one-shot fix
// behind a protocol injected like `WBClock`, the adapter's conversion to plain
// numbers, and the debug-injected demo location. WhenBoatKit never imports
// CoreLocation: the iPhone and iPad apps' adapter (CoreLocationProvider)
// hands over a `HereFix`, and `CLLocation` never leaves it.

/// What the OS allows for location: When In Use only, never background.
public enum LocationPermission: Hashable, Sendable {
    /// Not asked yet, or an "Allow Once" grant that has lapsed.
    case notDetermined
    /// Denied, restricted, or Location Services off for the whole device.
    case denied
    /// When In Use (or Allow Once, for this visit); `precise` is false under
    /// Approximate Location, which never gives an estimate.
    case granted(precise: Bool)

    /// Whether a request that ended in an error is made again until its
    /// timeout: only while a fix could still come. A refusal ends it at once.
    public var asksAgainAfterError: Bool { self == .granted(precise: true) }
}

/// The accuracy a one-shot fix asks for (travel-time.md, the Apple row of
/// "Opt-in and permissions").
public enum LocationAccuracy: String, Hashable, Sendable {
    /// Walk and bike: waterfront Wi-Fi is sparse, and a cell fix would be
    /// `rough` exactly where barriers matter (a bike's arrival needs a
    /// precise fix too).
    case nearestTenMeters
    /// Drive.
    case hundredMeters
    /// The one retry after a `rough` fix.
    case best

    /// A reading this accurate ends the ask: `precise` for a walk or a bike, as on Android.
    var enoughMeters: Double {
        switch self {
        case .hundredMeters: 100
        case .nearestTenMeters, .best: TravelConstants.preciseAccuracyMeters
        }
    }

    /// The first attempt's accuracy for `mode`.
    public static func first(_ mode: TravelMode) -> Self { mode == .drive ? .hundredMeters : .nearestTenMeters }
}

/// Where fixes come from: CoreLocation in the iPhone and iPad apps, the
/// injected demo location, or a fake in tests. Fixes are one-shot, never
/// continuous updates, and only the app's main screen asks for one.
@MainActor
public protocol LocationProvider: AnyObject {
    /// The OS's answer as it stands. Reading it never raises a prompt.
    var permission: LocationPermission { get }
    /// True for the debug-injected location (`Demo location`): it calls no
    /// OS location API.
    var injected: Bool { get }
    /// Called when the OS's answer changes (iOS Settings, a lapsed Allow Once).
    var onPermissionChange: (@MainActor () -> Void)? { get set }
    /// Asks for When In Use. Only the Settings switch calls it, and it returns
    /// once the OS has answered.
    func requestPermission() async -> LocationPermission
    /// One fix, or nil when none came (no accuracy, the timeout, `cancel`, or
    /// an error without a precise grant: `asksAgainAfterError`).
    func fix(accuracy: LocationAccuracy, timeout: Duration) async -> HereFix?
    /// The same, handing `early` each new reading that isn't the answer yet:
    /// a rougher one can show the distance while a sharper one comes.
    func fix(accuracy: LocationAccuracy, timeout: Duration, early: @escaping @MainActor (HereFix) -> Void) async -> HereFix?
    /// Ends a pending fix (the screen went away).
    func cancel()
}

extension LocationProvider {
    /// A provider that gives one reading has none to hand over early.
    public func fix(accuracy: LocationAccuracy, timeout: Duration, early: @escaping @MainActor (HereFix) -> Void) async -> HereFix? {
        await fix(accuracy: accuracy, timeout: timeout)
    }
}

/// The new readings of one ask, and when they are enough
/// (docs/domain/travel-time.md "Opt-in and permissions"): the first within
/// `accuracy.enoughMeters`, or, `settleSeconds` after the ask, the most
/// accurate so far. A phone indoors may never get a precise one.
public struct FixReadings: Sendable {
    public static let settleSeconds: TimeInterval = 8
    let accuracy: LocationAccuracy
    /// The most accurate reading so far: the answer when the ask ends.
    public private(set) var best: HereFix?

    public init(accuracy: LocationAccuracy) { self.accuracy = accuracy }

    /// Whether `reading`, `elapsed` seconds after the ask, ends it.
    public mutating func take(_ reading: HereFix, elapsed: TimeInterval) -> Bool {
        if best.map({ reading.accuracyMeters <= $0.accuracyMeters }) ?? true { best = reading }
        return reading.accuracyMeters <= accuracy.enoughMeters || elapsed >= Self.settleSeconds
    }
}

extension HereFix {
    /// The platform adapter's conversion (travel-time.md "Input"): degrees to
    /// integer microdegrees with `⌊deg × 1e6 + 0.5⌋`; the fix's age measured on
    /// the real clock (`system` is `WBClock.system.now()`, never `Date()` in
    /// the adapter) and passed unclamped, so `observedAt = now − age` on the
    /// app's injected clock (under `-WBFixedNow` the pinned instant, with the
    /// real age; a negative age gives a future `observedAt` and the engine
    /// decides); speed nil when the OS says it's unknown (negative). Nil
    /// (`noFix`) without a usable accuracy: none, ≤ 0, or Apple's negative.
    public static func reading(
        latitude: Double, longitude: Double, horizontalAccuracy: Double, speed: Double, timestamp: Date, now: Date, system: Date,
        injected: Bool = false
    ) -> Self? {
        guard horizontalAccuracy.isFinite, horizontalAccuracy > 0, latitude.isFinite, longitude.isFinite,
            abs(latitude) <= 90, abs(longitude) <= 180
        else { return nil }
        let age = system.timeIntervalSince(timestamp)
        return Self(
            latE6: microdegrees(latitude), lonE6: microdegrees(longitude), accuracyMeters: horizontalAccuracy,
            speedMps: speed.isFinite && speed >= 0 ? speed : nil, observedAt: now.addingTimeInterval(-age), injected: injected)
    }

    /// Whether a reading taken at `timestamp` may answer a fix asked for at
    /// `asked` (both on the real clock, `WBClock.system`): only one taken at or
    /// after the ask, as the web board's `maximumAge: 0` and Android's
    /// provider. A reading the OS had before the ask (its cache) is never a
    /// fix: the confirming fix 20 s after the first would otherwise be the
    /// first reading again and could never confirm a terminal in `nearHold`
    /// (Android's `Finding your terminal…` then `Couldn't find you just now`,
    /// versionCode 3).
    public static func taken(at timestamp: Date, forAskAt asked: Date) -> Bool { timestamp >= asked }

    /// `⌊deg × 1e6 + 0.5⌋`.
    static func microdegrees(_ degrees: Double) -> Int { Int((degrees * 1e6 + 0.5).rounded(.down)) }
}

/// The debug-injected location, and demo mode's: no OS location API is ever
/// called, and every fix is labelled `Demo location` (invariant 6). The
/// launch argument `-WBFixedLocation <latE6>,<lonE6>,<accuracy>` (Debug
/// builds) puts it anywhere; `denied` and `approximate` stand for those
/// answers from the OS, for screenshots of the Settings status rows.
@MainActor
public final class InjectedLocationProvider: LocationProvider {
    public enum Spec: Hashable, Sendable, CustomStringConvertible, CustomDebugStringConvertible, CustomReflectable {
        case at(latE6: Int, lonE6: Int, accuracyMeters: Double)
        case denied
        case approximate

        /// `37812345,-122276543,10`, `denied` or `approximate`; nil otherwise.
        public static func parse(_ argument: String) -> Self? {
            switch argument {
            case "denied": return .denied
            case "approximate": return .approximate
            default:
                let parts = argument.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }
                guard parts.count == 3, let lat = Int(parts[0]), let lon = Int(parts[1]), let acc = Double(parts[2]),
                    abs(lat) <= 90_000_000, abs(lon) <= 180_000_000, acc.isFinite, acc > 0
                else { return nil }
                return .at(latE6: lat, lonE6: lon, accuracyMeters: acc)
            }
        }

        // A position is printed nowhere, even a demo one.
        public var description: String {
            switch self {
            case .at: "Fix(redacted)"
            case .denied: "denied"
            case .approximate: "approximate"
            }
        }
        public var debugDescription: String { description }
        public var customMirror: Mirror { Mirror(self, children: [], displayStyle: .enum) }
    }

    private let spec: Spec
    private let clock: WBClock
    public var onPermissionChange: (@MainActor () -> Void)?
    public var injected: Bool { true }

    /// Fixes are stamped `observedAt = clock.now()` (age 0).
    public init(_ spec: Spec, clock: WBClock) {
        self.spec = spec
        self.clock = clock
    }

    public var permission: LocationPermission {
        switch spec {
        case .at: .granted(precise: true)
        case .denied: .denied
        case .approximate: .granted(precise: false)
        }
    }

    public func requestPermission() async -> LocationPermission { permission }

    public func fix(accuracy: LocationAccuracy, timeout: Duration) async -> HereFix? {
        guard case .at(let lat, let lon, let acc) = spec else { return nil }
        return HereFix(latE6: lat, lonE6: lon, accuracyMeters: acc, speedMps: nil, observedAt: clock.now(), injected: true)
    }

    public func cancel() {}
}
