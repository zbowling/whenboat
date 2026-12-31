import Foundation

// How busy a ferry terminal's parking lot looks on the 3D Bay (docs/flows/parked-cars.md).
// Pure; pinned by service/fixtures/lots/cases.json. It is scenery: riders aren't cars, so it
// never says how many are parked or whether there is room.

/// Which boats fill and empty a lot.
protocol LotRule {
    /// The terminal it is at.
    var at: String { get }
    /// Where its riders go in the morning and come back from.
    var away: [String] { get }
    /// Minutes from a boat leaving there to its riders driving off.
    var back: Int { get }
}

enum Lots {
    /// Riders are parked this long before their boat leaves, and come over about this long, in minutes.
    private static let (early, spread) = (8, 14)
    /// The cars that are here at any hour.
    private static let always = 0.03

    /// How many of a lot's spaces are taken at a share of its usual most.
    static func places(_ spaces: Int, most: Double, share: Double) -> Int {
        Int((Double(spaces) * most * (always + (1 - always) * share)).rounded())
    }

    private static func smooth(_ from: Int, _ to: Int, _ at: Int) -> Double {
        let t = min(1, max(0, Double(at - from) / Double(to - from)))
        return t * t * (3 - 2 * t)
    }

    /// A day like any other, by the minute, where there are no counts for it.
    private static func usual(rest: Bool, _ minute: Int) -> Double {
        rest
            ? 0.45 * (smooth(540, 750, minute) - smooth(900, 1230, minute))
            : smooth(360, 560, minute) - smooth(945, 1170, minute)
    }

    /// One weekday's boats out and home, and how many riders are away on them.
    private struct Day {
        typealias Boats = [(at: Int, people: Double)]
        var out: Boats
        var home: Boats

        init(_ doc: BusyDoc, _ rule: some LotRule, _ day: Int) {
            /// A boat with several stops has a trip for each: the fullest of them counts once.
            func boats(_ from: (String) -> Bool, _ to: (String) -> Bool, late: Int) -> Boats {
                var most: [String: (at: Int, people: Double)] = [:]
                for t in doc.trips where t.day == day && t.people.count >= Busy.trips && from(t.from) && t.to.contains(where: to) {
                    let people = Double(t.people.reduce(0, +)) / Double(t.people.count)
                    let time = t.departs.split(separator: ":").compactMap { Int($0) }
                    guard time.count == 2, people > most["\(t.from) \(t.departs)"]?.people ?? -1 else { continue }
                    most["\(t.from) \(t.departs)"] = (time[0] * 60 + time[1] + late, people)
                }
                return Array(most.values)
            }
            out = boats({ $0 == rule.at }, { rule.away.contains($0) }, late: 0)
            home = boats({ rule.away.contains($0) }, { $0 == rule.at }, late: rule.back)
        }

        /// The share of a day's riders whose boat is at or before a minute, each boat's spread over a while.
        private static func by(_ boats: Boats, _ minute: Int, of all: Double) -> Double {
            boats.reduce(0) { $0 + $1.people * smooth($1.at - spread, $1.at + spread, minute) } / all
        }

        /// How many are away at a minute, when everyone who leaves also comes back.
        func gone(_ minute: Int) -> Double {
            let (left, back) = (out.reduce(0) { $0 + $1.people }, home.reduce(0) { $0 + $1.people })
            guard left > 0, back > 0 else { return 0 }
            return max(0, Self.by(out, minute + early + spread, of: left) - Self.by(home, minute, of: back)) * left
        }
    }

    /// From 0 to 1, how much of its usual most a lot holds: by the counts of past days like this one, against
    /// the fullest hour of the week, or an ordinary day's shape where they say nothing.
    ///
    /// Flow: docs/flows/parked-cars.md#follow-the-riders
    static func share(_ rule: some LotRule, _ doc: BusyDoc?, zone: String, at date: Date) -> Double {
        let day = WBTime.localDate(date, zone)
        let clock = WBTime.parts(date, zone)
        let now = clock.hour * 60 + clock.minute
        let weekday = WBTime.isoWeekday(day)
        let off = doc?.notOn.contains(day) == true
        if let doc, !doc.synthetic, !off, (1...Busy.maxDays).contains(WBTime.daysBetween(doc.to, day)) {
            let days = (1...7).map { Day(doc, rule, $0) }
            let most = days.flatMap { d in stride(from: 360, through: 1200, by: 20).map(d.gone) }.max() ?? 0
            if most > 0 { return min(1, days[weekday - 1].gone(now) / most) }
        }
        return usual(rest: off || weekday > 5, now)
    }
}
