import Foundation

// The boat that gets a rider somewhere by a time they set
// (docs/domain/arrive-by.md). Pure: the board, the plan and the time in, the
// answer about that boat and the lines beside it out. Pinned by
// service/fixtures/arrive/cases.json; the web and Android engines implement
// the same rules.

/// The time a rider set. On this device only; redacted when printed.
public struct ArriveBy: Codable, Hashable, Sendable, CustomStringConvertible {
    /// When they want to be there.
    public var at: Date
    /// When they set it.
    public var setAt: Date
    /// From the ferry to where they're going; 0 for the terminal itself.
    public var afterMinutes: Int

    public init(at: Date, setAt: Date, afterMinutes: Int) {
        self.at = at; self.setAt = setAt; self.afterMinutes = afterMinutes
    }

    public var description: String { "ArriveBy(redacted)" }
}

/// What a time to be there by adds to an answer.
public struct Arrive: Hashable, Sendable {
    /// `none`: no boat to talk about, so the answer is the one without a time.
    public enum Kind: String, Sendable { case early, tight, late, none }
    /// Why no boat gets there in time.
    public enum Reason: String, Sendable { case left, tooLate, noBoat, mayNotRun, noTimetable }

    /// Shown when no boat gets there in time.
    public struct Problem: Hashable, Sendable {
        public var title: Said
        public var aboard: Said?
        public var soonest: Said?
        /// The row under TO, over `soonest`: `Can't make 9:00`, or the usual words where a boat may still do it.
        public var row: Said
    }

    public struct Row: Hashable, Sendable {
        public var sailingId: String
        public var kind: Kind
        /// `6:42`
        public var time: String
        /// `18 min early`
        public var diff: String
        /// `There about 6:42 PM, 18 minutes early`
        public var spoken: String
    }

    /// `Arrive by 9:00`
    public var by: Said
    public var kind: Kind
    /// Why no boat gets there in time; nil when one does.
    public var reason: Reason?
    public var sailingId: String?
    public var thereAt: Date?
    /// `There about 8:52 · 8 min early`
    public var there: Said?
    /// `Miss it and you're there about 9:17`; nil when the very next boat isn't that day's or has no arrival time.
    public var next: Said?
    public var problem: Problem?
    /// Every boat of that day still in port, in board order: the table. One without an entry in `rows` keeps its usual words.
    public var listed: [String]
    /// Those the answer could be about whose arrival is known.
    public var rows: [Row]
}

/// `Engine.arriving`'s answer, and the lines beside it (`arrive` is nil once the time has come).
public struct Arriving: Sendable {
    public var answer: Answer
    public var arrive: Arrive?
}

/// Which side of the ferry a place is on.
public enum PlaceLeg: String, Codable, Sendable { case to, after }

/// `Engine.placeMinutes`' answer: the minutes, or why the table gives none.
public enum PlaceMinutes: Hashable, Sendable {
    case minutes(Int)
    case off(TravelOffReason)
}

public enum ArriveConstants {
    /// Fewer minutes to spare than this is `tight`.
    public static let spareMinutes = 5
    /// A day of boats starts at this hour, so last night's never count for this morning.
    public static let dayStartHour = 3
    /// A ride from the ferry: the wait to be picked up.
    public static let pickupMinutes = 5
    /// How exactly a pin places a door.
    public static let pinAccuracyMeters = 10.0
    /// A walk to or from a place comes before a drive up to this long.
    public static let walkFirstMinutes = 25
}

private struct Candidate {
    var e: Evaluated
    /// On a whole minute, rounded up.
    var there: Date
    /// Whole minutes before (or, negative, after) the time they set.
    var spare: Int

    var id: String { e.sailing.id }
    /// The last departure reported, however old the report: whether it was still in port when the rider set the time.
    var lastReported: Date { max(e.scheduled, e.predicted ?? e.scheduled) }
    var kind: Arrive.Kind { spare < 0 ? .late : spare < ArriveConstants.spareMinutes ? .tight : .early }
}

