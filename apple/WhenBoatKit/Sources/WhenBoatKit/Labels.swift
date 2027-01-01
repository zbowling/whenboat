import Foundation

// One wording, with a day label, for a timetable date with nothing to list,
// for a sailing offered instead of another and for a main-screen row from
// another day (docs/domain/leave-time.md, "Timetable lines and
// alternatives"). Pinned by service/fixtures/labels.

public enum Labels {
    /// The footnote's operator words, heard as written (docs/domain/leave-time.md
    /// "Several operators"): `Demo timetable` for synthetic data; else the
    /// names sorted by code unit, `{A} timetable`, `{A} and {B} timetables`;
    /// `usual schedule(s)` for a carried-forward date. Pinned by
    /// service/fixtures/operators `operatorWords`.
    public static func operatorWords(names: [String], synthetic: Bool, carriedForward: Bool, lang: String = "en") -> String {
        if synthetic { return L10n.tr(lang, "operator.demo") }
        let sorted = names.sorted { $0.utf16.lexicographicallyPrecedes($1.utf16) }
        let what = carriedForward ? "operator.usual" : "operator.timetable"
        guard let only = sorted.first else { return L10n.tr(lang, what) }
        if sorted.count == 1 { return L10n.tr(lang, "\(what)One", ["name": only]) }
        return L10n.tr(lang, "\(what)Many", ["names": L10n.listOf(lang, sorted)])
    }

    /// Settings → About's line per operator, in the schedule's order: `Golden
    /// Gate Ferry through Sun Jan 10` (the operator's own last date). Empty
    /// unless the schedule is real data listing more than one operator: About
    /// then keeps its single `Verified through` row. Pinned by
    /// `operators/cases.json` `operatorRanges`.
    public static func operatorRanges(operators: [ScheduleOperator]?, synthetic: Bool, lang: String = "en") -> [String] {
        guard !synthetic, let operators, operators.count > 1 else { return [] }
        return operators.map {
            L10n.tr(
                lang, "operator.through",
                ["name": $0.name, "date": WBTime.absoluteDate(WBTime.addDays($0.coverage.end, -1), lang: lang)])
        }
    }

    /// The footnote's operator segment for a board: its operators' names (the
    /// source's when it lists none), and `usual schedule` when `date` (the
    /// answer's primary sailing's service date, or today) is carried forward.
    public static func operatorLine(board: DepartureBoard, date: String, lang: String = "en") -> String {
        let names = board.schedule.operators?.map(\.name) ?? [board.schedule.source.name]
        let carried = board.dates.contains { $0.date == date && $0.carriedForward == true }
        return operatorWords(names: names, synthetic: board.schedule.synthetic, carriedForward: carried, lang: lang)
    }

    /// The line under a timetable date that has nothing to list, from the
    /// board's per-pair status: nil for `service` (the rows speak), `No boats
    /// today|tomorrow|on Sat|on Mon Dec 14` for `noService`, and `No verified
    /// timetable for today|tomorrow|Thu|Fri Dec 25 yet` otherwise. `today` is
    /// the terminal-local date of now.
    public static func dateLine(date: String, status: DateStatus, today: String, lang: String = "en") -> String? {
        let what: String
        switch status {
        case .service: return nil
        case .noService: what = "noBoats"
        case .notCovered, .unknown: what = "unverified"
        }
        switch WBTime.dayKind(date, today: today) {
        case .today: return L10n.tr(lang, "dateLine.\(what)Today")
        case .tomorrow: return L10n.tr(lang, "dateLine.\(what)Tomorrow")
        case .weekday, .date: return L10n.tr(lang, "dateLine.\(what)On", ["day": WBTime.dayLabel(date, today: today, lang: lang)])
        }
    }

    /// The route by the terminals' short names: `San Francisco → Alameda
    /// Seaplane`, heard `San Francisco to Alameda Seaplane`. The Live
    /// Activity's route and Siri's (docs/domain/siri.md "The route").
    public static func routeLine(from: TerminalRef, to: TerminalRef, lang: String = "en") -> RouteLine {
        let names = ["from": from.shortName, "to": to.shortName]
        return RouteLine(text: L10n.tr(lang, "route.text", names), spoken: L10n.tr(lang, "route.spoken", names))
    }

