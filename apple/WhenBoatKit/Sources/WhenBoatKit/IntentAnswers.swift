import Foundation

// What each App Intent answers (docs/domain/siri.md), worked out from what an
// intent may read: the settings, the trip decision (never the trip memory),
// the timetable on the device and the injected instant. Never location. The
// words are `Voice`'s; the intents only hand them to Siri. Kept here, apart
// from the App Intents, so the rules run in `swift test` (IntentAnswersTests).

public enum IntentAnswers {
    /// Everything an intent reads, in one value.
    public struct Inputs: Sendable {
        public var settings: UserSettings
        public var store: SnapshotStore
        public var decision: TripDecision?
        public var now: Date
        /// `WhenBoat` or `Woodstock`, for `Open WhenBoat once…`.
        public var appName: String
        /// A single-route companion's pair (Woodstock), else nil.
        public var only: FixedPair?
        public var deviceTimeZone: String
        /// The engine language every reply is in (`EngineLanguage.current` on a device).
        public var lang: String
        /// The app's too-far flag, read from the shared container (nil: none saved).
        public var tooFarFlag: TooFarFlag?

        public init(
            settings: UserSettings, store: SnapshotStore, decision: TripDecision?, now: Date, appName: String, only: FixedPair? = nil,
            deviceTimeZone: String = TimeZone.current.identifier, tooFarFlag: TooFarFlag? = nil, lang: String = "en"
        ) {
            self.settings = settings; self.store = store; self.decision = decision; self.now = now; self.appName = appName
            self.only = only; self.deviceTimeZone = deviceTimeZone; self.tooFarFlag = tooFarFlag; self.lang = lang
        }

        var accessTo: AccessTarget { only == nil ? .terminal : .dock }

        /// Whether there is a trip to answer for: never a pair nobody chose.
        public var known: Bool { TripSurface.known(settings: settings, store: store, decision: decision, now: now, only: only) }

        /// The trip the app would show, without location (`TripSurface.state`); nil when none is known.
        public var shown: ClockState? {
            guard known else { return nil }
            return TripSurface.state(
                settings: settings, store: store, decision: decision, now: now, deviceTimeZone: deviceTimeZone, only: only,
                tooFarFlag: tooFarFlag, lang: lang)
        }

        /// What to say when there is no trip `shown`: the timetable is missing, or else the rider's terminal is.
        public var missing: String {
            store.manifest == nil || known
                ? Voice.needsTimetable(appName: appName, lang: lang) : Voice.pickTerminal(appName: appName, lang: lang)
        }

        /// The state for a pair that may not be the one shown, with the rider's usual time to its FROM.
        public func state(from: String, to: String) -> ClockState? {
            let usual = TripSurface.usual(settings: settings, decision: decision, from: from, catalog: store.terminals)
            return ClockState.make(
                settings: settings, store: store, now: now, deviceTimeZone: deviceTimeZone,
                leg: TripLeg(at: now, from: from, to: to, minutes: usual.minutes, mode: usual.mode, pastDate: usual.pastDate),
                accessTo: accessTo, tooFarFlag: tooFarFlag,
                untimed: TripSurface.untimed(
                    settings: settings, decision: decision, from: from, learned: usual.source == .learned, catalog: store.terminals),
                neverTimed: TripSurface.neverTimed(
                    settings: settings, decision: decision, from: from, learned: usual.source == .learned, catalog: store.terminals),
                lang: lang)
        }
    }

    /// What the snippet beside the dialog shows.
    public enum Shown: Sendable {
        case answer(ClockState)
        case rows(ClockState)
        case message(String)
    }

    public struct Reply: Sendable {
        public var dialog: VoiceDialog
        public var shown: Shown
        public init(dialog: VoiceDialog, shown: Shown) { self.dialog = dialog; self.shown = shown }

        static func message(_ text: String) -> Self { Self(dialog: VoiceDialog(full: text, supporting: text), shown: .message(text)) }
    }

    // MARK: When to leave

    /// "When should I leave for my ferry?": the answer dialog for the trip the app would show.
    public static func whenToLeave(_ i: Inputs) -> Reply {
        guard let s = i.shown else { return .message(i.missing) }
        return Reply(dialog: answer(s), shown: .answer(s))
    }

    /// The answer dialog for a state, in the state's language.
    public static func answer(_ s: ClockState, also: String? = nil) -> VoiceDialog {
        Voice.answer(s.answer, from: s.from, to: s.to, demo: s.synthetic, also: also, lang: s.lang)
    }

    // MARK: Remind me to leave

    /// What `Remind me to leave` does (docs/domain/siri.md "Reminders").
    public enum Reminder: Sendable {
        /// Sets the leave alert for this boat, with this plan's minutes.
        case arm(ClockState, Sailing, Plan)
        /// Opens the app on this boat's reminder sheet and sets nothing: the answer has no leave time.
        case open(sailingId: String, dialog: VoiceDialog)
        case say(VoiceDialog)
    }

