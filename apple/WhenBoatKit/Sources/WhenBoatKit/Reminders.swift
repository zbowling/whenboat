import Foundation

// "Catch this boat": planning only. Scheduling with the OS lives in the app.
// Pinned by service/fixtures/reminders/cases.json.

public enum ReminderSound: String, Codable, Sendable, CaseIterable { case horn, quiet }

public struct ReminderPlan: Sendable {
    public enum Result: String, Sendable { case armed, tooLate, cancelled, unknownSailing }
    public struct Text: Hashable, Sendable {
        public var title: String?
        public var body: String?
        public var confirmation: String?
        public var summary: String?
        public var message: String?
    }
    public var result: Result
    public var key: String
    public var fireAt: Date?
    public var alternatives: [String]
    public var text: Text
    /// How long before the leave time the alert sounds: `ReminderPlanner.leadMinutes`, or 0 at the leave time.
    public var leadMinutes = 0
}

/// A reminder the rider armed. Persisted locally; survives route changes.
public struct ArmedReminder: Codable, Hashable, Sendable, Identifiable {
    public var key: String
    public var region: String
    public var sailingId: String
    public var serviceDate: String
    public var tripId: String
    public var from: TerminalRef
    public var to: TerminalRef
    public var scheduledDeparture: Date
    public var fireAt: Date
    public var accessMinutes: Int
    public var marginMinutes: Int
    public var sound: ReminderSound
    public var timeZone: String
    /// The planner's notification text, kept so the alert can be re-armed (after
    /// a restore, or when the OS dropped it) without re-planning. Absent in
    /// reminders saved by older builds.
    public var title: String?
    public var body: String?
    /// How long before the leave time `fireAt` is. Absent in reminders saved
    /// by builds that alerted at the leave time.
    public var leadMinutes: Int?
    /// `body` says the boat may not run (`ReminderPlanner.reworded`); nil when it doesn't.
    public var mayNotRun: Bool?
    /// Set for a trip from a saved place: On my way, which follows the rider, isn't about it. Nil when it wasn't.
    public var fromPlace: Bool?
    public var id: String { key }
    /// The leave time the alert is for.
    public var leaveBy: Date { fireAt.addingTimeInterval(Double((leadMinutes ?? 0) * 60)) }

    public init(
        key: String, region: String, sailingId: String, serviceDate: String, tripId: String, from: TerminalRef, to: TerminalRef,
        scheduledDeparture: Date, fireAt: Date, accessMinutes: Int, marginMinutes: Int, sound: ReminderSound, timeZone: String,
        title: String? = nil, body: String? = nil, leadMinutes: Int? = nil, fromPlace: Bool? = nil
    ) {
        self.key = key; self.region = region; self.sailingId = sailingId; self.serviceDate = serviceDate; self.tripId = tripId
        self.from = from; self.to = to; self.scheduledDeparture = scheduledDeparture; self.fireAt = fireAt
        self.accessMinutes = accessMinutes; self.marginMinutes = marginMinutes; self.sound = sound; self.timeZone = timeZone
        self.title = title; self.body = body; self.leadMinutes = leadMinutes; self.fromPlace = fromPlace
    }
}

public enum ReminderPlanner {
    public static func key(region: String, serviceDate: String, tripId: String, originId: String) -> String {
        "\(region)|\(serviceDate)|\(tripId)|\(originId)"
    }

    /// Alternatives offered after a cancellation, a removal or a deadline that
    /// has passed: at most this many.
    public static let maxAlternatives = 2

    /// The days a removal looks for them, from the sailing's own: as many as
    /// the main screen's, so Friday's last boat finds Monday's first ones.
    public static let alternativeDays = 9

    /// An alert sounds this long before the leave time, so the rider still has time to get going.
    public static let leadMinutes = 5