/// The boats that count for a time: those leaving in the 24 hours from 3:00 AM before it.
private struct BoatDay {
    var day: String
    var start: Date
    var end: Date

    init(_ at: Date, _ zone: String) {
        let date = WBTime.localDate(at, zone)
        let first = WBTime.instant(date: date, hour: ArriveConstants.dayStartHour, minute: 0, zone: zone)
        day = first <= at ? date : WBTime.addDays(date, -1)
        start = WBTime.instant(date: day, hour: ArriveConstants.dayStartHour, minute: 0, zone: zone)
        end = WBTime.instant(date: WBTime.addDays(day, 1), hour: ArriveConstants.dayStartHour, minute: 0, zone: zone)
    }

    func contains(_ departure: Date) -> Bool { departure >= start && departure < end }
}

/// The boats of the time's day, sorted into what the rider can still do.
private struct Boats {
    var all: [Candidate]
    var usable: [Candidate]
    var shown: [Candidate]
    var inTime: Candidate?
    var soonest: Candidate?
    var chosen: Candidate? { inTime ?? soonest }

    /// Flow: docs/flows/arrive-by.md#choose-the-boat-for-the-time
    init(_ all: [Candidate], now: Date, atFrom: Bool, cannot: (Evaluated) -> Bool) {
        self.all = all
        usable = all.filter(\.e.usable)
        let catchable = usable.filter { $0.e.leaveBy >= now }
        // Past its leave time, still in port, and not known to be out of reach. None at the terminal: the answer
        // there is always a boat whose own time is ahead.
        let might = atFrom ? [] : usable.filter { $0.e.leaveBy < now && $0.e.retainUntil > now && !cannot($0.e) }
        let could = Set((catchable + might).map(\.id))
        shown = usable.filter { could.contains($0.id) }
        inTime =
            Self.latest(catchable.filter { $0.spare >= ArriveConstants.spareMinutes })
            ?? Self.latest(catchable.filter { $0.spare >= 0 })
            ?? Self.latest(might.filter { $0.spare >= 0 })
        soonest = catchable.min { $0.there < $1.there }
    }

    /// The latest boat to leave; of two that leave together, the one that gets there first.
    static func latest(_ list: [Candidate]) -> Candidate? {
        list.max {
            $0.e.effectiveDeparture != $1.e.effectiveDeparture
                ? $0.e.effectiveDeparture < $1.e.effectiveDeparture : $0.there > $1.there
        }
    }

    func find(_ id: String?) -> Candidate? { all.first { $0.id == id } }
}

/// Writes the lines, on screen and as heard.
private struct ArriveWords {
    let zone: String
    let style: ClockStyle
    let lang: String

    typealias Clock = (Date) -> String

    /// A line on screen, and as it is heard: times with their day period, ` · ` as a comma.
    func both(_ words: (_ t: Clock, _ spoken: Bool) -> String) -> Said {
        Said(
            text: words({ WBTime.clock($0, zone, style) }, false),
            spoken: L10n.said(lang, words({ WBTime.full($0, zone, style, lang: lang) }, true)))
    }

    /// `key` with the time, or `keyDay` with its day too when it isn't today: `Arrive by 9:00 PM`, `Can't make 8:00 AM
    /// tomorrow`; with `always`, `Arrive by 9:00 PM today` too. A time the rider sets always has its day period: 11:59
    /// may be either.
    func label(_ key: String, _ at: Date, now: Date, always: Bool = false) -> Said {
        let today = WBTime.localDate(now, zone), date = WBTime.localDate(at, zone)
        if date == today, !always { return own(key, at) }
        let day = WBTime.dayLabel(date, today: today, lang: lang)
        let text = L10n.tr(lang, "\(key)Day", ["time": WBTime.full(at, zone, style, lang: lang), "day": day])
        return Said(text: text, spoken: text)
    }

    /// A line with the time the rider set.
    func own(_ key: String, _ at: Date) -> Said {
        let text = L10n.tr(lang, key, ["time": WBTime.full(at, zone, style, lang: lang)])
        return Said(text: text, spoken: text)
    }

