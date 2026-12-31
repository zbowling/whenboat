import Foundation

/// Everything a surface (app, widget, menu bar, watch, App Intent) needs to
/// render the answer, computed purely from settings + local data + now.
public struct ClockState: Sendable {
    public var route: UserSettings.Route
    public var direction: DirectionChoice?
    public var caption: String?
    public var from: TerminalRef
    public var to: TerminalRef
    public var plan: Plan
    public var board: DepartureBoard
    public var answer: Answer
    public var style: ClockStyle
    public var synthetic: Bool
    /// `Engine.nextTextChange`: when the answer's text can next change.
    public var nextChange: Date
    /// The in-memory location state the answer was computed with (nil: none,
    /// every rule is today's). Only the app's main screen ever sets it; the
    /// widgets, watch, intents and Live Activity are typed-only.
    public var here: Here?
    /// The commute model's choice behind this state (docs/domain/commute-model.md
    /// section 2), or nil for a state of the older kind and on surfaces that
    /// follow the decision.
    public var choice: TripChoice?
    /// What a screen reader hears before the route: `Near you`, `Your way back`; nil for a pick.
    public var spokenCaption: String?
    /// When the trip itself can next change with no new data (the choice's
    /// `nextChange`, or the decision's next leg).
    public var tripNextChange: Date?
    /// The journey line's input (`Journey.youLine`): set only by the main
    /// screen's `tripLocated`, from the same fix as the estimate; nil (no
    /// line) everywhere else. In memory only.
    var journey: YouLineInput?
    /// The plan with the rider's default minutes behind an untimed state (`plan.untimed`), else nil.
    var timedPlan: Plan?
    /// The language every engine string of this state is in (docs/localization.md):
    /// `EngineLanguage.current` on every surface, `en` in tests.
    public var lang: String = "en"

    /// What a reminder starts from: `plan`, or with no time to the terminal
    /// the default minutes, which the sheet shows and the rider can change.
    public var leavePlan: Plan { timedPlan ?? plan }

    /// The same timing for the sheet's initial values and the answer panel's On my way.
    public func reminderTiming(sailingId: String, armed: ArmedReminder?, now: Date) -> (access: SheetDefault, margin: Int) {
        let access = ReminderPlanner.sheetAccessMinutes(
            board: board, sailingId: sailingId, plan: leavePlan, here: here, armedMinutes: armed?.accessMinutes,
            now: now, style: style, lang: lang)
        return (access, armed?.marginMinutes ?? leavePlan.marginMinutes)
    }

    /// The line above FROM (`You · 0.6 mi away · 15 min walk`, nil for
    /// today's route) and what a screen reader hears on FROM. `from` is the
    /// FROM wording the screen speaks (Woodstock's names the dock too);
    /// WhenBoat's is the terminal's name.
    public func youLine(from name: String? = nil) -> YouLineResult {
        var input =
            journey
            ?? YouLineInput(
                location: .off, atFrom: false, atTo: false, crowMm: nil, units: .mi, basis: .atTerminal, ownWay: false,
                accessTo: plan.accessTo, from: from.name)
        if let name { input.from = name }
        return Journey.youLine(input, lang: lang)
    }

    /// Whether the main screen leaves the directions button out
    /// (`Directions.hidden`): the journey line's fix is fresh and gave no
    /// estimate to FROM in `gettingThere`, the way the mode row shows.
    public func hidesDirections(gettingThere: String) -> Bool {
        guard let journey else { return false }
        return Directions.hidden(gettingThere: gettingThere, location: journey.location, hereBand: journey.hereBand)
    }