    /// Flow: docs/flows/reminder.md#plan-the-alert
    public static func plan(
        board: DepartureBoard, sailingId: String, now: Date, accessMinutes: Int, marginMinutes: Int,
        sound: ReminderSound, style: ClockStyle, lang: String = "en"
    ) -> ReminderPlan {
        let tz = board.timeZone
        let empty = ReminderPlan.Text(title: nil, body: nil, confirmation: nil, summary: nil, message: nil)
        guard let s = board.sailings.first(where: { $0.id == sailingId }) else {
            var t = empty
            t.message = goneMessage(lang)
            return ReminderPlan(result: .unknownSailing, key: "", fireAt: nil, alternatives: [], text: t)
        }
        let plan = Plan(accessMinutes: accessMinutes, marginMinutes: marginMinutes, placeLabel: nil)
        let k = key(region: board.region, serviceDate: s.serviceDate, tripId: s.tripId, originId: board.from.id)
        let e = Engine.evaluate(s, now: now, plan: plan)
        let alternatives = Self.alternatives(board, after: e.scheduled, excluding: s.id, now: now, plan: plan).map(\.sailing.id)
        let dep = WBTime.full(e.scheduled, tz, style, lang: lang)
        if s.status != .scheduled {
            var t = empty
            t.message = cancelledMessage(dep, lang)
            return ReminderPlan(result: .cancelled, key: k, fireAt: nil, alternatives: alternatives, text: t)
        }
        if e.leaveBy <= now {
            var t = empty
            t.message = L10n.tr(lang, "reminder.leaveNow")
            return ReminderPlan(result: .tooLate, key: k, fireAt: e.leaveBy, alternatives: alternatives, text: t)
        }
        // An alert that would already be due sounds at the leave time instead.
        let early = e.leaveBy.addingTimeInterval(-Double(leadMinutes * 60))
        let soon = early > now
        let fireAt = soon ? early : e.leaveBy
        let fire = WBTime.full(fireAt, tz, style, lang: lang)
        let leave = soon ? WBTime.full(e.leaveBy, tz, style, lang: lang) : nil
        return ReminderPlan(
            result: .armed, key: k, fireAt: fireAt, alternatives: [],
            text: .init(
                title: title(soon: soon, lang), body: body(dep, leaveBy: leave, from: board.from, to: board.to, lang),
                confirmation: confirmation(sound, fire, lang),
                summary: summary(dep, board, access: accessMinutes, margin: marginMinutes, fire: fire, lang), message: nil),
            leadMinutes: soon ? leadMinutes : 0)
    }

    // MARK: Reconcile