    /// Why the time can't be met, the boat that would have, and the soonest there is.
    func problem(_ reason: Arrive.Reason, gone: Candidate?, soonest: Candidate?, at: Date, now: Date) -> Arrive.Problem {
        Arrive.Problem(
            title: own("arrive.\(reason.rawValue)", at), aboard: gone.flatMap { $0.there > now ? line("arrive.aboard", $0.there) : nil },
            soonest: soonest.map { about("arrive.soonest", $0) },
            row: label(reason == .tooLate || reason == .noBoat ? "arrive.cant" : "arrive.by", at, now: now))
    }

    func line(_ key: String, _ at: Date) -> Said { both { t, _ in L10n.tr(lang, key, ["time": t(at)]) } }

    /// `There about 8:52 · 8 min early`, `Soonest is about 7:57, 12 min late`.
    func about(_ key: String, _ b: Candidate) -> Said {
        both { t, spoken in L10n.tr(lang, key, ["time": t(b.there), "diff": diff(b.spare, spoken: spoken)]) }
    }

    /// What the boat after `subject` means for the time.
    /// Flow: docs/flows/arrive-by.md#word-the-lines
    func next(_ subject: Candidate, _ after: Candidate) -> Said {
        func boat(_ key: String, _ form: L10n.VehicleForm) -> Said {
            both { t, _ in
                L10n.tr(lang, key, ["ferry": L10n.vehicle(lang, .ferry, form, time: t(after.e.scheduled)), "time": t(after.there)])
            }
        }
        if subject.spare >= 0, after.kind == .late { return line("arrive.miss", after.there) }
        return after.kind == .tight ? boat("arrive.nextTight", .theTimeStart) : boat("arrive.then", .theTime)
    }

    func row(_ b: Candidate) -> Arrive.Row {
        Arrive.Row(
            sailingId: b.id, kind: b.kind, time: WBTime.full(b.there, zone, style, lang: lang), diff: diff(b.spare, spoken: false),
            spoken: about("arrive.there", b).spoken)
    }

    /// `18 min early`, `3 min early, tight`, `just on time`, `17 min late`.
    func diff(_ spare: Int, spoken: Bool) -> String {
        if spare == 0 { return L10n.tr(lang, "arrive.onTime") }
        let length = length(abs(spare), spoken: spoken)
        if spare < 0 { return L10n.tr(lang, "arrive.late", ["length": length]) }
        let diff = L10n.tr(lang, "arrive.early", ["length": length])
        return spare < ArriveConstants.spareMinutes ? L10n.tr(lang, "arrive.tight", ["diff": diff]) : diff
    }

    /// `8 min`, `1 hr 3 min`; heard `8 minutes`.
    private func length(_ minutes: Int, spoken: Bool) -> String {
        let k = spoken ? "arrive.spoken." : "arrive."
        let h = minutes / 60, m = minutes % 60
        if h == 0 { return L10n.tr(lang, "\(k)min", ["n": "\(m)"]) }
        return m == 0 ? L10n.tr(lang, "\(k)hr", ["h": "\(h)"]) : L10n.tr(lang, "\(k)hrMin", ["h": "\(h)", "m": "\(m)"])
    }
}

public extension Engine {
    /// `Arrive by 9:00 PM`, `Arrive by 8:00 AM tomorrow`; with `always`, `Arrive by 9:00 PM today` too.
    /// Flow: docs/flows/arrive-by.md#set-the-time
    static func arriveByLabel(_ at: Date, now: Date, zone: String, style: ClockStyle, lang: String = "en", always: Bool = false) -> Said {
        ArriveWords(zone: zone, style: style, lang: lang).label("arrive.by", at, now: now, always: always)
    }

    /// `Use 7:57 PM`, `Use 8:00 AM tomorrow`: the button for `useInstead`.
    static func useLabel(_ at: Date, now: Date, zone: String, style: ClockStyle, lang: String = "en") -> Said {
        ArriveWords(zone: zone, style: style, lang: lang).label("ends.useTime", at, now: now)
    }