    /// The boat to set an alert for: `sailingId` when the rider chose one, on
    /// any pair; else the next one the way of `pair` (Woodstock's direction),
    /// or of the trip shown. With no time to the terminal there are no
    /// minutes to work an alert out from, so the rider picks them in the sheet.
    public static func remind(_ i: Inputs, sailingId: String? = nil, pair: TripPair? = nil) -> Reminder {
        func say(_ text: String) -> Reminder { .say(VoiceDialog(full: text, supporting: text)) }
        let gone = say(Voice.sentences(i.lang).sailingGone)
        var way = pair
        if let sailingId {
            guard let address = SailingAddress(sailingId: sailingId) else { return gone }
            way = TripPair(from: address.from, to: address.to)
        }
        let shown = i.shown
        let state =
            if let way, way != shown.map({ TripPair(from: $0.route.from, to: $0.route.to) }) {
                i.state(from: way.from, to: way.to)
            } else {
                shown
            }
        guard let state else { return i.store.manifest != nil && sailingId != nil ? gone : say(i.missing) }
        guard let target = sailingId ?? state.answer.primary?.sailing.id else {
            // No boat to catch: the engine's spoken `No more boats today. Next: …`.
            return .say(answer(state))
        }
        guard let sailing = state.board.sailings.first(where: { $0.id == target }) else {
            return say(Voice.missingSailing(target, board: state.board, now: i.now, lang: i.lang))
        }
        guard !Engine.planNow(board: state.board, now: i.now, plan: state.plan).untimed else {
            return .open(sailingId: target, dialog: opening(state, sailing))
        }
        return .arm(state, sailing, state.leavePlan)
    }

    /// Said as the sheet opens: the answer (`Your boat departs in …`), or for
    /// another boat than the answer's, that boat (`5:20 PM ferry`).
    private static func opening(_ s: ClockState, _ sailing: Sailing) -> VoiceDialog {
        guard sailing.id != s.answer.primary?.sailing.id, let departure = WBTime.parse(sailing.scheduledDeparture) else { return answer(s) }
        let time = WBTime.full(departure, s.board.timeZone, s.style, lang: s.lang)
        let title = L10n.tr(s.lang, "voice.entityTitle", ["time": time])
        return VoiceDialog(full: title, supporting: title)
    }

    // MARK: Next ferries

    /// "Next ferries" with an optional From and To (docs/domain/siri.md "One
    /// terminal named" and the NextFerriesIntent fix): neither is the rider's
    /// trip; one is `terminalChoice`, then the answer dialog with `also`; the
    /// same terminal twice, a pair the catalog doesn't join or a terminal it
    /// no longer lists is said so, never answered with the rider's own trip.
    public static func nextFerries(_ i: Inputs, from: String?, to: String?) -> Reply {
        let lang = i.lang
        guard let catalog = i.store.terminals, i.store.manifest != nil else {
            return .message(Voice.needsTimetable(appName: i.appName, lang: lang))
        }
        let from = from.map { catalog.resolved($0) ?? $0 }
        let to = to.map { catalog.resolved($0) ?? $0 }
        switch (from, to) {
        case (nil, nil):
            guard let s = i.shown else { return .message(i.missing) }
            return rows(s, i)
        case (let a?, let b?):
            // A terminal the timetable no longer lists (renamed or removed since the Shortcut was made).
            guard let ta = i.store.terminal(a), let tb = i.store.terminal(b) else {
                return .message(Voice.sentences(lang).terminalGone)
            }
            if a == b { return .message(Voice.sameTerminal(ta.ref, lang: lang)) }
            guard ta.destinations.contains(b) else { return .message(Voice.noRoute(from: ta.ref, to: tb.ref, lang: lang)) }
            guard let s = i.state(from: a, to: b) else { return .message(Voice.needsTimetable(appName: i.appName, lang: lang)) }
            return rows(s, i)
        case (let a?, nil):
            return oneTerminal(a, end: .from, i)
        case (nil, let b?):
            return oneTerminal(b, end: .to, i)
        }
    }

    static func rows(_ s: ClockState, _ i: Inputs) -> Reply {
        let rows = Engine.rows(board: s.board, now: i.now, plan: s.plan, style: s.style, lang: s.lang)
        let dialog = Voice.nextFerries(
            answer: s.answer, rows: rows, board: s.board, now: i.now, style: s.style, demo: s.synthetic, lang: s.lang)
        return Reply(dialog: dialog, shown: .rows(s))
    }

    /// One terminal named: the engine picks the other end, then answers for the pair.
    static func oneTerminal(_ fixed: String, end: Voice.End, _ i: Inputs) -> Reply {
        guard let t = i.store.terminal(fixed) else { return .message(Voice.sentences(i.lang).terminalGone) }
        let choice = pick(fixed: t, end: end, i)
        guard let other = choice.pick else { return .message(choice.message ?? Voice.noTimetable(t.ref, end: end, lang: i.lang)) }
        let (a, b) = end == .from ? (t.id, other.id) : (other.id, t.id)
        guard let s = i.state(from: a, to: b) else { return .message(Voice.needsTimetable(appName: i.appName, lang: i.lang)) }
        return Reply(dialog: answer(s, also: choice.also), shown: .answer(s))
    }