    /// Reconciles one armed reminder with a board built from newly arrived data
    /// for its pair, with the reminder's own saved minutes and sound
    /// (docs/domain/leave-time.md, "Reconcile"). The sailing is found first,
    /// by its trip id, or re-keyed when a new timetable renamed it (`locate`).
    /// Then the first matching rule wins: the boat has left (its effective
    /// departure: a fresh earlier estimate, else the timetable time; the saved
    /// departure when the board doesn't list it) → `departed`; data that
    /// doesn't verify its date → `keep` (missing data is never a
    /// cancellation); gone from a board that verifies its date, or cancelled or
    /// skipping the stop → `remove`, with alternatives; an alert (the new
    /// leave-by less the reminder's lead) due at or before now → `fireNow` once
    /// while the saved alert is still ahead (else `keep`); an alert earlier
    /// than the saved one → `moveEarlier`;
    /// otherwise `keep`. Never later, and the same data twice gives `keep` the
    /// second time. Pinned by service/fixtures/reminders `reconcile`.
    /// Flow: docs/flows/reminder.md#reconcile-with-new-data
    public static func reconcile(
        _ r: ArmedReminder, board: DepartureBoard?, now: Date, style: ClockStyle, lang: String = "en"
    ) -> ReminderReconcile {
        let plan = Plan(accessMinutes: r.accessMinutes, marginMinutes: r.marginMinutes, placeLabel: nil)
        let (sailing, rekey) = locate(r, board: board)
        let e = sailing.map { Engine.evaluate($0, now: now, plan: plan) }
        let keep = ReminderReconcile(action: .keep, fireAt: r.fireAt, rekey: rekey)
        // 1. The boat has gone: end the reminder, and never say "Leave now" for it.
        if now >= (e?.effectiveDeparture ?? r.scheduledDeparture) {
            return ReminderReconcile(action: .departed, fireAt: nil, rekey: rekey)
        }
        // 2. Missing data is never a cancellation.
        guard let board, verifies(board, r.serviceDate) else { return keep }
        let tz = board.timeZone
        func remove(_ message: String) -> ReminderReconcile {
            let options = alternatives(board, after: e?.scheduled ?? r.scheduledDeparture, excluding: sailing?.id, now: now, plan: plan)
            return ReminderReconcile(
                action: .remove, fireAt: nil, rekey: rekey, alternatives: options.map(\.sailing.id),
                text: .init(
                    message: message,
                    alternatives: options.map {
                        Labels.alternative(departure: $0.scheduled, now: now, timeZone: tz, style: style, lang: lang)
                    }))
        }
        // 3. Gone from a timetable that verifies its date.
        guard let sailing, let e else { return remove(goneMessage(lang)) }
        let dep = WBTime.full(e.scheduled, tz, style, lang: lang)
        // 4. Cancelled, or skipping this stop: the same words.
        if sailing.status == .cancelled || sailing.status == .skipped { return remove(cancelledMessage(dep, lang)) }
        let alertAt = e.leaveBy.addingTimeInterval(-Double((r.leadMinutes ?? 0) * 60))
        let soon = isSoon(r, leaveBy: e.leaveBy, now: now)
        let leave = soon ? WBTime.full(e.leaveBy, tz, style, lang: lang) : nil
        let mayNotRun = sailing.suspension != nil
        let words = (
            title: title(soon: soon, lang), body: body(dep, leaveBy: leave, from: board.from, to: board.to, mayNotRun: mayNotRun, lang)
        )
        // 5. The alert is already due: sound it once, now, if it hasn't yet.
        if alertAt <= now {
            guard r.fireAt > now else { return keep }
            return ReminderReconcile(action: .fireNow, fireAt: now, rekey: rekey, text: .init(title: words.title, body: words.body))
        }
        // 6. Only earlier: a delay, an estimate that went away or the same data again keeps it.
        guard alertAt < r.fireAt else { return keep }
        let fire = WBTime.full(alertAt, tz, style, lang: lang)
        return ReminderReconcile(
            action: .moveEarlier, fireAt: alertAt, rekey: rekey,
            text: .init(
                title: words.title, body: words.body, confirmation: confirmation(r.sound, fire, lang),
                summary: summary(dep, board, access: r.accessMinutes, margin: r.marginMinutes, fire: fire, lang)))
    }

    /// Whether an alert shown at `now` comes before the leave time it is for,
    /// so it says when to leave: never for one armed at the leave time itself.
    private static func isSoon(_ r: ArmedReminder, leaveBy: Date, now: Date) -> Bool { (r.leadMinutes ?? 0) > 0 && leaveBy > now }

    // MARK: A renamed terminal