    /// The time a new setting starts at: the first full hour at least an hour
    /// away that a boat gets the rider there by, among the next 24; with none,
    /// the first full hour.
    /// Flow: docs/flows/arrive-by.md#set-the-time
    static func firstTime(
        board: DepartureBoard, now: Date, plan: Plan, afterMinutes: Int, here: Here? = nil, deviceTimeZone: String
    ) -> Date {
        timeABoatMakes(board: board, now: now, plan: plan, afterMinutes: afterMinutes, here: here, deviceTimeZone: deviceTimeZone)
            ?? hourAhead(now, 0)
    }

    /// The full hour at least an hour away, and `more` after it.
    private static func hourAhead(_ now: Date, _ more: Int) -> Date {
        let hour = (Double(WBTime.millis(now)) / 3_600_000).rounded(.up) + 1
        return Date(timeIntervalSince1970: (hour + Double(more)) * 3600)
    }

    private static func timeABoatMakes(
        board: DepartureBoard, now: Date, plan: Plan, afterMinutes: Int, here: Here?, deviceTimeZone: String
    ) -> Date? {
        (0..<24).lazy.map { hourAhead(now, $0) }.first { at in
            arriving(
                board: board, now: now, plan: plan, arriveBy: ArriveBy(at: at, setAt: now, afterMinutes: afterMinutes), here: here,
                deviceTimeZone: deviceTimeZone, style: .h12
            ).arrive?.reason == nil
        }
    }

    /// The time offered when the rider's can't be met: the soonest arrival, or
    /// with no boat left to take the time a new setting would start at. Nil when
    /// it can be met, when no other can either, and when its day has no timetable.
    /// Flow: docs/flows/arrive-by.md#say-when-it-cant-be-done
    static func useInstead(
        board: DepartureBoard, now: Date, plan: Plan, arriveBy: ArriveBy, here: Here? = nil, deviceTimeZone: String
    ) -> Date? {
        let found = arriving(
            board: board, now: now, plan: plan, arriveBy: arriveBy, here: here, deviceTimeZone: deviceTimeZone, style: .h12)
        guard let arrive = found.arrive, let reason = arrive.reason, reason != .noTimetable else { return nil }
        if arrive.problem?.soonest != nil { return arrive.thereAt }
        return timeABoatMakes(
            board: board, now: now, plan: plan, afterMinutes: arriveBy.afterMinutes, here: here, deviceTimeZone: deviceTimeZone)
    }

    /// The next time the terminal's clock reads `hour:minute`, after `now`:
    /// what a rider means by a time with no date. A repeated hour counts both times.
    /// Flow: docs/flows/arrive-by.md#set-the-time
    static func nextTimeOfDay(hour: Int, minute: Int, now: Date, zone: String) -> Date {
        let today = WBTime.localDate(now, zone)
        let at = WBTime.instant(date: today, hour: hour, minute: minute, zone: zone)
        if at > now { return at }
        if let again = WBTime.repeated(date: today, hour: hour, minute: minute, zone: zone), again > now { return again }
        return WBTime.instant(date: WBTime.addDays(today, 1), hour: hour, minute: minute, zone: zone)
    }

    /// The next time the terminal's clock reads what it does at `at`: a time picked with no date.
    static func nextReading(of at: Date, now: Date, zone: String) -> Date {
        let clock = WBTime.parts(at, zone)
        return nextTimeOfDay(hour: clock.hour, minute: clock.minute, now: now, zone: zone)
    }

