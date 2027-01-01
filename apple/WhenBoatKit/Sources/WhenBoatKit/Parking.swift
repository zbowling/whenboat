import Foundation

// What a rider reads about parking at a terminal (docs/domain/parking.md
// "What a rider reads"). Pure; pinned by service/fixtures/parking/cases.json
// `text`. Parking never changes an answer, a row or a leave alert.

/// `GET /v1/regions/{region}/parking` (service/contracts/openapi.yaml
/// `Parking`), the fields the text reads.
public struct ParkingDoc: Codable, Hashable, Sendable {
    public struct Spaces: Codable, Hashable, Sendable {
        public var cars: Int
        public var ev: Int?
        public var ada: Int?
        public var motorcycles: Int?
    }
    public struct PaidHours: Codable, Hashable, Sendable {
        /// ISO weekdays, Monday = 1.
        public var days: [Int]
        public var start: String
        public var end: String
        public var hourlyCents: Int
        public var dailyCents: Int
        public var mobileFeeCents: Int
    }
    public struct Rule: Codable, Hashable, Sendable {
        public var from: String
        public var until: String?
        public var paid: [PaidHours]
        /// Kinds of space that are free during paid hours too.
        public var exempt: [String]?
        public var unknownOn: [String]
    }
    public struct Source: Codable, Hashable, Sendable {
        public var name: String
        public var url: String
        public var checked: String
    }
    public struct TextToPay: Codable, Hashable, Sendable {
        public var word: String
        public var to: String
        public var zone: String
    }
    public struct Pay: Codable, Hashable, Sendable {
        public var machine: Bool
        public var app: String?
        public var text: TextToPay?
    }
    public struct Lot: Codable, Hashable, Sendable {
        public var id: String
        public var terminal: String
        public var spaces: Spaces
        public var rules: [Rule]
        public var pay: Pay?
        public var source: Source
    }
    /// A garage that validates a rider's parking ticket at the dock or on the boat.
    public struct Garage: Codable, Hashable, Sendable {
        public var id: String
        public var terminal: String
        public var address: String
        public var freeHours: Int
        public var overnight: Bool
        public var source: Source
    }
    public struct Interval: Codable, Hashable, Sendable {
        public var start: String
        public var end: String
    }
    public struct Reading: Codable, Hashable, Sendable {
        public var lot: String
        public var spaceType: String
        public var countType: String
        public var value: Int
        public var effectiveCapacity: Int?
        public var interval: Interval
        public var liveUntil: String
    }
    public struct Live: Codable, Hashable, Sendable {
        public var status: String
        public var synthetic: Bool
        public var readings: [Reading]
    }
    /// How full a lot usually is on the weekdays that were counted.
    public struct UsualLevels: Codable, Hashable, Sendable {
        public var lot: String
        /// ISO weekdays, Monday = 1.
        public var days: [Int]
        public var from: String
        public var to: String
        public var daysCounted: Int
        public var notOn: [String]
        public var start: String
        public var stepMinutes: Int
        /// Percent taken at each step.
        public var levels: [Int]
    }
    public struct Usual: Codable, Hashable, Sendable {
        public var synthetic: Bool
        public var profiles: [UsualLevels]
    }
    public var timeZone: String
    public var lots: [Lot]
    /// Nil from servers that predate it.
    public var garages: [Garage]?
    public var live: Live
    /// Nil from servers that predate it.
    public var usual: Usual?
}

public struct ParkingText: Hashable, Sendable {
    /// The details' lines, by heading; one with none has no heading.
    public struct Facts: Hashable, Sendable {
        public var price: [String]
        /// Empty where the ways to pay aren't known or there is nothing to pay.
        public var pay: [String]
        public var spaces: [String]
        public var full: [String]
        /// How a garage validates the ticket; empty for a lot.
        public var validate: [String] = []
        public var source: [String]
        public var sourceURL: String
    }
    /// The line is a live count; else how full the lot usually is (`fill`), or its price and size.
    public var live: Bool
    public var title: String
    public var detail: String?
    public var spoken: String
    /// Nil where how full the lot is isn't known: never an empty bar, which would look like room.
    public var fill: ParkingFill?
    /// The usual day, hour by hour; empty where it isn't known.
    public var hours: [ParkingHour]
    public var facts: Facts
    /// An invented reading or level is shown: mark it Demo.
    public var demo: Bool
    /// When the words next change by themselves; nil when they don't.
    public var nextChange: Date?
}