    /// `reconcile` for a reminder that may have been armed before one of its
    /// terminals was renamed (the web board's `followTerminals`). The
    /// reminder's terminals are read
    /// through `catalog` (`ArmedReminder.following`), `board` gives the board
    /// for the pair as named now, and the rules run on that. When a terminal
    /// was renamed and the boat is on that board, the outcome carries a
    /// `rekey` to the sailing's ids there, the key under the new origin id
    /// and the new terminals, so the saved reminder, its OS request and the
    /// row's bell all move to the ids the timetable uses now. Without a
    /// rename this is `reconcile` on the reminder as saved.
    ///
    /// `labels`: the names the app gives terminals on screen, keyed by id
    /// (Woodstock's dock labels; empty in WhenBoat). The words are planned
    /// on the board and the reminder `named` with them, so a moved alert's
    /// notice says what the rows say, with a board or without one. Ids, keys
    /// and the terminals a rekey carries stay the data's.
    public static func reconcile(
        _ saved: ArmedReminder, following catalog: TerminalCatalog?, named labels: [String: String] = [:], now: Date,
        style: ClockStyle, lang: String = "en", board: (_ from: String, _ to: String) -> DepartureBoard?
    ) -> ReminderReconcile {
        let r = saved.following(catalog)
        let b = board(r.from.id, r.to.id)
        var out = reconcile(r.named(labels), board: b?.named(labels), now: now, style: style, lang: lang)
        out.rekey = followed(out.rekey, saved: saved, as: r, board: b)
        return out
    }

    /// `deliver` for the same reminder: see `reconcile(_:following:named:…)`.
    /// With `labels` the body names the terminals as shown, with no board too.
    /// Flow: docs/flows/reminder.md#check-again-when-its-due
    public static func deliver(
        _ saved: ArmedReminder, following catalog: TerminalCatalog?, named labels: [String: String] = [:], now: Date,
        style: ClockStyle, lang: String = "en", board: (_ from: String, _ to: String) -> DepartureBoard?
    ) -> ReminderDelivery {
        let r = saved.following(catalog)
        let b = board(r.from.id, r.to.id)
        var out = deliver(r.named(labels), board: b?.named(labels), now: now, style: style, lang: lang)
        out.rekey = followed(out.rekey, saved: saved, as: r, board: b)
        return out
    }

    /// The rekey for `saved` once its terminals are `r`'s: the engine's own
    /// (a renamed trip, found on the new pair's board) with the terminals
    /// added, or one made here for the sailing found by its trip id. Nil when
    /// no terminal changed and the engine gave none, or when the boat isn't
    /// on the board (the reminder then stays under the ids it has).
    private static func followed(
        _ rekey: ReminderRekey?, saved: ArmedReminder, as r: ArmedReminder, board: DepartureBoard?
    ) -> ReminderRekey? {
        guard r.from != saved.from || r.to != saved.to else { return rekey }
        if var k = rekey {
            k.from = r.from
            k.to = r.to
            return k
        }
        guard let s = locate(r, board: board).sailing else { return nil }
        return ReminderRekey(
            tripId: s.tripId, sailingId: s.id,
            key: key(region: r.region, serviceDate: s.serviceDate, tripId: s.tripId, originId: r.from.id), from: r.from, to: r.to)
    }

    /// The reminder's sailing on `board`, found before rule 1: the sailing
    /// with its service date and trip id. A new timetable version can rename
    /// trip ids, so when the board verifies the date and doesn't list the trip
    /// id, the sailing is the one on the board with the same service date and
    /// the same scheduled departure, and `rekey` gives its new trip id, sailing
    /// id and key. None (gone, or retimed) or several (ambiguous) give no
    /// sailing. A board that doesn't verify the date never re-keys.
    /// Flow: docs/flows/reminder.md#find-the-same-sailing
    public static func locate(_ r: ArmedReminder, board: DepartureBoard?) -> (sailing: Sailing?, rekey: ReminderRekey?) {
        guard let board else { return (nil, nil) }
        if let s = board.sailings.first(where: { $0.serviceDate == r.serviceDate && $0.tripId == r.tripId }) { return (s, nil) }
        guard let s = renamed(board, date: r.serviceDate, departure: r.scheduledDeparture) else { return (nil, nil) }
        let k = key(region: r.region, serviceDate: s.serviceDate, tripId: s.tripId, originId: r.from.id)
        return (s, ReminderRekey(tripId: s.tripId, sailingId: s.id, key: k))
    }