    /// The time set after a tap on − or +: `minutes` along the clock's own
    /// reading, at the next time it reads that. In an hour that repeats, that is
    /// the first of the two still ahead on the right side of `at`. A reading a
    /// clock change skips is stepped over. Nil when none is earlier for −, or
    /// later for +.
    /// Flow: docs/flows/arrive-by.md#set-the-time
    static func stepTime(_ at: Date, minutes: Int, now: Date, zone: String) -> Date? {
        let clock = WBTime.parts(at, zone), day = 24 * 60
        // Two hours of steps is more than any clock change.
        for i in 1...8 {
            let wall = (((clock.hour * 60 + clock.minute + minutes * i) % day) + day) % day
            let to = nextTimeOfDay(hour: wall / 60, minute: wall % 60, now: now, zone: zone)
            let read = WBTime.parts(to, zone)
            guard read.hour * 60 + read.minute == wall else { continue }
            let again = WBTime.repeated(date: WBTime.localDate(to, zone), hour: read.hour, minute: read.minute, zone: zone)
            return [to, again].compactMap { $0 }.first { minutes < 0 ? $0 < at : $0 > at }
        }
        return nil
    }

    /// The way a place starts on, from the minutes each way takes: a walk of up
    /// to 25 minutes, else a drive, else a longer walk, else a bike ride. Nil
    /// when no way has a time.
    static func likelyWay(walk: Int?, bike: Int?, drive: Int?) -> AccessMode? {
        if let walk, walk <= ArriveConstants.walkFirstMinutes { return .walk }
        if drive != nil { return .drive }
        if walk != nil { return .walk }
        return bike == nil ? nil : .bike
    }

    /// The answer about the boat that gets the rider there by `arriveBy.at`,
    /// and the lines beside it. Once that time comes `arrive` is nil and the
    /// answer is `Engine.answer`'s own. `picked` is a boat the rider tapped:
    /// the answer stays about it, and the lines say when it gets them there.
    static func arriving(
        board: DepartureBoard, now: Date, plan: Plan, arriveBy: ArriveBy, here: Here? = nil, deviceTimeZone: String,
        style: ClockStyle, lang: String = "en", picked: String? = nil
    ) -> Arriving {
        func answer(_ id: String?) -> Answer {
            Self.answer(
                board: board, now: now, plan: plan, here: here, deviceTimeZone: deviceTimeZone, style: style, lang: lang, picked: id)
        }
        let tapped = picked.map { answer($0) }
        if arriveBy.at <= now { return Arriving(answer: tapped ?? answer(nil), arrive: nil) }

        let tz = board.timeZone
        let day = BoatDay(arriveBy.at, tz)
        let timed = planNow(board: board, now: now, plan: plan)
        let ctx = Context(board: board, now: now, plan: timed, here: timed.untimed ? nil : here, style: style, lang: lang)
        let ofDay = ctx.all.filter { day.contains($0.scheduled) }
        let boats = Boats(
            ofDay.compactMap { e in
                guard let there = thereAt(e, afterMinutes: arriveBy.afterMinutes) else { return nil }
                let spare = (Double(WBTime.millis(arriveBy.at) - WBTime.millis(there)) / 60_000).rounded(.down)
                return Candidate(e: e, there: there, spare: Int(spare))
            }, now: now, atFrom: ctx.atFrom, cannot: { ctx.reach($0) == .cannot })

        let kept = tapped.flatMap { $0.primary?.sailing.id == picked ? $0 : nil }
        let shown = kept ?? answer(boats.chosen?.id)
        let subject = kept != nil ? boats.find(picked) : boats.chosen
        let words = ArriveWords(zone: tz, style: style, lang: lang)
        let why = boats.inTime == nil ? whyNot(boats, board: board, day: day.day, arriveBy: arriveBy, now: now) : nil
        let after = shown.next.flatMap { boats.find($0.sailing.id) }
        return Arriving(
            answer: shown,
            arrive: Arrive(
                by: arriveByLabel(arriveBy.at, now: now, zone: tz, style: style, lang: lang),
                kind: subject?.kind ?? .none,
                reason: why?.reason,
                sailingId: subject?.id,
                thereAt: subject?.there,
                there: subject.map { words.about("arrive.there", $0) },
                next: subject.flatMap { s in after.map { words.next(s, $0) } },
                problem: why.map {
                    words.problem($0.reason, gone: $0.gone, soonest: boats.soonest, at: arriveBy.at, now: now)
                },
                // Flow: docs/flows/arrive-by.md#list-when-each-boat-gets-there
                listed: ofDay.filter { $0.retainUntil > now }.map(\.sailing.id),
                rows: boats.shown.map(words.row)))
    }