public enum Parking {
    /// The headings of the details, in order.
    public struct Headings: Hashable, Sendable {
        public var price: String
        public var pay: String
        public var spaces: String
        public var full: String
        public var validate: String
        public var source: String
    }

    public static func headings(lang: String = "en") -> Headings {
        Headings(
            price: L10n.tr(lang, "parking.labelPrice"), pay: L10n.tr(lang, "parking.labelPay"),
            spaces: L10n.tr(lang, "parking.labelSpaces"),
            full: L10n.tr(lang, "parking.labelFull"), validate: L10n.tr(lang, "parking.labelValidate"),
            source: L10n.tr(lang, "parking.labelSource"))
    }

    /// When a rider who drives reaches the lot: before the scheduled departure by the margin and the terminal's
    /// park-and-walk minutes (nil: none known), and never before `now` when it is given.
    static func reachesLot(scheduledDeparture: Date, marginMinutes: Int, parkAndWalkMinutes: Int?, now: Date?) -> Date {
        let at = scheduledDeparture.addingTimeInterval(-Double(marginMinutes + (parkAndWalkMinutes ?? 0)) * 60)
        return now.map { max($0, at) } ?? at
    }

    /// A saved copy older than this says no price.
    static let copyMax: TimeInterval = 14 * 86_400
    /// Nor does a lot whose source was last checked longer ago than this.
    static let checkedMaxDays = 90
    static let liveMax: TimeInterval = 20 * 60
    /// A live count is the line only for a lot reached this soon.
    static let liveAhead: TimeInterval = 60 * 60
    static let clockSlack: TimeInterval = 60

    /// The parking line for a terminal and its details, or nil where no lot or garage is
    /// listed. A live count comes first, then how full the lot usually is when
    /// the rider gets there, then the price. `at`: when the rider reaches the lot. `fetchedAt`: when this
    /// device got `doc`.
    ///
    /// Flow: docs/flows/parking.md#say-the-strongest-thing-that-is-known
    public static func text(
        _ doc: ParkingDoc, terminal: String, at: Date, now: Date, fetchedAt: Date, style: ClockStyle, lang: String = "en"
    ) -> ParkingText? {
        guard let lot = doc.lots.first(where: { $0.terminal == terminal }) else {
            return garage(doc, terminal: terminal, now: now, fetchedAt: fetchedAt, lang: lang)
        }
        let today = WBTime.localDate(now, doc.timeZone)
        let date = WBTime.localDate(at, doc.timeZone)
        let words = Words(
            lot: lot, rule: rule(lot, on: date, now: now, fetchedAt: fetchedAt, today: today), at: at, date: date, today: today,
            zone: doc.timeZone, style: style, lang: lang)
        let general = count(doc, lot: lot.id, spaceType: "general", now: now)
        let usual = usual(doc, lot: lot.id, at: at)
        let live = at.timeIntervalSince(now) <= liveAhead ? general : nil
        let line =
            live.map { words.live(open: $0.open, updated: $0.updated(now, lang: lang), age: $0.age(now)) } ?? usual.map(words.usual)
            ?? words.price()
        let counts = general.map { [($0, $0.words(lang))] + otherCounts(doc, lot: lot.id, now: now, lang: lang) } ?? []
        let full = countLines(counts, now: now, lang: lang) + (usual.map(words.usualFacts) ?? [])
        // A rider due there now is due there a minute later in a minute.
        let dueNow =
            usual != nil && at <= now ? Date(timeIntervalSince1970: (now.timeIntervalSince1970 / 60).rounded(.down) * 60 + 60) : nil
        return ParkingText(
            live: live != nil, title: line.title, detail: line.detail, spoken: line.spoken,
            fill: live.map(\.fill) ?? usual.map { ParkingFill(percent: $0.percent, band: $0.band, live: false) },
            hours: usual.map(words.hours) ?? [],
            facts: words.facts(full: full.isEmpty ? [L10n.tr(lang, "parking.noData")] : full),
            demo: (general != nil && doc.live.synthetic) || (usual != nil && doc.usual?.synthetic == true),
            nextChange: (counts.map { $0.0.nextChange(now) } + [dueNow].compactMap { $0 }).min())
    }