    /// `Use the 6:05 PM ferry`, `Use the 7:10 AM ferry tomorrow`, `… on Mon`,
    /// `… on Mon Dec 14`: a sailing offered instead of one that was cancelled,
    /// skipped, gone or too late. The day is the terminal-local date the boat
    /// departs (a GTFS 24:30 trip is `tomorrow`), relative to the date of now.
    public static func alternative(departure: Date, now: Date, timeZone: String, style: ClockStyle, lang: String = "en") -> String {
        let time = WBTime.full(departure, timeZone, style, lang: lang)
        let date = WBTime.localDate(departure, timeZone)
        let today = WBTime.localDate(now, timeZone)
        switch WBTime.dayKind(date, today: today) {
        case .today: return L10n.tr(lang, "alternative.today", ["time": time])
        case .tomorrow: return L10n.tr(lang, "alternative.tomorrow", ["time": time])
        case .weekday, .date:
            return L10n.tr(lang, "alternative.on", ["time": time, "day": WBTime.dayLabel(date, today: today, lang: lang)])
        }
    }

    /// The day under a main-screen row's time when its boat departs on another
    /// terminal-local day than today: `tomorrow`, `Mon` (2–6 days ahead) or
    /// `Mon Dec 14`; nil for today. It uses the date the boat departs (its
    /// scheduled departure in `timeZone`, the board's zone), never its service
    /// date, so a GTFS 24:30 trip seen at 11:50 PM is `tomorrow` and seen at
    /// 12:10 AM is today. Identical in 12 and 24 hour time.
    public static func rowDay(departure: Date, now: Date, timeZone: String, lang: String = "en") -> String? {
        let date = WBTime.localDate(departure, timeZone)
        let today = WBTime.localDate(now, timeZone)
        return date == today ? nil : WBTime.dayLabel(date, today: today, lang: lang)
    }

    /// The heading over the rows that depart on one terminal-local date:
    /// `Today`, `Tomorrow`, else `Mon Dec 14`. Pinned by
    /// service/fixtures/labels `tableDays`.
    /// Flow: docs/flows/answer.md#set-the-rows-out-as-a-table
    public static func tableDay(departure: Date, now: Date, timeZone: String, lang: String = "en") -> String {
        let date = WBTime.localDate(departure, timeZone)
        switch WBTime.dayKind(date, today: WBTime.localDate(now, timeZone)) {
        case .today: return L10n.tr(lang, "table.today")
        case .tomorrow: return L10n.tr(lang, "table.tomorrow")
        case .weekday, .date: return WBTime.absoluteDate(date, lang: lang)
        }
    }

    /// A likely boat as the timetable shows it and as it is heard.
    public struct Boat: Hashable, Sendable {
        public var name: String
        /// The most people and bikes it carries, as digits; nil unless both are known.
        public var people: String?
        public var bikes: String?
        /// `likely the Argo, up to 400 people and 50 bikes`
        public var spoken: String
        /// The answer panel's button: `Likely boat: Argo`.
        public var line: String
        /// Said in Live boats when that button's boat isn't in the live report.
        public var silent: String
    }

    /// The Likely boat cell's words. Always heard as `likely`: boats get
    /// swapped. Pinned by service/fixtures/labels `boats`.
    ///
    /// Flow: docs/flows/likely-boat.md#show-it-as-a-guess
    public static func boat(name: String, people: Int?, bikes: Int?, lang: String = "en") -> Boat {
        let line = L10n.tr(lang, "boat.line", ["name": name])
        let silent = L10n.tr(lang, "boat.silent", ["name": name])
        guard let people, let bikes else {
            return Boat(
                name: name, people: nil, bikes: nil, spoken: L10n.tr(lang, "boat.spoken", ["name": name]), line: line, silent: silent)
        }
        let (p, b) = (String(people), String(bikes))
        return Boat(
            name: name, people: p, bikes: b,
            spoken: L10n.tr(lang, "boat.spokenCapacity", ["name": name, "people": p, "bikes": b]), line: line, silent: silent)
    }

    /// Where the boat called `name` is in a live report's names, or nil when it
    /// isn't reporting. Pinned by service/fixtures/labels `boatFinds`.
    ///
    /// Flow: docs/flows/live-boats.md#find-the-boat-from-the-answer
    public static func findBoat(_ reports: [String], name: String) -> Int? {
        reports.firstIndex { boatKey($0) == boatKey(name) }
    }

    private static func boatKey(_ name: String) -> String {
        let key = name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return key.hasPrefix("mv ") ? key.dropFirst(3).trimmingCharacters(in: .whitespaces) : key
    }

    /// `arrives 5:45` (a row, the timetable) or `Arrives 5:45` (a line of its own).
    public enum ArrivalStyle: String, Hashable, Sendable { case row, line }

    /// An arrival as shown and as heard.
    public struct Arrival: Hashable, Sendable {
        /// `arrives 5:45`, `arrives 17:45`, `arrives 12:10 tomorrow`.
        public var text: String
        /// `arrives at 5:45 PM`.
        public var spoken: String
    }

