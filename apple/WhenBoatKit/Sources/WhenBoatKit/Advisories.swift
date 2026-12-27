import Foundation

// Advisory banners: which notice a view shows (docs/domain/advisories.md).
// Pinned by service/fixtures/advisories/cases.json (`hashVectors`,
// `dismissKeys`, `routeIds`, `cases`).
//
// The input is the cached GET /alerts list exactly as received: hand-written
// WhenBoat advisories (`source: "whenboat"`) and operator alerts. Items are
// validated one by one here, so one bad item never hides the others. An
// advisory is a banner only: nothing here touches the answer, the rows or
// reminders. Header and description are the author's words, shown verbatim;
// every other string comes from this file.

/// Any JSON value, decoded without assuming a shape. The cached `/alerts`
/// items stay exactly as received and are checked one by one at selection.
public enum JSONValue: Codable, Hashable, Sendable {
    case null
    case bool(Bool)
    case number(Double)
    case string(String)
    case array([Self])
    case object([String: Self])

    public init(from decoder: any Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() {
            self = .null
        } else if let b = try? c.decode(Bool.self) {
            self = .bool(b)
        } else if let n = try? c.decode(Double.self) {
            self = .number(n)
        } else if let s = try? c.decode(String.self) {
            self = .string(s)
        } else if let a = try? c.decode([Self].self) {
            self = .array(a)
        } else {
            self = .object(try c.decode([String: Self].self))
        }
    }

    public func encode(to encoder: any Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .null: try c.encodeNil()
        case .bool(let b): try c.encode(b)
        case .number(let n): try c.encode(n)
        case .string(let s): try c.encode(s)
        case .array(let a): try c.encode(a)
        case .object(let o): try c.encode(o)
        }
    }

    public var string: String? { if case .string(let s) = self { s } else { nil } }
    public var array: [Self]? { if case .array(let a) = self { a } else { nil } }
    public var object: [String: Self]? { if case .object(let o) = self { o } else { nil } }
    /// The member `key` of an object (nil when absent or not an object).
    public subscript(key: String) -> Self? { object?[key] }
}

public enum AdvisorySource: String, Codable, Hashable, Sendable {
    case whenboat
    case `operator`
}

public enum AdvisoryGlyph: String, Codable, Hashable, Sendable {
    /// ⓘ, decorative.
    case info
    /// A circle with a slash (`nosign`), labelled `No service`: told apart by shape, not color.
    case noService
}

/// The view an advisory list is selected for.
public struct AdvisoryView: Hashable, Sendable {
    public var region: String
    public var from: String
    public var to: String
    /// The pair's route ids from every cached day file (`Advisories.pairRouteIds`).
    public var routeIds: [String]
    /// False on a pair none of whose operators has realtime
    /// (`BoardBuilder.operatorAlerts`): `source: operator` items are another
    /// operator's and are dropped before every other rule.
    public var operatorAlerts: Bool

    public init(region: String, from: String, to: String, routeIds: [String], operatorAlerts: Bool = true) {
        self.region = region; self.from = from; self.to = to; self.routeIds = routeIds
        self.operatorAlerts = operatorAlerts
    }
}

/// One visible notice, ready to lay out.
public struct AdvisoryItem: Hashable, Sendable {
    public var source: AdvisorySource
    public var id: String
    public var glyph: AdvisoryGlyph
    /// The author's (or operator's) sentence, verbatim.
    public var header: String
    /// Verbatim, or nil (list only).
    public var description: String?
    /// An `https://` URL with a host, or nil (the `Details` link).
    public var url: String?
    /// `WhenBoat advisory · updated 9:12 AM` or `San Francisco Bay Ferry alert`.
    public var attribution: String
    /// `{region}|{source}|{id}|{hash}`: unique within a view.
    public var dismissKey: String
}

public struct AdvisorySelection: Hashable, Sendable {
    /// Every visible item, banner first.
    public var list: [AdvisoryItem]
    public var more: Int
    /// `2 other notices`, or nil.
    public var moreLabel: String?
    /// The next instant the selection can change without a new fetch.
    public var nextChange: Date?