    /// EV and accessible spaces. Asked for only with a general count: without one, how full the lot is isn't known.
    private static func otherCounts(_ doc: ParkingDoc, lot: String, now: Date, lang: String) -> [(Count, String)] {
        [("ev", "parking.openEv"), ("ada", "parking.openAda")].compactMap { kind, key in
            count(doc, lot: lot, spaceType: kind, now: now).map { ($0, L10n.tr(lang, key, ["n": "\($0.open)"])) }
        }
    }

    /// Each count's words, then its age; counts of the same age share one line for it.
    private static func countLines(_ counts: [(Count, String)], now: Date, lang: String) -> [String] {
        counts.enumerated().flatMap { i, c in
            let updated = c.0.updated(now, lang: lang)
            let shared = i + 1 < counts.count && counts[i + 1].0.updated(now, lang: lang) == updated
            return shared ? [c.1] : [c.1, updated]
        }
    }

    /// Open spaces of one kind, out of `total` where the number in use is known.
    struct Count {
        var open: Int
        var total: Int?
        var observed: Date
        var until: Date

        /// `32 of 100 open`.
        func words(_ lang: String) -> String {
            total.map { L10n.tr(lang, "parking.openOf", ["n": "\(open)", "total": "\($0)"]) }
                ?? L10n.tr(lang, "parking.openPlain", ["n": "\(open)"])
        }

        var fill: ParkingFill? {
            guard let total, total > 0 else { return nil }
            let percent = max(0, (total - open) * 100 / total)
            return ParkingFill(percent: percent, band: ParkingBand(percent: percent), live: true)
        }

        /// Whole minutes since the count was true.
        func age(_ now: Date) -> Int {
            max(0, Int((now.timeIntervalSince(observed) / 60).rounded(.down)))
        }

        /// `Live · updated 4 min ago`.
        func updated(_ now: Date, lang: String) -> String {
            let n = age(now)
            return n == 0 ? L10n.tr(lang, "parking.liveNow") : L10n.tr(lang, "parking.liveMinutes", ["n": "\(n)"])
        }

        /// When the age next changes, or the count is dropped.
        func nextChange(_ now: Date) -> Date {
            min(until, observed.addingTimeInterval(Double(age(now) + 1) * 60))
        }
    }

    /// The open spaces of one kind, from the newest reading still live by the
    /// device's clock. Taken spaces count only when the number in use is known.
    ///
    /// Flow: docs/flows/parking.md#drop-a-count-that-is-too-old
    static func count(_ doc: ParkingDoc, lot: String, spaceType: String, now: Date) -> Count? {
        guard doc.live.status == "live" else { return nil }
        var best: Count?
        for r in doc.live.readings where r.lot == lot && r.spaceType == spaceType {
            let open: Int
            switch (r.countType, r.effectiveCapacity) {
            case ("openSpaces", _): open = r.value
            case ("occupiedSpaces", let total?): open = max(0, total - r.value)
            default: continue
            }
            guard let observed = WBTime.parse(r.interval.end), let limit = WBTime.parse(r.liveUntil) else { continue }
            let until = min(limit, observed.addingTimeInterval(liveMax))
            guard observed <= now.addingTimeInterval(clockSlack), now < until else { continue }
            if let best, best.observed >= observed { continue }
            best = Count(open: open, total: r.effectiveCapacity, observed: observed, until: until)
        }
        return best
    }

    /// The line for a garage that validates the ticket: where it is and where to validate. Nil once what is saved
    /// is too old to send a car there.
    ///
    /// Flow: docs/flows/parking.md#say-where-to-validate
    private static func garage(_ doc: ParkingDoc, terminal: String, now: Date, fetchedAt: Date, lang: String) -> ParkingText? {
        guard let garage = doc.garages?.first(where: { $0.terminal == terminal }),
            !isOld(garage.source, now: now, fetchedAt: fetchedAt, today: WBTime.localDate(now, doc.timeZone))
        else { return nil }
        let title = L10n.tr(lang, "parking.garage", ["address": garage.address])
        let detail = L10n.tr(lang, "parking.validate")
        return ParkingText(
            live: false, title: title, detail: detail, spoken: L10n.said(lang, "\(title) · \(detail)"), fill: nil, hours: [],
            facts: .init(
                price: [L10n.tr(lang, "parking.freeValidated", ["n": "\(garage.freeHours)"])]
                    + (garage.overnight ? [] : [L10n.tr(lang, "parking.noOvernight")]), pay: [], spaces: [], full: [],
                validate: [L10n.tr(lang, "parking.takeTicket")],
                source: [checked(garage.source, lang: lang)], sourceURL: garage.source.url),
            demo: false, nextChange: nil)
    }