    /// The one sailing on a board that verifies `date` with its service date and scheduled departure.
    private static func renamed(_ board: DepartureBoard, date: String, departure: Date) -> Sailing? {
        guard verifies(board, date) else { return nil }
        let same = board.sailings.filter { $0.serviceDate == date && WBTime.parse($0.scheduledDeparture) == departure }
        return same.count == 1 ? same.first : nil
    }

    /// The sailing an open reminder sheet is about on a newer board: by its
    /// id, else followed as `locate` follows an alert's. Nil when it is gone,
    /// and on a board for another pair, whose boats are never it.
    /// Flow: docs/flows/reminder.md#find-the-same-sailing
    public static func sameSailing(_ seen: SeenSailing, board: DepartureBoard) -> Sailing? {
        if let s = board.sailings.first(where: { $0.id == seen.sailingId }) { return s }
        guard seen.isOn(board), let date = seen.serviceDate, let departure = seen.scheduledDeparture else { return nil }
        return renamed(board, date: date, departure: departure)
    }

    /// What the sheet says and offers while `board` doesn't list its sailing.
    /// On a date the board verifies the sailing is gone: up to two catchable
    /// sailings after the departure it last showed, none when it never showed
    /// one. On any other date it may still run, so the sheet says there is no
    /// verified timetable for that date and offers nothing in its place.
    /// Flow: docs/flows/reminder.md#find-the-same-sailing
    public static func unlisted(
        _ seen: SeenSailing, board: DepartureBoard, now: Date, plan: Plan, lang: String = "en"
    ) -> (message: String, alternatives: [String]) {
        if let date = seen.serviceDate, !verifies(board, date),
            let line = Labels.dateLine(date: date, status: .notCovered, today: WBTime.localDate(now, board.timeZone), lang: lang)
        {
            return (line, [])
        }
        guard seen.isOn(board), let departure = seen.scheduledDeparture else { return (goneMessage(lang), []) }
        let after = alternatives(board, after: departure, excluding: seen.sailingId, now: now, plan: plan)
        return (goneMessage(lang), after.map(\.sailing.id))
    }

    /// The alerts that have yet to sound: what a bell, `Reminder set` and
    /// Settings show. One that has sounded stays saved until its boat leaves.
    public static func waiting(_ armed: [ArmedReminder], now: Date) -> [ArmedReminder] { armed.filter { $0.fireAt > now } }

    /// Rule 1's instant, when the reminder ends: the sailing's effective
    /// departure on `board` (a fresh earlier estimate, else the timetable
    /// time), or the saved departure when the board doesn't list it.
    public static func departure(_ r: ArmedReminder, board: DepartureBoard?, now: Date) -> Date {
        let plan = Plan(accessMinutes: r.accessMinutes, marginMinutes: r.marginMinutes, placeLabel: nil)
        return locate(r, board: board).sailing.map { Engine.evaluate($0, now: now, plan: plan).effectiveDeparture }
            ?? r.scheduledDeparture
    }

    // MARK: Delivery