    /// Upcoming sailings for the rows under the answer (and the timetable):
    /// every sailing still in port (a fresh delay keeps it listed, so the
    /// `Past your usual leave time` note always has its row), with the
    /// engine's status words (`Engine.rows`). `alerts`: when each armed
    /// reminder sounds, by its key, for the row's `Reminder set for 4:50 PM`
    /// (the reminder's own minutes can differ from the plan's leave-by).
    /// `selected` is the boat the panel says when to leave for (`isShowing`),
    /// so another day's first boat isn't until the rider picks it.
    /// Flow: docs/flows/answer.md#list-the-rows
    public func rows(limit: Int?, armed: Set<String>, alerts: [String: Date] = [:], now: Date) -> [SailingRowData] {
        let tz = board.timeZone
        var list = Engine.rowItems(board: board, now: now, plan: plan, here: here, style: style, lang: lang)
        if let limit { list = Array(list.prefix(limit)) }
        return list.map { e, row in
            let key = ReminderPlanner.key(
                region: board.region, serviceDate: e.sailing.serviceDate, tripId: e.sailing.tripId, originId: board.from.id)
            let estimate = Engine.rowEstimate(e, timeZone: tz, style: style, lang: lang)
            return SailingRowData(
                sailing: e.sailing, departure: WBTime.clock(e.scheduled, tz, style),
                day: Labels.rowDay(departure: e.scheduled, now: now, timeZone: tz, lang: lang),
                leaveBy: WBTime.clock(e.leaveBy, tz, style),
                spokenDeparture: WBTime.full(e.scheduled, tz, style, lang: lang),
                spokenLeaveBy: WBTime.full(e.leaveBy, tz, style, lang: lang),
                status: row.kind == .leave ? nil : row.text, statusText: row.text, spokenStatus: row.spoken, kind: row.kind,
                selected: isShowing(e.sailing.id), reminderKey: key, armed: armed.contains(key),
                serviceDate: e.sailing.serviceDate, departureDate: WBTime.localDate(e.scheduled, tz),
                arrival: row.arrival, spokenArrival: row.arrivalSpoken,
                armedAt: armed.contains(key) ? WBTime.full(alerts[key] ?? e.leaveBy, tz, style, lang: lang) : nil,
                spoken: Voice.rowSentence(
                    departure: e.scheduled, now: now, timeZone: tz, style: style, spokenStatus: row.spoken, lang: lang,
                    gate: Self.gate(e.sailing, lang)),
                lang: lang,
                cells: Labels.tableCells(
                    status: row.text, arrival: row.arrival, leaveBy: e.leaveBy, sailing: e.sailing, now: now, timeZone: tz, clock: style,
                    lang: lang),
                tableDay: Labels.tableDay(departure: e.scheduled, now: now, timeZone: tz, lang: lang),
                gate: Self.gate(e.sailing, lang), estimate: estimate?.text, estimatedAt: estimate?.spoken)
        }
    }

    /// `Gate G` on the row of a boat a rider can board here; nil where the terminal has no gates.
    private static func gate(_ s: Sailing, _ lang: String) -> String? {
        guard let gate = s.gate, s.status == .scheduled, s.boarding != .none, s.alighting != .none else { return nil }
        return L10n.gateLabel(gate, lang: lang)
    }

    /// The boat you're on (`Engine.departedRow`, docs/domain/commute-model.md
    /// section 4): the latest boat of the shown pair that has left and not yet
    /// reached its timetable arrival, as a row reading `departed · arrives
    /// 5:45`; nil when there is none. It has no leave-by, reminder or reach
    /// class, and it never changes the answer. Only the app's main rows and
    /// timetable show it.
    public func departedRow(now: Date) -> SailingRowData? {
        guard let row = Engine.departedRow(board: board, now: now, style: style, lang: lang),
            let sailing = board.sailings.first(where: { $0.id == row.sailingId }),
            let scheduled = WBTime.parse(sailing.scheduledDeparture)
        else { return nil }
        let tz = board.timeZone
        let key = ReminderPlanner.key(
            region: board.region, serviceDate: sailing.serviceDate, tripId: sailing.tripId, originId: board.from.id)
        let estimate = Engine.rowEstimate(Engine.evaluate(sailing, now: now, plan: plan), timeZone: tz, style: style, lang: lang)
        return SailingRowData(
            sailing: sailing, departure: WBTime.clock(scheduled, tz, style),
            day: Labels.rowDay(departure: scheduled, now: now, timeZone: tz, lang: lang), leaveBy: WBTime.clock(row.leaveBy, tz, style),
            spokenDeparture: WBTime.full(scheduled, tz, style, lang: lang), spokenLeaveBy: WBTime.full(row.leaveBy, tz, style, lang: lang),
            status: row.text, statusText: row.text, spokenStatus: row.spoken, kind: row.kind, selected: false, reminderKey: key,
            armed: false, serviceDate: sailing.serviceDate, departureDate: WBTime.localDate(scheduled, tz),
            arrival: row.arrival, spokenArrival: row.arrivalSpoken, armedAt: nil,
            spoken: Voice.rowSentence(departure: scheduled, now: now, timeZone: tz, style: style, spokenStatus: row.spoken, lang: lang),
            lang: lang,
            cells: Labels.tableCells(
                status: row.text, arrival: row.arrival, leaveBy: row.leaveBy, sailing: sailing, now: now, timeZone: tz, clock: style,
                lang: lang),
            tableDay: Labels.tableDay(departure: scheduled, now: now, timeZone: tz, lang: lang),
            estimate: estimate?.text, estimatedAt: estimate?.spoken)
    }