    /// `City of Alameda, checked Fri Dec 25 2026`.
    static func checked(_ source: ParkingDoc.Source, lang: String) -> String {
        L10n.tr(
            lang, "parking.checked",
            ["name": source.name, "date": WBTime.absoluteDate(source.checked, lang: lang), "year": String(source.checked.prefix(4))])
    }

    /// A saved copy or a source too old to go by.
    static func isOld(_ source: ParkingDoc.Source, now: Date, fetchedAt: Date, today: String) -> Bool {
        now.timeIntervalSince(fetchedAt) > copyMax || WBTime.daysBetween(source.checked, today) > checkedMaxDays
    }

    /// The rule that holds on `date`, or nil: then the price is unknown, never free.
    static func rule(_ lot: ParkingDoc.Lot, on date: String, now: Date, fetchedAt: Date, today: String) -> ParkingDoc.Rule? {
        guard !isOld(lot.source, now: now, fetchedAt: fetchedAt, today: today),
            let rule = lot.rules.first(where: { r in r.from <= date && r.until.map { date < $0 } ?? true }),
            !rule.unknownOn.contains(date)
        else { return nil }
        return rule
    }

    static func instant(_ hm: String, on date: String, zone: String) -> Date {
        let parts = hm.split(separator: ":").compactMap { Int($0) }
        return WBTime.instant(date: date, hour: parts.first ?? 0, minute: parts.last ?? 0, zone: zone)
    }

    /// The paid hours still ahead on `date` for a car left at `at`: before
    /// they begin counts, after they end doesn't.
    static func paidAhead(_ rule: ParkingDoc.Rule, on date: String, at: Date, zone: String) -> ParkingDoc.PaidHours? {
        rule.paid.first { $0.days.contains(WBTime.isoWeekday(date)) && at < instant($0.end, on: date, zone: zone) }
    }

    /// Whether a car left at `terminal` at `at` has to be paid for that day.
    /// False when the price isn't known: never a reminder on a guess.
    ///
    /// Flow: docs/flows/trip-check.md#add-the-parking-reminder
    public static func costs(_ doc: ParkingDoc, terminal: String, at: Date, now: Date, fetchedAt: Date) -> Bool {
        guard let lot = doc.lots.first(where: { $0.terminal == terminal }) else { return false }
        let date = WBTime.localDate(at, doc.timeZone)
        let today = WBTime.localDate(now, doc.timeZone)
        guard let rule = rule(lot, on: date, now: now, fetchedAt: fetchedAt, today: today) else { return false }
        return paidAhead(rule, on: date, at: at, zone: doc.timeZone) != nil
    }

    /// `$3`, `$0.75`.
    static func dollars(_ cents: Int) -> String {
        let (whole, rest) = cents.quotientAndRemainder(dividingBy: 100)
        return rest == 0 ? "$\(whole)" : "$\(whole).\(rest < 10 ? "0" : "")\(rest)"
    }

    /// `Tue to Thu`, `Mon to Wed and Fri`: three days or more in a row are a range.
    static func days(_ days: [Int], lang: String) -> String {
        let name = { (d: Int) in L10n.tr(lang, "weekday.\(d)") }
        var runs: [[Int]] = []
        for d in Set(days).sorted() {
            if let last = runs.last?.last, last == d - 1 { runs[runs.count - 1].append(d) } else { runs.append([d]) }
        }
        let parts = runs.flatMap { run in
            run.count >= 3 ? [L10n.tr(lang, "parking.dayRange", ["first": name(run[0]), "last": name(run[run.count - 1])])] : run.map(name)
        }
        return L10n.listOf(lang, parts)
    }
}

extension Parking {
    struct Line {
        var title: String
        var detail: String?
        var spoken: String
    }