    /// What an alert the OS hands to the app shows (docs/domain/leave-time.md,
    /// "Delivery"): reconcile at the delivery instant, with the newest board
    /// for the reminder's pair (or none). The boat has gone (however late the
    /// OS was; a delay never extends it) → `drop`: nothing, and the reminder
    /// ends. Gone, cancelled or skipping the stop → `remove`: reconcile's
    /// message and alternatives, never the alert. Anything else → `show`: the
    /// alert's title and body, which say when to leave while the leave time
    /// (the earlier of the board's and the saved one) is ahead, and to leave
    /// now from then on. Without a board there is only the title: the alert
    /// keeps the body it was armed with. Pinned by service/fixtures/reminders `deliver`.
    public static func deliver(
        _ r: ArmedReminder, board: DepartureBoard?, now: Date, style: ClockStyle, lang: String = "en"
    ) -> ReminderDelivery {
        let out = reconcile(r, board: board, now: now, style: style, lang: lang)
        switch out.action {
        case .departed:
            return ReminderDelivery(action: .drop, rekey: out.rekey)
        case .remove:
            return ReminderDelivery(
                action: .remove, rekey: out.rekey, alternatives: out.alternatives,
                text: .init(message: out.text.message, alternatives: out.text.alternatives))
        case .keep, .fireNow, .moveEarlier:
            let plan = Plan(accessMinutes: r.accessMinutes, marginMinutes: r.marginMinutes, placeLabel: nil)
            let e = locate(r, board: board).sailing.map { Engine.evaluate($0, now: now, plan: plan) }
            let tz = board?.timeZone ?? r.timeZone
            let dep = WBTime.full(e?.scheduled ?? r.scheduledDeparture, tz, style, lang: lang)
            let leaveBy = min(e?.leaveBy ?? r.leaveBy, r.leaveBy)
            let soon = isSoon(r, leaveBy: leaveBy, now: now)
            let leave = soon ? WBTime.full(leaveBy, tz, style, lang: lang) : nil
            return ReminderDelivery(
                action: .show, rekey: out.rekey,
                text: .init(
                    title: title(soon: soon, lang),
                    body: board.map {
                        body(dep, leaveBy: leave, from: $0.from, to: $0.to, mayNotRun: e?.sailing.suspension != nil, lang)
                    }))
        }
    }

    /// The reminder an alert the OS hands over is judged by: the one armed
    /// under its identifier, else the one its request carries
    /// (`ArmedReminder.userInfoValue`). A request can outlive its armed key: a
    /// renamed trip re-keys a reminder whose alert is due that very second,
    /// and saved reminders a later build can't read. Nil when there's neither.
    public static func delivered(_ identifier: String, armed: [ArmedReminder], carried: ArmedReminder?) -> ArmedReminder? {
        armed.first { $0.key == identifier } ?? carried.flatMap { $0.key == identifier ? $0 : nil }
    }

    /// A confirmation on screen for `confirmed` after a renamed trip re-keyed
    /// its reminder from `old`: only the ids follow, so it still states the
    /// alert it confirmed. When the same data then moved the alert earlier or
    /// sounded it (`moveEarlier`, `fireNow`), the followed confirmation no
    /// longer holds (`confirmationHolds`), as without a rename: the screen
    /// never confirms an alert that isn't set.
    public static func followRekey(_ confirmed: ArmedReminder, from old: String, to rekey: ReminderRekey) -> ArmedReminder {
        confirmed.key == old ? confirmed.rekeyed(rekey) : confirmed
    }

    /// Whether a confirmation shown for `confirmed` (`Boat horn set for 4:57
    /// PM` and its summary) still says what is armed: the same reminder is in
    /// `armed` with the same alert instant, sound and minutes, the alert has
    /// yet to sound, and its boat hasn't gone (rule 1). Removing the reminder,
    /// re-arming it differently, the alert sounding, Reset or the boat leaving
    /// all end it, so the screen never confirms an alert that isn't set.
    public static func confirmationHolds(
        _ confirmed: ArmedReminder, armed: [ArmedReminder], board: DepartureBoard?, now: Date
    )
        -> Bool
    {
        guard let r = armed.first(where: { $0.key == confirmed.key }), r.fireAt == confirmed.fireAt, r.sound == confirmed.sound,
            r.accessMinutes == confirmed.accessMinutes, r.marginMinutes == confirmed.marginMinutes
        else { return false }
        return now < confirmationEnd(r, board: board, now: now)
    }

    /// When a confirmation for `r` ends if nothing changes: as the alert sounds, or its boat leaves before that.
    public static func confirmationEnd(_ r: ArmedReminder, board: DepartureBoard?, now: Date) -> Date {
        min(r.fireAt, departure(r, board: board, now: now))
    }

