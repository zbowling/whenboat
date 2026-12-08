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
    public static func operatorWords(names: [String], synthetic: Bool, carriedForward: Bool) -> String {
        if synthetic { return "Demo timetable" }
        let sorted = names.sorted { $0.utf16.lexicographicallyPrecedes($1.utf16) }
        let what = carriedForward ? "usual schedule" : "timetable"
        guard let last = sorted.last else { return carriedForward ? "Usual schedule" : "Timetable" }
        if sorted.count == 1 { return "\(last) \(what)" }
        return "\(sorted.dropLast().joined(separator: ", ")) and \(last) \(what)s"
    }

    /// Settings → About's line per operator, in the schedule's order: `Golden
    /// Gate Ferry through Sun Jan 10` (the operator's own last date). Empty
    /// unless the schedule is real data listing more than one operator: About
    /// then keeps its single `Verified through` row. Pinned by
    /// `operators/cases.json` `operatorRanges`.
    public static func operatorRanges(operators: [ScheduleOperator]?, synthetic: Bool) -> [String] {
        guard !synthetic, let operators, operators.count > 1 else { return [] }
        return operators.map { "\($0.name) through \(WBTime.absoluteDate(WBTime.addDays($0.coverage.end, -1)))" }
    }

    /// The footnote's operator segment for a board: its operators' names (the
    /// source's when it lists none), and `usual schedule` when `date` (the
    /// answer's primary sailing's service date, or today) is carried forward.
    public static func operatorLine(board: DepartureBoard, date: String) -> String {
        let names = board.schedule.operators?.map(\.name) ?? [board.schedule.source.name]
        let carried = board.dates.contains { $0.date == date && $0.carriedForward == true }
        return operatorWords(names: names, synthetic: board.schedule.synthetic, carriedForward: carried)
    }

    /// The line under a timetable date that has nothing to list, from the
    /// board's per-pair status: nil for `service` (the rows speak), `No boats
    /// today|tomorrow|on Sat|on Mon Dec 14` for `noService`, and `No verified
    /// timetable for today|tomorrow|Thu|Fri Dec 25 yet` otherwise. `today` is
    /// the terminal-local date of now.
    public static func dateLine(date: String, status: DateStatus, today: String) -> String? {
        let day = WBTime.dayLabel(date, today: today)
        switch status {
        case .service: return nil
        case .noService: return day == "today" || day == "tomorrow" ? "No boats \(day)" : "No boats on \(day)"
        case .notCovered, .unknown: return "No verified timetable for \(day) yet"
        }
    }

    /// The route by the terminals' short names: `San Francisco → Alameda
    /// Seaplane`, heard `San Francisco to Alameda Seaplane`. The Live
    /// Activity's route and Siri's (docs/domain/siri.md "The route").
    public static func routeLine(from: TerminalRef, to: TerminalRef) -> RouteLine {
        RouteLine(text: "\(from.shortName) → \(to.shortName)", spoken: "\(from.shortName) to \(to.shortName)")
    }

    /// `Use the 6:05 PM ferry`, `Use the 7:10 AM ferry tomorrow`, `… on Mon`,
    /// `… on Mon Dec 14`: a sailing offered instead of one that was cancelled,
    /// skipped, gone or too late. The day is the terminal-local date the boat
    /// departs (a GTFS 24:30 trip is `tomorrow`), relative to the date of now.
    public static func alternative(departure: Date, now: Date, timeZone: String, style: ClockStyle) -> String {
        let time = WBTime.full(departure, timeZone, style)
        let date = WBTime.localDate(departure, timeZone)
        let day = WBTime.dayLabel(date, today: WBTime.localDate(now, timeZone))
        switch day {
        case "today": return "Use the \(time) ferry"
        case "tomorrow": return "Use the \(time) ferry tomorrow"
        default: return "Use the \(time) ferry on \(day)"
        }
    }

    /// The day under a main-screen row's time when its boat departs on another
    /// terminal-local day than today: `tomorrow`, `Mon` (2–6 days ahead) or
    /// `Mon Dec 14`; nil for today. It uses the date the boat departs (its
    /// scheduled departure in `timeZone`, the board's zone), never its service
    /// date, so a GTFS 24:30 trip seen at 11:50 PM is `tomorrow` and seen at
    /// 12:10 AM is today. Identical in 12 and 24 hour time.
    public static func rowDay(departure: Date, now: Date, timeZone: String) -> String? {
        let date = WBTime.localDate(departure, timeZone)
        let today = WBTime.localDate(now, timeZone)
        return date == today ? nil : WBTime.dayLabel(date, today: today)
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
        _ sailing: Sailing, now: Date, timeZone: String, clock: ClockStyle, style: ArrivalStyle = .row
    ) -> Arrival? {
        guard sailing.status == .scheduled, sailing.boarding != .none, sailing.alighting != .none,
            let t = sailing.scheduledArrival.flatMap(WBTime.parse),
            let departure = WBTime.parse(sailing.scheduledDeparture), t > departure
        else { return nil }
        let date = WBTime.localDate(t, timeZone)
        let today = WBTime.localDate(now, timeZone)
        let day = date != WBTime.localDate(departure, timeZone) && date != today ? " \(WBTime.dayLabel(date, today: today))" : ""
        let word = style == .row ? "arrives" : "Arrives"
        return Arrival(
            text: "\(word) \(WBTime.clock(t, timeZone, clock))\(day)", spoken: "\(word) at \(WBTime.full(t, timeZone, clock))\(day)")
    }
}

/// A route as shown and as heard (`Labels.routeLine`).
public struct RouteLine: Hashable, Sendable {
    public var text: String
    public var spoken: String
    public init(text: String, spoken: String) { self.text = text; self.spoken = spoken }
}