    public var banner: AdvisoryItem? { list.first }

    public static let none = Self(list: [], more: 0, moreLabel: nil, nextChange: nil)
}

public enum Advisories {
    /// Fixed words for the banner and the list (pinned by the fixture's `labels`).
    public static let moreLink = "Details"
    public static let dismiss = "Dismiss"
    public static let listTitle = "Notices for this route"
    public static let noServiceGlyph = "No service"

    /// The fixed words in `lang` (`moreLink`, `dismiss`, `listTitle`, `noServiceGlyph`).
    public struct FixedWords: Equatable, Sendable {
        public var moreLink, dismiss, listTitle, noServiceGlyph: String
    }

    public static func labels(_ lang: String = "en") -> FixedWords {
        FixedWords(
            moreLink: L10n.tr(lang, "advisory.more"), dismiss: L10n.tr(lang, "advisory.dismiss"),
            listTitle: L10n.tr(lang, "advisory.listTitle"), noServiceGlyph: L10n.tr(lang, "advisory.noService"))
    }

    /// A list nobody has confirmed for this long is not shown at all.
    public static let maxAge: TimeInterval = 48 * 3600

    /// The manifest's operator name when it lists exactly one operator, otherwise `Operator`.
    public static func operatorName(_ manifest: Manifest?) -> String {
        guard let m = manifest, m.operators.count == 1 else { return "Operator" }
        return m.operators[0].name
    }

    // MARK: Hashing and keys

    /// FNV-1a 32-bit over the UTF-8 bytes of `s`, as 8 lowercase hex digits.
    public static func fnv1a32(_ s: String) -> String {
        var h: UInt32 = 0x811c_9dc5
        for b in s.utf8 {
            h ^= UInt32(b)
            h = h &* 0x0100_0193
        }
        let hex = String(h, radix: 16)
        return String(repeating: "0", count: 8 - hex.count) + hex
    }

    /// `{region}|{source}|{id}|{hash}`; the hash covers header and description, as received.
    /// Flow: docs/flows/advisories.md#dismiss-it
    public static func dismissKey(region: String, source: AdvisorySource, id: String, header: String, description: String?) -> String {
        "\(region)|\(source.rawValue)|\(id)|\(fnv1a32("\(header)\u{0}\(description ?? "")"))"
    }

    /// `(source, id)` of a dismissal key (an id may itself contain `|`).
    public static func sourceAndId(ofKey key: String) -> String? {
        let parts = key.split(separator: "|", omittingEmptySubsequences: false)
        guard parts.count >= 4 else { return nil }
        return "\(parts[1])|\(parts[2..<(parts.count - 1)].joined(separator: "|"))"
    }

    /// The `(source, id)` of every item in a `/alerts` list (whatever else it
    /// holds): dismissal keys for anything else are dropped after a 200.
    public static func liveSourceIds(_ alerts: [JSONValue]) -> Set<String> {
        var out: Set<String> = []
        for a in alerts {
            guard let id = a["id"]?.string else { continue }
            out.insert("\(a["source"]?.string ?? AdvisorySource.operator.rawValue)|\(id)")
        }
        return out
    }

    // MARK: The viewed pair

    /// Sorted distinct `routeId` of every trip in any cached day file that
    /// visits `from` and later visits `to` (the board's sailing rule, whatever
    /// the pickup, drop-off or realtime status). Not limited to today: the
    /// water shuttle has no Monday trips, but Sunday's file still names its route.
    public static func pairRouteIds(days: some Sequence<DayFile>, from: String, to: String) -> [String] {
        var out: Set<String> = []
        for day in days {
            for trip in day.trips where !out.contains(trip.routeId) && BoardBuilder.visits(trip, from: from, to: to) {
                out.insert(trip.routeId)
            }
        }
        return out.sorted(by: codeUnitOrder)
    }

    /// Ascending by UTF-16 code unit, as on every platform.
    static func codeUnitOrder(_ a: String, _ b: String) -> Bool { a.utf16.lexicographicallyPrecedes(b.utf16) }