    /// The board verifies `date` (its per-pair status is service or no service).
    public static func verifies(_ board: DepartureBoard, _ date: String) -> Bool {
        guard let status = board.dates.first(where: { $0.date == date })?.status else { return false }
        return status == .service || status == .noService
    }

    /// Up to two catchable sailings departing after `after` (by timetable time).
    static func alternatives(_ board: DepartureBoard, after: Date, excluding id: String?, now: Date, plan: Plan) -> [Evaluated] {
        Array(Engine.catchable(board, now: now, plan: plan).filter { $0.sailing.id != id && $0.scheduled > after }.prefix(maxAlternatives))
    }
}

/// A sailing as an open reminder sheet last showed it. Without a date or a
/// departure when no board has listed it.
public struct SeenSailing: Hashable, Sendable {
    public var sailingId: String
    public var serviceDate: String?
    public var scheduledDeparture: Date?

    public init(sailingId: String, serviceDate: String? = nil, scheduledDeparture: Date? = nil) {
        self.sailingId = sailingId; self.serviceDate = serviceDate; self.scheduledDeparture = scheduledDeparture
    }

    public init(_ s: Sailing) {
        self.init(sailingId: s.id, serviceDate: s.serviceDate, scheduledDeparture: WBTime.parse(s.scheduledDeparture))
    }

    /// The sailing as its leave alert saved it.
    public init(_ r: ArmedReminder) {
        self.init(sailingId: r.sailingId, serviceDate: r.serviceDate, scheduledDeparture: r.scheduledDeparture)
    }

    /// Whether a board is for the pair in this sailing's id.
    func isOn(_ board: DepartureBoard) -> Bool {
        guard let own = SailingAddress(sailingId: sailingId) else { return false }
        return own.from == board.from.id && own.to == board.to.id
    }
}

/// What reconciling one armed reminder with new data decided, and the words
/// the rider sees (docs/domain/leave-time.md, "Reconcile").
public struct ReminderReconcile: Hashable, Sendable {
    public enum Action: String, Sendable {
        /// The boat has left: end the reminder silently.
        case departed
        /// Nothing changes (and nothing is said).
        case keep
        /// Gone, cancelled or skipping the stop: remove it, say why, offer alternatives.
        case remove
        /// The revised deadline has passed and the alert hasn't sounded: deliver it once, now.
        case fireNow
        /// A fresh earlier estimate: replace the OS request at the earlier instant.
        case moveEarlier
    }

    public struct Text: Hashable, Sendable {
        /// The alert's title and body (`fireNow`, `moveEarlier`).
        public var title: String?
        public var body: String?
        /// `Boat horn set for 4:57 PM` and the summary (`moveEarlier`), shown
        /// only after the OS accepted the new request.
        public var confirmation: String?
        public var summary: String?
        /// Why it was removed (`remove`).
        public var message: String?
        /// `Use the 6:05 PM ferry`, one per alternative, in order.
        public var alternatives: [String]

        public init(
            title: String? = nil, body: String? = nil, confirmation: String? = nil, summary: String? = nil, message: String? = nil,
            alternatives: [String] = []
        ) {
            self.title = title; self.body = body; self.confirmation = confirmation; self.summary = summary
            self.message = message; self.alternatives = alternatives
        }
    }

    public var action: Action
    /// The alert instant after reconciling: `now` after `fireNow`, the earlier
    /// instant after `moveEarlier`, unchanged after `keep`; nil once removed or ended.
    public var fireAt: Date?
    /// A new timetable renamed the reminder's trip: its new ids, applied
    /// silently before the action (nil whenever the trip id didn't change).
    public var rekey: ReminderRekey?
    /// Sailing ids offered instead (`remove` only).
    public var alternatives: [String]
    public var text: Text

    public init(action: Action, fireAt: Date?, rekey: ReminderRekey? = nil, alternatives: [String] = [], text: Text = .init()) {
        self.action = action; self.fireAt = fireAt; self.rekey = rekey; self.alternatives = alternatives; self.text = text
    }
}