    /// The service dates the full timetable lists, in order: today and the next
    /// 7 days, each with a row in `rows` or a line of its own (`Labels.dateLine`),
    /// and yesterday first while `rows` has one of its boats. `rows` is every row
    /// of the list, the boat you're on (`departedRow`) included.
    public func timetableDates(_ rows: [SailingRowData], now: Date) -> [String] {
        let today = WBTime.localDate(now, board.timeZone)
        let quiet = board.dates.filter { $0.date >= today && $0.status != .service }
        let last = WBTime.addDays(today, 7)
        return Set(rows.map(\.serviceDate) + quiet.map(\.date)).filter { $0 <= last }.sorted()
    }

    /// The footnote's operator words, from the engine (`Labels.operatorLine`):
    /// `Golden Gate Ferry timetable`, `… usual schedule` when the answer's
    /// date is carried forward, `Demo timetable` for synthetic data. The date
    /// is the answer's sailing's service date, else the board's own day.
    public var operatorLine: String {
        let date =
            answer.primary?.sailing.serviceDate
            ?? WBTime.parse(board.generatedAt).map { WBTime.localDate($0, board.timeZone) } ?? ""
        return synthetic
            ? Labels.operatorWords(names: [], synthetic: true, carriedForward: false, lang: lang)
            : Labels.operatorLine(board: board, date: date, lang: lang)
    }

    /// The footnote's text segments, with the platform's own words (the
    /// operator's timetable or `Demo timetable`, the realtime word) where
    /// the engine leaves its `operator` placeholder; nothing there when
    /// `operatorWords` is empty. The engine's other segments are verbatim.
    public func footnote(operatorWords: [String]) -> [String] {
        answer.footnote.flatMap { $0.kind == .operator ? operatorWords : [$0.text].compactMap { $0 } }
    }

    /// The footnote as heard, its segments as sentences (`Walk 15 minutes, plus
    /// 5 minutes' margin. Golden Gate Ferry timetable`), the platform's words at
    /// the `operator` placeholder.
    public func footnoteSpoken(operatorWords: [String]) -> String {
        answer.footnote.flatMap { $0.kind == .operator ? operatorWords : [$0.spoken].compactMap { $0 } }
            .joined(separator: L10n.tr(lang, "punct.sentenceJoin"))
    }

    /// The menu-bar string: `12 min` within the hour, `Leave 5:00` further out,
    /// and the engine's headline in every other state (`Timetable expired`,
    /// `No more boats today`, …), never a bare time without its context.
    public func compactTitle(now: Date) -> String {
        guard let p = answer.primary, answer.state == .leave || answer.state == .leaveNow else { return answer.text.headline }
        if answer.state == .leaveNow { return L10n.tr(lang, "answer.leaveNow") }
        if p.secondsRemaining >= 3600 { return absoluteTitle }
        // The catalog has no short `12 min`: another language shows its whole headline (`Sal de aquí en 12 min`).
        return lang == "en" ? "\(p.secondsRemaining / 60) min" : answer.text.headline
    }

    /// The earliest instant anything this state shows can change without new
    /// data: the answer's text (`nextChange`, which includes local midnight and
    /// every fresh estimate going stale), the commute's next direction change,
    /// and each listed row's leave-by passing, its sailing leaving, or its
    /// fresh estimate going stale (an earlier estimate that expires can make a
    /// boat catchable again). Surfaces that tick (app, watch app) wake here.
    public func nextRefresh(now: Date) -> Date {
        var wake = nextChange
        if let d = direction?.nextAutoChange, d < wake { wake = d }
        if let d = tripNextChange, d > now, d < wake { wake = d }
        // (The boat you're on leaving the rows at its timetable arrival is in
        // `nextChange` already: `Engine.nextTextChange`, pinned by every scenario.)
        for e in Engine.evaluateAll(board: board, now: now, plan: plan, here: here) {
            for t in [e.leaveBy.addingTimeInterval(0.001), e.retainUntil, e.estimateExpiry].compactMap({ $0 }) where t > now && t < wake {
                wake = t
            }
        }
        return max(wake, now.addingTimeInterval(0.05))
    }

    /// The answer panel's track at `now` (boat progress,
    /// docs/design/studies/motion/spec-draft.md §10): `Engine.track` with this
    /// state's answer, board, plan, location state and clock style. Only the
    /// app's main screen draws it; every other surface keeps the static foot.
    public func track(now: Date) -> Track {
        Engine.track(answer: answer, board: board, plan: plan, here: here, now: now, style: style, lang: lang)
    }

