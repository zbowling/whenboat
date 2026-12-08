import Foundation

// Optional manual access-time helpers. Never uses coordinates or straight-line
// distance. Pinned by service/fixtures/estimates/cases.json.

public struct WalkEstimate: Hashable, Sendable {
    public enum Kind: String, Sendable { case range, single, askMinutes }
    public var kind: Kind
    public var minMinutes: Int?
    public var maxMinutes: Int?
    public var text: String
}

public enum AccessEstimator {
    public static let comfortableKmh = 4
    public static let briskKmh = 5
    static let maxWalkMeters = 10_000

    static func ceilMinutes(_ meters: Int, _ kmh: Int) -> Int { (meters * 60 + kmh * 1000 - 1) / (kmh * 1000) }
    static func km(_ meters: Int) -> String { String(format: "%.1f", Double(meters / 100) / 10) }

    /// `straightLineMeters` is accepted only to make the trap explicit: it is ignored.
    public static func walk(pathMeters: Int?, paceKmh: Int?, straightLineMeters: Int? = nil, lang: String = "en") -> WalkEstimate {
        guard let meters = pathMeters, meters > 0, meters <= maxWalkMeters else {
            return WalkEstimate(kind: .askMinutes, minMinutes: nil, maxMinutes: nil, text: L10n.tr(lang, "estimate.askMinutes"))
        }
        if let pace = paceKmh, pace > 0 {
            let m = ceilMinutes(meters, pace)
            return WalkEstimate(
                kind: .single, minMinutes: m, maxMinutes: m,
                text: L10n.tr(lang, "estimate.single", ["n": "\(m)", "km": km(meters), "kmh": "\(pace)"]))
        }
        let lo = ceilMinutes(meters, briskKmh), hi = ceilMinutes(meters, comfortableKmh)
        return WalkEstimate(
            kind: .range, minMinutes: lo, maxMinutes: hi,
            text: L10n.tr(
                lang, "estimate.range",
                ["lo": "\(lo)", "hi": "\(hi)", "km": km(meters), "slow": "\(comfortableKmh)", "fast": "\(briskKmh)"]))
    }

    public static func total(
        mode: AccessMode, minutes: Int, includesParkingAndWalk: Bool?, parkingAndWalkMinutes: Int?
    ) -> (totalMinutes: Int, needsParkingAnswer: Bool) {
        guard mode == .drive else { return (minutes, false) }
        guard let includes = includesParkingAndWalk else { return (minutes, true) }
        return (minutes + (includes ? 0 : (parkingAndWalkMinutes ?? 0)), false)
    }

    /// Suggests a value from stopwatch samples: the median, rounded up.
    public static func suggestion(fromSamples seconds: [Int]) -> Int? {
        guard !seconds.isEmpty else { return nil }
        let sorted = seconds.sorted()
        let mid = sorted.count / 2
        let median = sorted.count % 2 == 1 ? Double(sorted[mid]) : Double(sorted[mid - 1] + sorted[mid]) / 2
        return Int((median / 60).rounded(.up))
    }
}