    /// When the boat reaches the destination terminal, by the timetable
    /// (docs/domain/commute-model.md section 4, "Arrival"): `arrives 5:45`
    /// (24 h `arrives 17:45`), heard `arrives at 5:45 PM`; `Arrives 5:45` in
    /// line style. A day word follows (`arrives 12:10 tomorrow`, `arrives
    /// 12:15 Wed`) only when the arrival's terminal-local date differs from
    /// both the date it leaves and today. Nil for a sailing the rider can't
    /// ride to the destination (cancelled, skipped, no boarding, no drop-off)
    /// and when the timetable has no arrival after its departure (compared as
    /// instants: a fall-back night's 01:50 PDT → 01:15 PST counts). Estimates
    /// never move it. Pinned by service/fixtures/labels `arrivals`.
    public static func arrival(
        _ sailing: Sailing, now: Date, timeZone: String, clock: ClockStyle, style: ArrivalStyle = .row, lang: String = "en"
    ) -> Arrival? {
        guard let (t, day) = arrivalAt(sailing, now: now, timeZone: timeZone, lang: lang) else { return nil }
        let key = style.rawValue + (day == nil ? "" : "Day")
        var shown = ["time": WBTime.clock(t, timeZone, clock)]
        var heard = ["time": WBTime.full(t, timeZone, clock, lang: lang)]
        if let day { shown["day"] = day; heard["day"] = day }
        return Arrival(text: L10n.tr(lang, "arrival.\(key)", shown), spoken: L10n.tr(lang, "arrival.spoken.\(key)", heard))
    }

    /// The timetable's Arrives column: `5:45 PM`, and the day under it.
    public struct ArrivalCell: Hashable, Sendable {
        public var time: String
        public var day: String?

        public init(time: String, day: String? = nil) {
            self.time = time
            self.day = day
        }
    }

    /// The same arrival as `arrival`, its time and day apart.
    public static func arrivalCell(
        _ sailing: Sailing, now: Date, timeZone: String, clock: ClockStyle, lang: String = "en"
    ) -> ArrivalCell? {
        arrivalAt(sailing, now: now, timeZone: timeZone, lang: lang).map {
            ArrivalCell(time: WBTime.full($0.t, timeZone, clock, lang: lang), day: $0.day)
        }
    }

    /// A row in the timetable's columns. Its times say which half of the day
    /// they are in (`5:00 PM`, h24 `17:00`).
    public struct TableCells: Hashable, Sendable {
        /// The Leave column; nil (a dash) on a row that doesn't say `leave 5:00`.
        public var leave: String?
        /// The Departs column: the timetable departure.
        public var departs = ""
        /// The line under the times: the row's words when they are neither
        /// the leave time nor the arrival.
        public var words: String?
        public var arrives: ArrivalCell?
    }

    /// A row's status and arrival, as the answer's rows give them, set out in
    /// the timetable's columns. Pinned by service/fixtures/labels `tableCells`.
    /// Flow: docs/flows/answer.md#set-the-rows-out-as-a-table
    public static func tableCells(
        status: String, arrival: String?, leaveBy: Date, sailing: Sailing, now: Date, timeZone: String, clock: ClockStyle,
        lang: String = "en"
    ) -> TableCells {
        let time = WBTime.clock(leaveBy, timeZone, clock)
        let leave = status == L10n.tr(lang, "row.leave", ["time": time]) ? WBTime.full(leaveBy, timeZone, clock, lang: lang) : nil
        let shown = Self.arrival(sailing, now: now, timeZone: timeZone, clock: clock, lang: lang)?.text
        let says = shown != nil && status == shown
        let words = leave != nil || says || status.isEmpty ? nil : status
        let arrives = says || (shown != nil && arrival == shown)
        let departs = WBTime.parse(sailing.scheduledDeparture).map { WBTime.full($0, timeZone, clock, lang: lang) } ?? ""
        return TableCells(
            leave: leave, departs: departs, words: words,
            arrives: arrives ? arrivalCell(sailing, now: now, timeZone: timeZone, clock: clock, lang: lang) : nil)
    }

    private static func arrivalAt(_ sailing: Sailing, now: Date, timeZone: String, lang: String) -> (t: Date, day: String?)? {
        guard sailing.status == .scheduled, sailing.boarding != .none, sailing.alighting != .none,
            let t = sailing.scheduledArrival.flatMap(WBTime.parse),
            let departure = WBTime.parse(sailing.scheduledDeparture), t > departure
        else { return nil }
        let date = WBTime.localDate(t, timeZone)
        let today = WBTime.localDate(now, timeZone)
        let day = date != WBTime.localDate(departure, timeZone) && date != today ? WBTime.dayLabel(date, today: today, lang: lang) : nil
        return (t, day)
    }
}

/// A route as shown and as heard (`Labels.routeLine`).
public struct RouteLine: Hashable, Sendable {
    public var text: String
    public var spoken: String
    public init(text: String, spoken: String) { self.text = text; self.spoken = spoken }
}