    /// When a boat gets the rider there: the timetable's arrival, later by a
    /// fresh delay, plus the minutes after the ferry. Nil without a timetable arrival.
    /// Flow: docs/flows/arrive-by.md#work-out-when-each-boat-gets-there
    private static func thereAt(_ e: Evaluated, afterMinutes: Int) -> Date? {
        guard let arrival = e.sailing.scheduledArrival.flatMap(WBTime.parse) else { return nil }
        let late = e.estimate == .fresh ? e.predicted.map { max(0, WBTime.millis($0) - WBTime.millis(e.scheduled)) } ?? 0 : 0
        let there = Double(WBTime.millis(arrival) + late) / 60_000 + Double(afterMinutes)
        return Date(timeIntervalSince1970: there.rounded(.up) * 60)
    }

    /// Why no boat gets there in time, and the boat that left which the rider may be on.
    /// Flow: docs/flows/arrive-by.md#say-when-it-cant-be-done
    private static func whyNot(
        _ boats: Boats, board: DepartureBoard, day: String, arriveBy: ArriveBy, now: Date
    ) -> (reason: Arrive.Reason, gone: Candidate?) {
        if boats.all.contains(where: { $0.e.sailing.suspension != nil && $0.spare >= 0 && $0.e.retainUntil > now }) {
            return (.mayNotRun, nil)
        }
        if let last = Boats.latest(boats.usable.filter { $0.spare >= 0 }) {
            return last.e.retainUntil <= now && last.lastReported > arriveBy.setAt ? (.left, last) : (.tooLate, nil)
        }
        let status = board.dates.first { $0.date == day }?.status
        let covered = status == .service || status == .noService
        return (boats.chosen == nil && !covered ? .noTimetable : .noBoat, nil)
    }

    /// Minutes between a place the rider set and a terminal, from the travel
    /// table alone: `to` the ferry, or `after` it. The table is built toward
    /// the terminal and reads the same both ways. A drive after the ferry is a
    /// ride, so it has a wait to be picked up instead of parking. `parking` is
    /// the rider's own parking minutes, or nil for the table's.
    /// Flow: docs/flows/arrive-by.md#time-a-place
    static func placeMinutes(  // swiftlint:disable:this function_parameter_count
        table: TravelTable?, terminal: String, mode: AccessMode, latE6: Int, lonE6: Int, leg: PlaceLeg, pace: String, parking: Int?
    ) -> PlaceMinutes {
        let ride = leg == .after && mode == .drive
        let epoch = Date(timeIntervalSince1970: 0)
        let fix = HereFix(
            latE6: latE6, lonE6: lonE6, accuracyMeters: ArriveConstants.pinAccuracyMeters, speedMps: nil, observedAt: epoch,
            injected: false)
        let found = Travel.band(
            table: table, terminal: terminal, mode: mode, fix: fix, now: epoch, parking: ride ? 0 : parking, previous: nil)
        if case .off(let reason) = found { return .off(reason) }
        guard case .band(let band, _) = found, let m = TravelMode(mode), let t = table?.terminals[terminal] else { return .off(.noTable) }
        let floor = Pace.bandFloor(
            mode: m, loMinutes: band.loMinutes, hiMinutes: band.hiMinutes, reachMinutes: band.reachMinutes,
            crossingDelayMinutes: t.crossingDelayMinutes, approachDelayMinutes: t.approachDelayMinutes,
            parkingMinutes: ride ? 0 : parking ?? t.parkAndWalkMinutes, bikeBoardingMinutes: t.bikeBoardingMinutes)
        // A pin doesn't move, so it needs no allowance for an old fix.
        let change = -PaceConstants.agePadMinutes + (ride ? ArriveConstants.pickupMinutes - t.approachDelayMinutes : 0)
        return .minutes(
            max(1, Pace.pacedMinutes(PaceMinutes(hiMinutes: band.hiMinutes + change, floorMinutes: floor + change), pace: pace)))
    }
}
