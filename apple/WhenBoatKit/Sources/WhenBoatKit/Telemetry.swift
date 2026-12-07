import Foundation

/// Anonymous route counts (`POST /v1/telemetry`, docs/privacy/telemetry.md):
/// at most one event per terminal pair per day, no identifiers.
///
/// **Off in v1.** `Telemetry.available` is the build-time flag. Owner decision
/// 2026-12-06: "No telemetry in v1; opt-in later". While it is false, no
/// surface shows the switch or any copy about route counts, and `routeUsed`
/// neither writes a marker nor makes a request, whatever the stored settings
/// say. A later version may turn it on, as opt-in only:
/// `UserSettings.shareRouteCounts` is off until the rider turns it on.
public actor Telemetry {
    /// The build-time flag for anonymous route counts. False in v1: nothing is
    /// sent and nothing about route counts is shown, on any Apple surface.
    public static let available = false

    let baseURL: URL
    let platform: String
    let appVersion: String
    let defaults: UserDefaults
    let session: URLSession
    let available: Bool

    /// `suiteName` selects where the once-a-day markers live (nil = standard
    /// defaults). `available` is the build's flag; tests pass true to check
    /// the opt-in path itself.
    public init(
        baseURL: URL, platform: String, appVersion: String, suiteName: String? = nil, session: URLSession = .shared,
        available: Bool = Telemetry.available
    ) {
        self.baseURL = baseURL; self.platform = platform; self.appVersion = appVersion
        self.defaults = suiteName.flatMap(UserDefaults.init(suiteName:)) ?? .standard
        self.session = session
        self.available = available
    }

    /// Prefix of the once-a-day markers (`<prefix><region>.<from>.<to>` = date).
    /// Reset removes them, and so does launch while the flag is off (an
    /// earlier build may have left some).
    public static let markerPrefix = "whenboat.telemetry.sent."

    /// The two terminals of a pair in one fixed order, whichever way it was travelled.
    static func unordered(_ a: String, _ b: String) -> (String, String) { a <= b ? (a, b) : (b, a) }

    /// Removes every once-a-day marker from `defaults`.
    public static func removeMarkers(from defaults: UserDefaults) {
        for key in defaults.dictionaryRepresentation().keys where key.hasPrefix(markerPrefix) {
            defaults.removeObject(forKey: key)
        }
    }

    /// Counts the route once today, only when this build has route counts
    /// (`available`) and the rider turned them on (`enabled`, from
    /// `UserSettings.shareRouteCounts`). The pair is unordered (the two
    /// terminals in a fixed order) and carries no source, so a count never
    /// says which way the rider went or whether location chose the trip
    /// (commute-model.md, Privacy).
    public func routeUsed(region: String, between a: String, and b: String, today: String, enabled: Bool) async {
        guard available, enabled else { return }
        let (from, to) = Self.unordered(a, b)
        let key = "\(Self.markerPrefix)\(region).\(from).\(to)"
        guard defaults.string(forKey: key) != today else { return }
        defaults.set(today, forKey: key)
        let body: [String: Any] = [
            "schema": 1, "platform": platform, "appVersion": appVersion,
            "events": [["type": "route", "region": region, "from": from, "to": to]],
        ]
        var req = URLRequest(url: baseURL.appendingPathComponent("v1/telemetry"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: body)
        _ = try? await session.data(for: req)
    }
}
