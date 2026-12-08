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
    public var id: String { key }

    public init(
        key: String, region: String, sailingId: String, serviceDate: String, tripId: String, from: TerminalRef, to: TerminalRef,
        scheduledDeparture: Date, fireAt: Date, accessMinutes: Int, marginMinutes: Int, sound: ReminderSound, timeZone: String,
        title: String? = nil, body: String? = nil
    ) {
        self.key = key; self.region = region; self.sailingId = sailingId; self.serviceDate = serviceDate; self.tripId = tripId
        self.from = from; self.to = to; self.scheduledDeparture = scheduledDeparture; self.fireAt = fireAt
        self.accessMinutes = accessMinutes; self.marginMinutes = marginMinutes; self.sound = sound; self.timeZone = timeZone
        self.title = title; self.body = body
    }
}

public enum ReminderPlanner {
    public static func key(region: String, serviceDate: String, tripId: String, originId: String) -> String {
        "\(region)|\(serviceDate)|\(tripId)|\(originId)"
    }

    /// Alternatives offered after a cancellation, a removal or a deadline that
    /// has passed: at most this many.
    public static let maxAlternatives = 2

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
        let fire = WBTime.full(e.leaveBy, tz, style, lang: lang)
        return ReminderPlan(
            result: .armed, key: k, fireAt: e.leaveBy, alternatives: [],
            text: .init(
                title: title(lang), body: body(dep, from: board.from, to: board.to, lang),
                confirmation: confirmation(sound, fire, lang),
                summary: summary(dep, board, access: accessMinutes, margin: marginMinutes, fire: fire, lang), message: nil))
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
    /// skipping the stop → `remove`, with alternatives; a new leave-by at or
    /// before now → `fireNow` once while the saved alert is still ahead (else
    /// `keep`); a new leave-by earlier than the saved alert → `moveEarlier`;
    /// otherwise `keep`. Never later, and the same data twice gives `keep` the
    /// second time. Pinned by service/fixtures/reminders `reconcile`.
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
        // 5. The new deadline has passed: sound the alert once, now, if it hasn't yet.
        if e.leaveBy <= now {
            guard r.fireAt > now else { return keep }
            return ReminderReconcile(
                action: .fireNow, fireAt: now, rekey: rekey,
                text: .init(title: title(lang), body: body(dep, from: board.from, to: board.to, lang)))
        }
        // 6. Only earlier: a delay, an estimate that went away or the same data again keeps it.
        guard e.leaveBy < r.fireAt else { return keep }
        let fire = WBTime.full(e.leaveBy, tz, style, lang: lang)
        return ReminderReconcile(
            action: .moveEarlier, fireAt: e.leaveBy, rekey: rekey,
            text: .init(
                title: title(lang), body: body(dep, from: board.from, to: board.to, lang),
                confirmation: confirmation(r.sound, fire, lang),
                summary: summary(dep, board, access: r.accessMinutes, margin: r.marginMinutes, fire: fire, lang)))
    }

    // MARK: A renamed terminal

    /// `reconcile` for a reminder that may have been armed before one of its
    /// terminals was renamed (review 2026-12-06 b, finding 1, for reminders;
    /// the web board's `followTerminals`). The reminder's terminals are read
    /// through `catalog` (`ArmedReminder.following`), `board` gives the board
    /// for the pair as named now, and the rules run on that. When a terminal
    /// was renamed and the boat is on that board, the outcome carries a
    /// `rekey` to the sailing's ids there, the key under the new origin id
    /// and the new terminals, so the saved reminder, its OS request and the
    /// row's bell all move to the ids the timetable uses now. Without a
    /// rename this is `reconcile` on the reminder as saved.
    public static func reconcile(
        _ saved: ArmedReminder, following catalog: TerminalCatalog?, now: Date, style: ClockStyle, lang: String = "en",
        board: (_ from: String, _ to: String) -> DepartureBoard?
    ) -> ReminderReconcile {
        let r = saved.following(catalog)
        let b = board(r.from.id, r.to.id)
        var out = reconcile(r, board: b, now: now, style: style, lang: lang)
        out.rekey = followed(out.rekey, saved: saved, as: r, board: b)
        return out
    }

    /// `deliver` for the same reminder: see `reconcile(_:following:…)`.
    public static func deliver(
        _ saved: ArmedReminder, following catalog: TerminalCatalog?, now: Date, style: ClockStyle, lang: String = "en",
        board: (_ from: String, _ to: String) -> DepartureBoard?
    ) -> ReminderDelivery {
        let r = saved.following(catalog)
        let b = board(r.from.id, r.to.id)
        var out = deliver(r, board: b, now: now, style: style, lang: lang)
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
    public static func locate(_ r: ArmedReminder, board: DepartureBoard?) -> (sailing: Sailing?, rekey: ReminderRekey?) {
        guard let board else { return (nil, nil) }
        if let s = board.sailings.first(where: { $0.serviceDate == r.serviceDate && $0.tripId == r.tripId }) { return (s, nil) }
        guard verifies(board, r.serviceDate) else { return (nil, nil) }
        let same = board.sailings.filter {
            $0.serviceDate == r.serviceDate && WBTime.parse($0.scheduledDeparture) == r.scheduledDeparture
        }
        guard same.count == 1, let s = same.first else { return (nil, nil) }
        let k = key(region: r.region, serviceDate: s.serviceDate, tripId: s.tripId, originId: r.from.id)
        return (s, ReminderRekey(tripId: s.tripId, sailingId: s.id, key: k))
    }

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
    /// alert's title and body, as when it was armed. Pinned by
    /// service/fixtures/reminders `deliver`.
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
            let scheduled = locate(r, board: board).sailing.flatMap { WBTime.parse($0.scheduledDeparture) } ?? r.scheduledDeparture
            let dep = WBTime.full(scheduled, board?.timeZone ?? r.timeZone, style, lang: lang)
            return ReminderDelivery(
                action: .show, rekey: out.rekey,
                text: .init(title: title(lang), body: body(dep, from: board?.from ?? r.from, to: board?.to ?? r.to, lang)))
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
    /// `armed` with the same alert instant, sound and minutes, and its boat
    /// hasn't gone (rule 1). Removing the reminder, re-arming it differently,
    /// an alert sounded early (`fireNow`), Reset or the boat leaving all end
    /// it, so the screen never confirms an alert that isn't set.
    public static func confirmationHolds(
        _ confirmed: ArmedReminder, armed: [ArmedReminder], board: DepartureBoard?, now: Date
    )
        -> Bool
    {
        guard let r = armed.first(where: { $0.key == confirmed.key }), r.fireAt == confirmed.fireAt, r.sound == confirmed.sound,
            r.accessMinutes == confirmed.accessMinutes, r.marginMinutes == confirmed.marginMinutes
        else { return false }
        return now < departure(r, board: board, now: now)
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

    // MARK: Text

    static func title(_ lang: String) -> String { L10n.tr(lang, "reminder.title") }
    static func goneMessage(_ lang: String) -> String { L10n.tr(lang, "reminder.gone") }

    static func cancelledMessage(_ dep: String, _ lang: String) -> String { L10n.tr(lang, "reminder.cancelled", ["time": dep]) }

    static func body(_ dep: String, from: TerminalRef, to: TerminalRef, _ lang: String) -> String {
        L10n.tr(lang, "reminder.body", ["time": dep, "from": from.shortName, "to": to.shortName])
    }

    static func confirmation(_ sound: ReminderSound, _ fire: String, _ lang: String) -> String {
        L10n.tr(lang, sound == .horn ? "reminder.hornSet" : "reminder.quietSet", ["time": fire])
    }

    static func summary(_ dep: String, _ board: DepartureBoard, access: Int, margin: Int, fire: String, _ lang: String) -> String {
        L10n.tr(
            lang, "reminder.summary",
            [
                "from": board.from.shortName, "to": board.to.shortName, "time": dep, "access": "\(access)", "margin": "\(margin)",
                "alert": fire,
            ])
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
    /// The alert instant after reconciling: `now` after `fireNow`, the new
    /// leave-by after `moveEarlier`, unchanged after `keep`; nil once removed or ended.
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

// MARK: The reminder sheet's default (travel-time.md "The reminder sheet")

/// The reminder sheet's travel stepper default and, when a band set it, why.
public struct SheetDefault: Hashable, Sendable {
    public var minutes: Int
    /// `[held label, attribution, demo markers]` when the band set the
    /// default (it is above today's), else empty. Segments as the footnote's.
    public var caption: [FootnoteSegment]
}

extension ReminderPlanner {
    /// `sheetAccessMinutes(sailing, plan, here, armed, now)`: today's default
    /// (the armed reminder's minutes, else `T`), raised to the hold only for
    /// today's sailing within the 90 min horizon while near and held above
    /// `T`. It only ever moves an alert earlier than today's sheet would.
    /// Pinned by service/fixtures/reminders `sheet`.
    public static func sheetAccessMinutes(
        board: DepartureBoard, sailingId: String, plan: Plan, here: Here?, armedMinutes: Int?, now: Date, style: ClockStyle,
        lang: String = "en"
    ) -> SheetDefault {
        guard let s = board.sailings.first(where: { $0.id == sailingId }) else {
            return SheetDefault(minutes: armedMinutes ?? plan.accessMinutes, caption: [])
        }
        let e = Engine.evaluate(s, now: now, plan: plan, fromDriveBand: plan.trip?.line ?? false)
        // The line allowance is part of the default, once: armed minutes already carry whatever the rider kept.
        let base = armedMinutes ?? (plan.accessMinutes + e.lineMinutes)
        guard let here else { return SheetDefault(minutes: base, caption: []) }
        let ctx = Engine.Context(board: board, now: now, plan: plan, here: here, style: style, lang: lang)
        func marks() -> [FootnoteSegment] {
            var out = [
                FootnoteSegment(
                    kind: .attribution, text: L10n.tr(lang, "footnote.osm"), spoken: L10n.tr(lang, "footnote.spoken.osm"),
                    url: TravelConstants.attributionUrl)
            ]
            func marker(_ key: String) -> FootnoteSegment {
                let words = L10n.tr(lang, key)
                return FootnoteSegment(kind: .demo, text: words, spoken: words)
            }
            if here.demo.location { out.append(marker("footnote.demoLocation")) }
            if here.demo.table { out.append(marker("footnote.demoTravelTimes")) }
            return out
        }
        let horizon = Int64(TravelConstants.hereHorizonMinutes) * 60_000
        if let trip = plan.trip {
            // The commute model keeps the rule exactly (commute-model.md "The
            // reminder sheet"): the estimate applies only when it is above `T`,
            // so a held basis below `T` never lowers the sheet's default.
            // Beyond the walk table the drive floor applies to every one of today's boats, as the rows use it
            // (pace/cases.json `rowTravel`), so an alert set here fires at the row's leave-by; a band only near
            // departure, within the horizon.
            let inHorizon = ctx.near && WBTime.millis(e.effectiveDeparture) <= WBTime.millis(now) + horizon
            guard let basis = ctx.tripBasis, basis.driveFloor || (basis.fromBand && inHorizon), basis.minutes > plan.accessMinutes,
                !trip.atFrom, ctx.departsToday(e)
            else { return SheetDefault(minutes: base, caption: []) }
            let raised = basis.minutes + Engine.lineMinutes(plan, scheduledDeparture: e.scheduled, fromDriveBand: basis.drives)
            guard raised > base else { return SheetDefault(minutes: base, caption: []) }
            var about = FootnoteBasis.driveFloor(minutes: basis.minutes)
            if basis.fromBand, let held = trip.held {
                about = .band(
                    mode: held.key.mode, band: held.band.minutes, pace: trip.pace,
                    from: trip.hereBand == held.band ? nil : held.band.observedAt)
            }
            var caption: [FootnoteSegment] = []
            if let said = Pace.travelFootnote(
                basis: about, bufferMinutes: nil, accessTo: plan.accessTo, timeZone: board.timeZone, style: style, lang: lang)
            {
                caption.append(FootnoteSegment(kind: .here, text: said.text, spoken: said.spoken))
            }
            caption += marks()
            return SheetDefault(minutes: raised, caption: caption)
        }
        guard ctx.near, let held = ctx.held, held.basisMinutes > plan.accessMinutes, ctx.departsToday(e),
            WBTime.millis(e.effectiveDeparture) <= WBTime.millis(now) + horizon
        else { return SheetDefault(minutes: base, caption: []) }
        let fromBand = held.basisMinutes + Engine.lineMinutes(plan, scheduledDeparture: e.scheduled, fromDriveBand: ctx.fromDriveBand)
        guard fromBand > base else { return SheetDefault(minutes: base, caption: []) }
        let l = Travel.heldLabel(held, here: here, now: now, timeZone: board.timeZone, style: style, lang: lang)
        return SheetDefault(minutes: fromBand, caption: [FootnoteSegment(kind: .here, text: l.text, spoken: l.spoken)] + marks())
    }

    /// `sheetCannotLine(board, sailingId, plan, here, now, clock)`: for a
    /// sailing whose main-screen row is `cannot` (`can't walk there in
    /// time`), rule 2's words for it with full times (`Can't walk to the
    /// 5:20 PM ferry in time`, ` · est. 5:22 PM` for a fresh estimate that
    /// moved it); nil for any other row and without `here`. The sheet shows it
    /// in place of `Time to leave now`, and keeps it when the rider's own
    /// minutes arm the alert. Pinned by service/fixtures/reminders `sheetCannot`.
    public static func sheetCannotLine(
        board: DepartureBoard, sailingId: String, plan: Plan, here: Here?, now: Date, style: ClockStyle, lang: String = "en"
    ) -> String? {
        guard let here else { return nil }
        let items = Engine.rowItems(board: board, now: now, plan: plan, here: here, style: style)
        guard let (e, row) = items.first(where: { $0.1.sailingId == sailingId }), row.kind == .cannot else { return nil }
        let ctx = Engine.Context(board: board, now: now, plan: plan, here: here, style: style, lang: lang)
        return Engine.missedNote(ctx, { WBTime.full($0, board.timeZone, style, lang: lang) }, e)
    }

    /// `remindTarget(board, plan, here, armed, now)`: the sailing a sheet
    /// opened over the main screen is for, the first usable one in departure
    /// order that is catchable under the sheet's own default, and that
    /// default. Without `here` it is the typed choice, as today. Pinned by
    /// service/fixtures/reminders `remindTarget`.
    public static func remindTarget(
        board: DepartureBoard, plan: Plan, here: Here?, armedMinutes: (Sailing) -> Int?, now: Date, style: ClockStyle,
        lang: String = "en"
    ) -> (sailingId: String, minutes: Int)? {
        let ordered = Engine.evaluateAll(board: board, now: now, plan: plan).filter(\.usable).sorted {
            if $0.effectiveDeparture != $1.effectiveDeparture { return $0.effectiveDeparture < $1.effectiveDeparture }
            if $0.scheduled != $1.scheduled { return $0.scheduled < $1.scheduled }
            return $0.sailing.id < $1.sailing.id
        }
        for e in ordered {
            let d = sheetAccessMinutes(
                board: board, sailingId: e.sailing.id, plan: plan, here: here, armedMinutes: armedMinutes(e.sailing), now: now,
                style: style, lang: lang)
            let leaveBy = e.effectiveDeparture.addingTimeInterval(-Double((d.minutes + plan.marginMinutes) * 60))
            if leaveBy >= now { return (e.sailing.id, d.minutes) }
        }
        return nil
    }
}
