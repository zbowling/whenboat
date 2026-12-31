import Foundation

/// Another way the rider could get to the terminal (`Here.ways`), the minutes
/// a tap on it would start from, and its band's fix time. In memory only,
/// redacted when printed.
/// Rules: docs/domain/leave-time.md "A boat still in port".
public struct OtherWay: Hashable, Sendable, LocationRedacted {
    public static let redactedName = "OtherWay"
    public var mode: TravelMode
    public var minutes: Int
    public var observedAt: Date

    public init(mode: TravelMode, minutes: Int, observedAt: Date) {
        self.mode = mode; self.minutes = minutes; self.observedAt = observedAt
    }

    /// Usable while `now − observedAt ≤ maxAge(mode)`, as a band.
    public func usable(now: Date) -> Bool {
        WBTime.millis(now) - WBTime.millis(observedAt) <= Int64(TravelConstants.layer(mode).maxAgeSeconds) * 1000
    }

    /// The first instant it isn't usable: `observedAt + maxAge + 1 ms`.
    public var expiry: Date { observedAt.addingTimeInterval(Double(TravelConstants.layer(mode).maxAgeSeconds) + 0.001) }
}