/// The same sailing under a new trip id (a new timetable version renamed
/// it): the reminder carries these from now on. Not a new alert.
public struct ReminderRekey: Hashable, Sendable {
    public var tripId: String
    public var sailingId: String
    /// `{region}|{serviceDate}|{tripId}|{originTerminalId}` with the new trip id.
    public var key: String
    /// The reminder's terminals under their new ids, when the timetable
    /// renamed one (`ReminderPlanner.reconcile(_:following:…)`); nil when
    /// they are unchanged.
    public var from: TerminalRef?
    public var to: TerminalRef?

    public init(tripId: String, sailingId: String, key: String, from: TerminalRef? = nil, to: TerminalRef? = nil) {
        self.tripId = tripId; self.sailingId = sailingId; self.key = key
        self.from = from; self.to = to
    }
}

extension ArmedReminder {
    /// The reminder under its sailing's new ids; the alert, minutes and sound
    /// are unchanged.
    public func rekeyed(_ k: ReminderRekey) -> Self {
        var r = self
        r.key = k.key
        r.tripId = k.tripId
        r.sailingId = k.sailingId
        if let from = k.from { r.from = from }
        if let to = k.to { r.to = to }
        return r
    }

    /// The reminder with its terminals as `catalog` names them now
    /// (`TerminalCatalog.resolved`): one armed before a terminal was renamed
    /// keeps the retired id, and a board asked for by that id doesn't exist.
    /// Only the two terminals change; the key and sailing id follow once the
    /// boat is found on the new pair's board (`ReminderPlanner.reconcile(_:
    /// following:…)`). Unchanged when the catalog retires neither, when one
    /// is gone for good, or when both ends would become one terminal.
    public func following(_ catalog: TerminalCatalog?) -> Self {
        guard let catalog, !catalog.retired.isEmpty,
            let f = catalog.resolved(from.id), let t = catalog.resolved(to.id), f != t, f != from.id || t != to.id,
            let a = catalog.terminals.first(where: { $0.id == f }), let b = catalog.terminals.first(where: { $0.id == t })
        else { return self }
        var r = self
        r.from = a.ref
        r.to = b.ref
        return r
    }

    /// The `userInfo` entry under which an OS request carries its reminder,
    /// so the alert can be judged at delivery even when nothing is armed under
    /// its identifier any more (`ReminderPlanner.delivered`).
    public static let userInfoKey = "reminder"

    /// The reminder as a `userInfo` value (property-list `Data`).
    public var userInfoValue: Data? { try? JSONEncoder.wb.encode(self) }

    /// The reminder a request carries, or nil when it carries none (a request
    /// from an older build) or one this build can't read.
    public init?(userInfoValue: Any?) {
        guard let data = userInfoValue as? Data, let r = try? JSONDecoder.wb.decode(Self.self, from: data) else { return nil }
        self = r
    }
}

/// What an armed alert the OS delivers shows (docs/domain/leave-time.md,
/// "Delivery"): `ReminderPlanner.deliver`.
public struct ReminderDelivery: Hashable, Sendable {
    public enum Action: String, Sendable {
        /// The alert's title and body, stamped with the delivery instant.
        case show
        /// The boat has gone: nothing, and the reminder ends.
        case drop
        /// Gone, cancelled or skipping the stop: the removal message and
        /// alternatives, never the alert.
        case remove
    }

    public var action: Action
    /// Reconcile's re-key at the delivery instant.
    public var rekey: ReminderRekey?
    /// Sailing ids offered instead (`remove` only).
    public var alternatives: [String]
    /// Title and body (`show`); message and alternative labels (`remove`).
    public var text: ReminderReconcile.Text

    public init(action: Action, rekey: ReminderRekey? = nil, alternatives: [String] = [], text: ReminderReconcile.Text = .init()) {
        self.action = action; self.rekey = rekey; self.alternatives = alternatives; self.text = text
    }
}