    // MARK: Validation

    struct Period {
        var start: Date?
        var end: Date?
        func contains(_ now: Date) -> Bool { (start.map { $0 <= now } ?? true) && (end.map { now < $0 } ?? true) }
    }

    struct Valid {
        var source: AdvisorySource
        var id: String
        var header: String
        var description: String?
        var url: String?
        var rank: Int
        var routes: [String]
        var terminals: [String]
        var periods: [Period]
        var updatedAt: Date?
    }

    static let rank0: Set<String> = ["NO_SERVICE"]
    static let rank1: Set<String> = ["REDUCED_SERVICE", "SIGNIFICANT_DELAYS", "DETOUR", "MODIFIED_SERVICE"]

    /// Whitespace as JavaScript's `\s` and `trim()` know it, so a header or URL
    /// is judged the same on every platform.
    static func isJSWhitespace(_ u: Unicode.Scalar) -> Bool {
        switch u.value {
        case 0x09...0x0D, 0x20, 0xA0, 0x1680, 0x2000...0x200A, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF: true
        default: false
        }
    }

    /// An RFC 3339 instant with `Z` or an offset: `YYYY-MM-DDThh:mm:ss`, an
    /// optional fraction, a real calendar day, hour 00–23, minute and second
    /// 00–59, offset hour 00–23 and minute 00–59. Nil otherwise: never rolled
    /// over, never read as local time.
    public static func instant(_ raw: String) -> Date? {
        let s = raw.uppercased()
        let u = Array(s.utf8)
        func digits(_ a: Int, _ n: Int) -> Int? {
            guard a + n <= u.count else { return nil }
            var v = 0
            for i in a..<(a + n) {
                guard u[i] >= 48, u[i] <= 57 else { return nil }
                v = v * 10 + Int(u[i] - 48)
            }
            return v
        }
        func at(_ i: Int, _ c: Character) -> Bool { i < u.count && u[i] == c.asciiValue! }
        guard let y = digits(0, 4), at(4, "-"), let mo = digits(5, 2), at(7, "-"), let d = digits(8, 2), at(10, "T"),
            let h = digits(11, 2), at(13, ":"), let mi = digits(14, 2), at(16, ":"), let se = digits(17, 2),
            h <= 23, mi <= 59, se <= 59, realDay(y, mo, d)
        else { return nil }
        var i = 19
        if at(i, ".") {
            i += 1
            let first = i
            while i < u.count, u[i] >= 48, u[i] <= 57 { i += 1 }
            guard i > first else { return nil }
        }
        if at(i, "Z") {
            i += 1
        } else if at(i, "+") || at(i, "-") {
            guard let oh = digits(i + 1, 2), at(i + 3, ":"), let om = digits(i + 4, 2), oh <= 23, om <= 59 else { return nil }
            i += 6
        } else {
            return nil
        }
        guard i == u.count else { return nil }
        return WBTime.parse(s)
    }