    /// `Voice.terminalChoice` with the options and the remembered other end read from the device.
    public static func pick(fixed: Terminal, end: Voice.End, _ i: Inputs) -> Voice.TerminalPick {
        Voice.terminalChoice(
            fixed: fixed.ref, end: end, options: options(fixed: fixed.id, end: end, store: i.store, now: i.now),
            remembered: remembered(fixed: fixed.id, end: end, settings: i.settings, decision: i.decision, catalog: i.store.terminals),
            lang: i.lang)
    }

    /// The pair "open on this terminal" shows (Spotlight): from it to the engine's pick; nil with no options.
    public static func openPair(_ terminal: String, _ i: Inputs) -> TripPair? {
        guard let catalog = i.store.terminals, let t = i.store.terminal(catalog.resolved(terminal) ?? terminal),
            let other = pick(fixed: t, end: .from, i).pick
        else { return nil }
        return TripPair(from: t.id, to: other.id)
    }

    /// The terminals the catalog pairs with `fixed` (its destinations for
    /// `from`; the terminals listing it as a destination for `to`), each with
    /// the sailings the device's timetable lists for the pair departing today
    /// through six days ahead (terminal-local dates).
    public static func options(fixed: String, end: Voice.End, store: SnapshotStore, now: Date) -> [Voice.Option] {
        guard let terminals = store.terminals?.terminals, let manifest = store.manifest else { return [] }
        let others: [Terminal]
        switch end {
        case .from: others = TerminalChoice.destinations(from: fixed, in: terminals)
        case .to: others = TerminalChoice.byName(terminals.filter { $0.id != fixed && $0.destinations.contains(fixed) })
        }
        let today = WBTime.localDate(now, manifest.timeZone)
        let last = WBTime.addDays(today, optionDays - 1)
        return others.map { other in
            let (a, b) = end == .from ? (fixed, other.id) : (other.id, fixed)
            let board = store.board(from: a, to: b, windowStart: today, days: optionDays, now: now)
            let count =
                board?.sailings.filter { s in
                    guard let dep = WBTime.parse(s.scheduledDeparture) else { return false }
                    let d = WBTime.localDate(dep, manifest.timeZone)
                    return d >= today && d <= last
                }.count ?? 0
            return Voice.Option(terminal: other.ref, sailings: count)
        }
    }

    /// Today and the next six terminal-local dates.
    public static let optionDays = 7

    /// The rider's usual other end for `fixed`, from what an intent may read:
    /// the trip decision's legs (the way the app plans the rider's day), then
    /// the setup's pair. A leg or pair the same way first, then the way back
    /// (from work, the usual other end is home). Never the trip memory, which
    /// stays in the app (`TripFileTests`).
    public static func remembered(
        fixed: String, end: Voice.End, settings: UserSettings, decision: TripDecision?, catalog: TerminalCatalog?
    ) -> String? {
        func id(_ s: String) -> String { catalog?.resolved(s) ?? s }
        var pairs = (decision?.timeline ?? []).reversed().map { TripPair(from: id($0.from), to: id($0.to)) }
        if let seed = settings.seed { pairs.append(TripPair(from: id(seed.from), to: id(seed.to))) }
        let same = pairs.first { (end == .from ? $0.from : $0.to) == fixed }
        if let p = same { return end == .from ? p.to : p.from }
        let back = pairs.first { (end == .from ? $0.to : $0.from) == fixed }
        return back.map { end == .from ? $0.from : $0.to }
    }

    // MARK: Woodstock

    /// The shuttle's two ways, the one the app shows first; empty before there is a timetable.
    public static func shuttleWays(_ i: Inputs) -> [(from: TerminalRef, to: TerminalRef)] {
        guard let shown = i.shown else { return [] }
        return [(shown.from, shown.to), (shown.to, shown.from)]
    }

    /// "Remind me for the next shuttle" with no way given: the way from the
    /// dock the rider is `at` (towards the side they're not on) when known,
    /// else nil, and the intent asks between both. The way the app shows is
    /// where the rider went last, never taken as where they are. Intents pass
    /// nil (they read no location).
    public static func shuttleWay(_ i: Inputs, at: String?) -> TripPair? {
        guard let at else { return nil }
        return shuttleWays(i).first { $0.from.id == at }.map { TripPair(from: $0.from.id, to: $0.to.id) }
    }

    /// "When's the next shuttle?": both directions, the one the app shows
    /// first. `at` is the dock the rider is at when known; intents pass nil
    /// (they read no location).
    public static func shuttle(_ i: Inputs, at: String? = nil) -> Reply {
        guard let shown = i.shown else { return .message(Voice.needsTimetable(appName: i.appName, lang: i.lang)) }
        var directions = [Voice.ShuttleDirection(answer: shown.answer, from: shown.from, to: shown.to)]
        if let back = i.state(from: shown.to.id, to: shown.from.id) {
            directions.append(Voice.ShuttleDirection(answer: back.answer, from: back.from, to: back.to))
        }
        return Reply(dialog: Voice.shuttle(directions, at: at, demo: shown.synthetic, lang: i.lang), shown: .answer(shown))
    }
}