    /// The answer panel's rail at `now` (the track continuum,
    /// docs/design/track-continuum.md): `Engine.continuum` with this state's
    /// answer, board, plan, location state and clock style. `slowestMinutes`
    /// is the largest T_eff the main screen's mode row offers (nil: the
    /// plan's own), so no mode switch rescales the rail; `noun` is the
    /// route's (`shuttle` on Woodstock). The panel draws the rail and still
    /// speaks `track(now:).panelSpoken` and shows its `Likely boarding`.
    public func rail(now: Date, slowestMinutes: Int? = nil, noun: L10n.Noun = .ferry) -> Rail {
        Engine.continuum(
            answer: answer, board: board, plan: plan, here: railHere, now: now, style: style, lang: lang, noun: noun,
            slowestMinutes: slowestMinutes)
    }

    /// The location the rail's buoy is worded from (track-continuum.md §3.4):
    /// in the way the answer's estimate was made, even once its band is gone,
    /// and none when the drive figure or the straight line sets the minutes.
    private var railHere: Here? {
        switch answer.travelBasis {
        case .band(let mode, _, _, _):
            var here = here
            here?.mode = mode
            return here
        case .driveFloor: return nil
        case .usual, .atTerminal, nil: return here
        }
    }

    /// Until when the panel's words and track stay as shown: the earlier of
    /// the answer's `nextChange`, `track.nextChange` and, when the panel
    /// draws the rail, `rail.nextChange`. The track's ambient settles when
    /// this passes (plus 2 s) without a new answer.
    public func shownUntil(_ track: Track, rail: Rail? = nil) -> Date {
        [track.nextChange, rail?.nextChange].compactMap { $0 }.reduce(nextChange, min)
    }

    /// The main screen's wake-up: `nextRefresh`, or `track.nextChange` and
    /// `rail.nextChange` (a minute step, boarding starting, a departure, a
    /// departed boat's dimming) when sooner, so every step lands on the frame
    /// the number changes. Widgets and the watch, which don't draw the
    /// track, keep `nextRefresh(now:)`.
    public func nextRefresh(now: Date, track: Track, rail: Rail? = nil) -> Date {
        var wake = nextRefresh(now: now)
        for change in [track.nextChange, rail?.nextChange].compactMap({ $0 }) where change > now { wake = min(wake, change) }
        return wake
    }

    /// Stable absolute text for surfaces that cannot update every minute
    /// (`Leave 5:00`, or the engine's headline): `Answer.absoluteTitle`.
    public var absoluteTitle: String { answer.absoluteTitle(style: style, lang: lang) }

    /// `5:20 ferry` in leave states, otherwise nil: `Answer.ferry`.
    public var ferry: String? { answer.ferry(style: style, lang: lang) }
    /// The line under the title when there is no ferry (`Answer.glanceDetail`).
    public var glanceDetail: String? { answer.glanceDetail(style: style, lang: lang) }
    /// The line under them (`Answer.glanceThird`).
    public var glanceThird: String? { answer.glanceThird(style: style, lang: lang) }

    /// `lang`: the engine language (`EngineLanguage.current` on a device).
    public static func make(
        settings: UserSettings, store: SnapshotStore, now: Date, deviceTimeZone: String = TimeZone.current.identifier,
        routeOverride: UserSettings.Route? = nil, lang: String = "en"
    ) -> Self? {
        make(
            settings: settings, store: store, now: now, deviceTimeZone: deviceTimeZone, routeOverride: routeOverride, accessTo: .terminal,
            lang: lang)
    }

