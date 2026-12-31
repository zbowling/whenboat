// Sends what the rider chose to share, one anonymous count at a time (docs/flows/sharing.md).

import Foundation

#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// Sends what the rider chose to share (`POST /v1/sharing`): a feature that
/// was used, once a day, and a rough distance at On my way. One thing per
/// request with no ID, so nothing sent can be tied to anything else. Best
/// effort: never queued, never tried again. The caller passes the kinds that
/// may be sent (`SharingChoice.sends`); off without `SharingChoice.available`.
public actor SharedCounts {
    /// `<day>` and the features already counted on it. Older days are forgotten.
    static let markerKey = "whenboat.shared.counted"
    /// The last month an open was counted, `YYYY-MM`.
    static let monthKey = "whenboat.shared.month"

    let url: URL
    let platform: String
    let appVersion: String
    let defaults: UserDefaults
    let session: URLSession
    let available: Bool

    /// `suiteName` selects where the once-a-day marker lives. Tests pass `available` to check the sending itself.
    public init(
        baseURL: URL, platform: String, appVersion: String, suiteName: String? = nil, session: URLSession = .shared,
        available: Bool = SharingChoice.available
    ) {
        url = baseURL.appendingPathComponent("v1/sharing")
        self.platform = platform
        self.appVersion = appVersion
        self.defaults = suiteName.flatMap(UserDefaults.init(suiteName:)) ?? .standard
        self.session = session
        self.available = available
    }

    /// `feature` was used on `today`, the region's local date. Marked before it is sent, so it counts at most
    /// once a day, and `openMonth` once a month.
    /// Flow: docs/flows/sharing.md#send-what-was-shared
    public func used(_ feature: SharedFeature, today: String, sends: [String]) async {
        guard available, sends.contains(SharedKind.features.rawValue), mark(feature, today) else { return }
        await post(["kind": "feature", "feature": feature.rawValue, "platform": platform, "appVersion": appVersion])
    }

    /// On my way was tapped for a boat from `terminal`, a straight line of `meters` away.
    public func leftFor(region: String, terminal: String, meters: Int64, sends: [String]) async {
        guard available, sends.contains(SharedKind.distance.rawValue) else { return }
        await post(["kind": "distance", "region": region, "terminal": terminal, "miles": SharedMiles.range(meters: meters)])
    }

    /// Reset: nothing is remembered.
    public static func forget(in defaults: UserDefaults) {
        defaults.removeObject(forKey: markerKey)
        defaults.removeObject(forKey: monthKey)
    }

    private func mark(_ feature: SharedFeature, _ today: String) -> Bool {
        if feature == .openMonth {
            let month = String(today.prefix(7))
            guard defaults.string(forKey: Self.monthKey) != month else { return false }
            defaults.set(month, forKey: Self.monthKey)
            return true
        }
        var counted = defaults.stringArray(forKey: Self.markerKey) ?? []
        if counted.first != today { counted = [today] }
        guard !counted.contains(feature.rawValue) else { return false }
        defaults.set(counted + [feature.rawValue], forKey: Self.markerKey)
        return true
    }

    private func post(_ fields: [String: Any]) async {
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONSerialization.data(withJSONObject: fields.merging(["schema": 1]) { old, _ in old })
        _ = try? await session.data(for: request)
    }
}