    /// The words for one lot on the date the rider gets there.
    struct Words {
        var lot: ParkingDoc.Lot
        var rule: ParkingDoc.Rule?
        var at: Date
        var date: String
        var today: String
        var zone: String
        var style: ClockStyle
        var lang: String

        func tr(_ key: String, _ params: [String: String] = [:]) -> String { L10n.tr(lang, "parking.\(key)", params) }
        var spaces: String { tr("spaces", ["n": "\(lot.spaces.cars)"]) }
        private var evs: String? { lot.spaces.ev.map { tr("ev", ["n": "\($0)"]) } }

        func time(_ hm: String) -> String {
            WBTime.full(Parking.instant(hm, on: date, zone: zone), zone, style, lang: lang)
        }

        func line(_ title: String, _ details: String?...) -> Line {
            let detail = details.compactMap { $0 }.joined(separator: " · ")
            guard !detail.isEmpty else { return Line(title: title, detail: nil, spoken: L10n.said(lang, title)) }
            return Line(title: title, detail: detail, spoken: L10n.said(lang, "\(title) · \(detail)"))
        }

        private func onDay(_ key: String, _ params: [String: String] = [:]) -> String {
            switch WBTime.dayKind(date, today: today) {
            case .today: return tr("\(key)Today", params)
            case .tomorrow: return tr("\(key)Tomorrow", params)
            case .weekday, .date:
                let day = WBTime.dayLabel(date, today: today, lang: lang)
                return tr("\(key)On", params.merging(["day": day]) { a, _ in a })
            }
        }

        func price() -> Line {
            guard let rule else { return line(tr("noPrice", ["n": "\(lot.spaces.cars)"])) }
            guard let first = rule.paid.first else { return line(onDay("free"), spaces, evs) }
            if let next = Parking.paidAhead(rule, on: date, at: at, zone: zone) {
                return line(
                    onDay("paid", ["price": Parking.dollars(next.dailyCents)]), spaces,
                    tr("paidDaysUntil", ["days": Parking.days(next.days, lang: lang), "time": time(next.end)]))
            }
            let over = rule.paid.last { $0.days.contains(WBTime.isoWeekday(date)) }
            let title = over.map { tr("freeAfter", ["time": time($0.end)]) } ?? onDay("free")
            return line(title, spaces, tr("paidDays", ["days": Parking.days(first.days, lang: lang)]))
        }

        func live(open: Int, updated: String, age: Int) -> Line {
            var shown = line(open == 0 ? tr("openNone") : tr("open", ["n": "\(open)"]), updated)
            if age > 0 { shown.spoken = L10n.said(lang, "\(shown.title) · \(tr("liveMinutesSpoken", ["n": "\(age)"]))") }
            return shown
        }

        private func rate(_ p: ParkingDoc.PaidHours) -> [String] {
            let rate = tr(
                "rate",
                [
                    "hourly": Parking.dollars(p.hourlyCents), "daily": Parking.dollars(p.dailyCents),
                    "days": Parking.days(p.days, lang: lang), "start": time(p.start), "end": time(p.end),
                ])
            return p.mobileFeeCents > 0 ? [rate, tr("mobileFee", ["fee": Parking.dollars(p.mobileFeeCents)])] : [rate]
        }

        private func waysToPay() -> [String] {
            guard let pay = lot.pay else { return [] }
            return [
                pay.machine ? tr("payMachine") : nil,
                pay.app.map { tr("payApp", ["app": $0]) },
                pay.text.map { tr("payText", ["word": $0.word, "to": $0.to, "zone": $0.zone]) },
            ].compactMap { $0 }
        }

        func facts(full: [String]) -> ParkingText.Facts {
            let price: [String]
            if let rule {
                price =
                    rule.paid.isEmpty
                    ? [tr("free")] : rule.paid.flatMap(rate) + (rule.exempt?.contains("adaEv") == true ? [tr("exemptAdaEv")] : [])
            } else {
                price = [tr("priceUnknown")]
            }
            return ParkingText.Facts(
                price: price,
                pay: rule?.paid.isEmpty == false ? waysToPay() : [],
                spaces: [spaces, evs, lot.spaces.motorcycles.map { tr("motorcycles", ["n": "\($0)"]) }].compactMap { $0 },
                full: full,
                source: [Parking.checked(lot.source, lang: lang)],
                sourceURL: lot.source.url)
        }
    }
}