    /// `accessTo` is `.dock` for a single-route companion (Woodstock), whose
    /// browsed minutes are the rider's own time to that dock.
    static func make(
        settings: UserSettings, store: SnapshotStore, now: Date, deviceTimeZone: String, routeOverride: UserSettings.Route?,
        accessTo: AccessTarget, lang: String = "en"
    ) -> Self? {
        guard let manifest = store.manifest else { return nil }
        // A terminal renamed since the commute was saved: its id now, the commute's own minutes.
        let catalog = store.terminals
        let settings = settings.following(catalog)
        let routeOverride = routeOverride?.following(catalog)
        let style = settings.clockStyle
        var route = settings.browseRoute
        var plan = Plan(
            accessMinutes: settings.browseAccessMinutes, marginMinutes: settings.browseMarginMinutes, placeLabel: nil,
            ownMinutes: accessTo == .dock, accessTo: accessTo)
        var choice: DirectionChoice?
        var caption = DirectionChooser.browsingWords(lang)
        if routeOverride == nil, !settings.browsing, let c = settings.defaultCommute {
            let ch = DirectionChooser.choose(c, now: now, override: settings.directionOverride)
            choice = ch
            route = .init(region: c.region, from: ch.from, to: ch.to)
            plan = c.plan(ch.direction, driverDefaults: settings.driverDefaults)
            caption = DirectionChooser.caption(ch, zone: c.timeZone, style: style, lang: lang)
        } else if let r = routeOverride {
            route = r
        }
        // A terminal gone for good (retired with no replacement) → the browsing defaults.
        guard store.terminal(route.from) != nil, store.terminal(route.to) != nil else {
            if let t = store.terminals?.terminals, let a = t.first, let b = t.first(where: { a.destinations.contains($0.id) }) {
                route = .init(region: manifest.region, from: a.id, to: b.id)
            } else {
                return nil
            }
            return make(
                settings: {
                    var s = settings; s.browsing = true; s.browseRoute = route; return s
                }(), store: store, now: now, deviceTimeZone: deviceTimeZone, routeOverride: nil, accessTo: accessTo, lang: lang)
        }
        let today = WBTime.localDate(now, manifest.timeZone)
        // Include yesterday so after-midnight trips of the previous service day appear.
        guard let board = store.board(from: route.from, to: route.to, windowStart: WBTime.addDays(today, -1), days: 9, now: now) else {
            return nil
        }
        // The line windows of the terminal on the board, in its zone (browsing too: a
        // drive band from here takes them). Never Woodstock's dock.
        plan.line =
            accessTo == .terminal
            ? DriverDefaults.planLine(settings.driverDefaults, terminal: board.from.id, timeZone: board.timeZone) : nil
        let answer = Engine.answer(board: board, now: now, plan: plan, deviceTimeZone: deviceTimeZone, style: style, lang: lang)
        return Self(
            route: route, direction: choice, caption: caption, from: board.from, to: board.to, plan: plan,
            board: board, answer: answer, style: style, synthetic: board.schedule.synthetic,
            nextChange: Engine.nextTextChange(answer, now: now), lang: lang)
    }
}

public struct SailingRowData: Identifiable, Hashable, Sendable {
    public var sailing: Sailing
    public var departure: String
    /// `tomorrow`, `Mon`, `Mon Dec 14` under the time when the boat departs on
    /// another terminal-local day than today; nil today (`Labels.rowDay`).
    public var day: String?
    public var leaveBy: String
    public var spokenDeparture: String
    public var spokenLeaveBy: String
    /// The engine's status word, or nil when the boat is catchable (the row
    /// then reads `leave 5:00`): `cancelled`, `past leave time`, …
    public var status: String?
    /// The engine's row words, always: `leave 5:00`, `cancelled`, `leave now · might make it`, …
    public var statusText: String
    /// As heard: `leave by 5:00 PM`, `leave now, might make it`, …
    public var spokenStatus: String
    public var kind: RowStatus.Kind
    public var selected: Bool
    public var reminderKey: String
    public var armed: Bool
    public var serviceDate: String
    /// The terminal-local date the boat departs (a GTFS 24:30 trip departs
    /// the day after its service date).
    public var departureDate: String
    /// The engine's `arrives 5:45` (`RowStatus.arrival`); nil on a row the
    /// rider can't take. Only the app's main rows and timetable show it.
    public var arrival: String?
    /// As heard: `arrives at 5:45 PM`.
    public var spokenArrival: String?
    /// When the armed reminder sounds, as heard (`4:50 PM`): the alert's own
    /// time, which is the leave-by only when it was armed with the plan's
    /// minutes. Nil when nothing is armed for the row.
    public var armedAt: String?
    /// The row as one heard sentence (`Voice.rowSentence`): `5:20 PM ferry,
    /// leave by 5:00 PM`; a boat on another day says which, as an
    /// alternative does: `7:10 AM ferry tomorrow, …`, `… ferry on Mon, …`.
    /// For VoiceOver and spoken intent answers.
    public var spoken: String = ""
    /// The engine language the row's words are in.
    public var lang: String = "en"
    /// The row in the timetable's columns (`Labels.tableCells`).
    public var cells = Labels.TableCells()
    /// The heading over the rows of the day the boat departs (`Labels.tableDay`).
    public var tableDay = ""
    /// The gate a boat still to board leaves from (`Gate G`), or nil.
    public var gate: String?
    /// `est. 5:30`, for a boat that runs while its estimate is fresh and
    /// differs from the timetable. Only the app's main rows and timetable show it.
    public var estimate: String?
    /// The estimate's time, as heard (`5:30 PM`).
    public var estimatedAt: String?
    public var id: String { sailing.id }
}