    /// A day that exists in the proleptic Gregorian calendar.
    static func realDay(_ y: Int, _ m: Int, _ d: Int) -> Bool {
        guard (1...12).contains(m) else { return false }
        let leap = (y % 4 == 0 && y % 100 != 0) || y % 400 == 0
        let days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]
        return (1...days).contains(d)
    }

    /// The `Details` link, or nil: `https://` (lowercase) followed directly by a
    /// host, no whitespace, `\` or control character anywhere, and a non-empty
    /// host when parsed. Checked on the text as received, so a link that only
    /// a forgiving parser could repair opens nowhere on any platform.
    public static func httpsURL(_ raw: String?) -> String? {
        guard let raw, raw.hasPrefix("https://") else { return nil }
        let afterScheme = raw.unicodeScalars.dropFirst(8)
        guard let first = afterScheme.first, !"/?#".unicodeScalars.contains(first) else { return nil }
        for u in raw.unicodeScalars where isJSWhitespace(u) || u == "\\" || u.value <= 0x1F || (0x7F...0x9F).contains(u.value) {
            return nil
        }
        guard let url = URL(string: raw), let host = url.host(percentEncoded: false), !host.isEmpty else { return nil }
        return raw
    }

    /// One item, or nil when it must be dropped (docs/domain/advisories.md, "Malformed data").
    static func validate(_ x: JSONValue) -> Valid? {
        guard let o = x.object, let id = o["id"]?.string, !id.isEmpty else { return nil }
        let source: AdvisorySource
        switch o["source"] {
        case nil, .null?: source = .operator
        case .string(let s)?:
            guard let known = AdvisorySource(rawValue: s) else { return nil }
            source = known
        default: return nil
        }
        guard let header = o["header"]?.string, header.unicodeScalars.contains(where: { !isJSWhitespace($0) }) else { return nil }
        guard let routes = strings(o["routes"]), let terminals = strings(o["terminals"]) else { return nil }
        guard let rawPeriods = o["activePeriods"]?.array else { return nil }
        var periods: [Period] = []
        for p in rawPeriods {
            guard let p = p.object, let start = bound(p["start"]), let end = bound(p["end"]) else { return nil }
            periods.append(Period(start: start, end: end))
        }
        let effect = o["effect"]?.string ?? ""
        let description = o["description"]?.string.flatMap { $0.isEmpty ? nil : $0 }
        return Valid(
            source: source, id: id, header: header, description: description, url: httpsURL(o["url"]?.string),
            rank: rank0.contains(effect) ? 0 : rank1.contains(effect) ? 1 : 2, routes: routes, terminals: terminals,
            periods: periods, updatedAt: o["updatedAt"]?.string.flatMap(instant))
    }

    /// An array of strings, or nil (missing, not an array, or holding a non-string).
    static func strings(_ x: JSONValue?) -> [String]? {
        guard let a = x?.array else { return nil }
        var out: [String] = []
        for v in a {
            guard let s = v.string else { return nil }
            out.append(s)
        }
        return out
    }

    /// A period boundary: `.some(nil)` for null or absent (unbounded), nil when unreadable.
    static func bound(_ x: JSONValue?) -> Date?? {
        switch x {
        case nil, .null?: return .some(nil)
        case .string(let s)?:
            guard let d = instant(s) else { return nil }
            return .some(d)
        default: return nil
        }
    }

    // MARK: Selection

    /// Everything the selection reads: plain data, no clock, no I/O.
    public struct Input: Sendable {
        /// The injected instant.
        public var now: Date
        /// The board's zone: attribution times and dates are written in it.
        public var timeZone: String
        public var style: ClockStyle
        /// `operatorName(_:)`.
        public var operatorName: String
        public var view: AdvisoryView
        /// When the cached list was last confirmed by a 200 or 304; nil if never.
        public var fetchedAt: Date?
        /// The cached `alerts` array, as received.
        public var alerts: [JSONValue]
        /// This device's dismissal keys.
        public var dismissed: [String]
        /// The language of the attribution and count (docs/localization.md).
        public var lang: String

        public init(
            now: Date, timeZone: String, style: ClockStyle, operatorName: String, view: AdvisoryView, fetchedAt: Date?,
            alerts: [JSONValue], dismissed: [String], lang: String = "en"
        ) {
            self.now = now; self.timeZone = timeZone; self.style = style; self.operatorName = operatorName; self.view = view
            self.fetchedAt = fetchedAt; self.alerts = alerts; self.dismissed = dismissed; self.lang = lang
        }
    }

    /// The visible notices for a view (docs/domain/advisories.md, "Rules"),
    /// evaluated in order.
    /// Flow: docs/flows/advisories.md#select-the-banner
    public static func select(_ input: Input) -> AdvisorySelection {
        let (now, view, timeZone, style) = (input.now, input.view, input.timeZone, input.style)
        // 1. Cache age.
        guard let fetchedAt = input.fetchedAt, now.timeIntervalSince(fetchedAt) < maxAge else { return .none }

        // 2. Validate; for a repeated (source, id) the first valid item wins.
        var seen: Set<String> = []
        var valid: [Valid] = []
        for x in input.alerts {
            guard let v = validate(x), !seen.contains("\(v.source.rawValue)|\(v.id)") else { continue }
            if v.source == .operator, !view.operatorAlerts { continue }
            seen.insert("\(v.source.rawValue)|\(v.id)")
            valid.append(v)
        }

        // 3–5. Scope, dismissed, ended → candidates.
        let dismissed = Set(input.dismissed)
        let routeIds = Set(view.routeIds)
        let candidates: [(v: Valid, key: String)] =
            valid
            .filter {
                $0.routes.contains(where: routeIds.contains) || $0.terminals.contains(view.from) || $0.terminals.contains(view.to)
                    || ($0.routes.isEmpty && $0.terminals.isEmpty)
            }
            .map { ($0, dismissKey(region: view.region, source: $0.source, id: $0.id, header: $0.header, description: $0.description)) }
            .filter { !dismissed.contains($0.key) && !ended($0.v, now) }

        // 6–7. Active at now, in order.
        let visible = candidates.filter { active($0.v, now) }.sorted { a, b in
            if a.v.rank != b.v.rank { return a.v.rank < b.v.rank }
            let sa = activeStart(a.v, now), sb = activeStart(b.v, now)
            if sa != sb { return sb.map { s in sa.map { $0 > s } ?? false } ?? true }
            if a.v.id != b.v.id { return codeUnitOrder(a.v.id, b.v.id) }
            return a.v.source == .whenboat && b.v.source == .operator
        }

        // 9. The next instant anything can change: a period boundary, or the cache cutoff.
        var next: Date?
        for (v, _) in candidates {
            for p in v.periods {
                for t in [p.start, p.end].compactMap({ $0 }) where t > now && t < (next ?? .distantFuture) { next = t }
            }
        }
        if !candidates.isEmpty {
            let cutoff = fetchedAt.addingTimeInterval(maxAge)
            next = min(next ?? cutoff, cutoff)
        }

        // 8. One banner plus a count.
        let today = WBTime.localDate(now, timeZone)
        let list = visible.map { v, key in
            AdvisoryItem(
                source: v.source, id: v.id, glyph: v.rank == 0 ? .noService : .info, header: v.header, description: v.description,
                url: v.url,
                attribution: attribution(
                    v, today: today, timeZone: timeZone, style: style, operatorName: input.operatorName, lang: input.lang),
                dismissKey: key)
        }
        let more = max(0, list.count - 1)
        let moreLabel = more > 0 ? L10n.tr(input.lang, "advisory.moreCount", ["n": "\(more)"]) : nil
        return AdvisorySelection(list: list, more: more, moreLabel: moreLabel, nextChange: next)
    }

    static func ended(_ v: Valid, _ now: Date) -> Bool {
        !v.periods.isEmpty && v.periods.allSatisfy { $0.end.map { $0 <= now } ?? false }
    }

    static func active(_ v: Valid, _ now: Date) -> Bool { v.periods.isEmpty || v.periods.contains { $0.contains(now) } }

    /// The latest start among the periods containing `now`; nil (the oldest
    /// possible) for null starts and items without periods.
    static func activeStart(_ v: Valid, _ now: Date) -> Date? {
        v.periods.filter { $0.contains(now) }.compactMap(\.start).max()
    }

    static func attribution(
        _ v: Valid, today: String, timeZone: String, style: ClockStyle, operatorName: String, lang: String = "en"
    ) -> String {
        guard v.source == .whenboat else { return L10n.tr(lang, "advisory.operatorAlert", ["operator": operatorName]) }
        guard let updated = v.updatedAt else { return L10n.tr(lang, "advisory.whenboat") }
        let day = WBTime.localDate(updated, timeZone)
        let when = day == today ? WBTime.full(updated, timeZone, style, lang: lang) : WBTime.absoluteDate(day, lang: lang)
        return L10n.tr(lang, "advisory.whenboatUpdated", ["when": when])
    }
}
