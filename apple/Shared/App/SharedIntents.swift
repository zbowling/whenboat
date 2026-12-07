import AppIntents
import Foundation
import WhenBoatKit
import WidgetKit

// App Intents the widget extension needs too: the interactive widget's flip
// button, and the Control Center / Lock Screen control "Remind me for the
// next boat". Compiled into the app and the WhenBoatWidgets extension. All of
// them answer from the timetable on this device; none reaches the network.

/// What an intent reads: the rider's settings and the local timetable, from
/// the App Group, at the clock provider's instant.
struct IntentContext {
    let config: AppConfig
    let defaults: UserDefaults
    let settingsStore: SettingsStore
    let store: SnapshotStore
    let now: Date

    @MainActor
    static func load() -> Self {
        let config = AppConfig.current
        let defaults = config.settingsSuite.flatMap(UserDefaults.init(suiteName:)) ?? .standard
        let store = SnapshotStore.shared(appGroup: config.appGroup, demo: config.demo)
        let now = config.clock.now()
        // Asked before the app was ever opened: answer from the bundled timetable.
        // In the widget extension it is found in the containing app, and only a
        // few days are written (the app adds the rest of that version on launch).
        if !config.demo {
            let inExtension = Bundle.main.bundleURL.pathExtension == "appex"
            BundledTimetable.installIfNeeded(into: store, from: .main, now: now, maxDays: inExtension ? 10 : nil)
        }
        return Self(config: config, defaults: defaults, settingsStore: SettingsStore(defaults: defaults), store: store, now: now)
    }

    /// Moves Live Activity timers onto the real clock when the clock is pinned
    /// (`-WBFixedNow` screenshots); 0 otherwise.
    var timerOffset: TimeInterval { config.timerOffset }

    /// The trip the app would show: its decision file (outside backups), never the trip memory.
    var decisionStore: TripFileStore<TripDecision> { TripFiles.decision(appGroup: config.appGroup, demo: config.demo) }

    /// The state for the trip the app would show, without location.
    func state(settings: UserSettings) -> ClockState? {
        TripSurface.state(settings: settings, store: store, decision: decisionStore.load(), now: now, only: config.fixedPair)
    }

    /// The rider's usual time and buffer for a pair that isn't the one shown.
    func plan(from: String, to: String, settings: UserSettings) -> Plan {
        TripSurface.plan(settings: settings, store: store, decision: decisionStore.load(), from: from, only: config.fixedPair)
    }

    /// Tells widgets and (when this runs inside the app) the open screen.
    @MainActor
    static func changed() {
        WidgetCenter.shared.reloadAllTimelines()
        NotificationCenter.default.post(name: .whenBoatIntentChanged, object: nil)
    }

    static let needsTimetable = "Open WhenBoat once to download the timetable."
}

extension Notification.Name {
    /// An App Intent changed settings or reminders in this process.
    static let whenBoatIntentChanged = Notification.Name("com.whenboat.intentChanged")
}

// MARK: Switch direction

/// The flip button, from the interactive widget, Siri or Shortcuts: the other
/// way of the trip shown, like the app's ↕︎. The widgets follow at once (the
/// decision file), and the app makes it the rider's pick when it next runs
/// (the trip memory lives in the app alone).
struct SwitchDirectionIntent: AppIntent {
    static let title: LocalizedStringResource = "Switch direction"
    static let description = IntentDescription(
        "Shows the other direction of your trip, like the flip button.")
    static let openAppWhenRun = false

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let ctx = IntentContext.load()
        let settings = ctx.settingsStore.load()
        let flipped = TripSurface.flipped(
            settings: settings, decision: ctx.decisionStore.load(), now: ctx.now, only: ctx.config.fixedPair,
            catalog: ctx.store.terminals)
        ctx.decisionStore.save(flipped)
        if let leg = flipped.timeline.first {
            TripFiles.pendingPick(appGroup: ctx.config.appGroup, demo: ctx.config.demo).save(leg.pair)
        }
        IntentContext.changed()
        guard let s = ctx.state(settings: settings) else {
            return .result(dialog: IntentDialog(stringLiteral: IntentContext.needsTimetable))
        }
        return .result(dialog: IntentDialog(stringLiteral: "\(s.from.shortName) → \(s.to.shortName). \(s.answer.text.headline)."))
    }
}

// MARK: Remind me to leave

/// "Remind me for the next boat" (the control) or for a chosen ferry. Plans
/// with the rider's minutes for that direction, hands the alert to the OS,
/// and shows the Live Activity. On iOS it runs in the app's process
/// (`LiveActivityIntent`), because only the app can start a Live Activity.
struct RemindMeToLeaveIntent: AppIntent {
    static let title: LocalizedStringResource = "Remind me to leave"
    static let description = IntentDescription(
        "Sets a leave alert for the next boat you can catch, or for the ferry you choose, from the timetable on this device.")
    static let openAppWhenRun = false

    @Parameter(title: "Ferry", description: "Leave empty for the next boat you can catch.")
    var ferry: SailingEntity?

    static var parameterSummary: some ParameterSummary { Summary("Remind me to leave for \(\.$ferry)") }

    init() {}
    init(ferry: SailingEntity?) { self.ferry = ferry }

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        .result(dialog: IntentDialog(stringLiteral: await ReminderActions.remind(sailingId: ferry?.id)))
    }
}

#if os(iOS)
extension RemindMeToLeaveIntent: LiveActivityIntent {}
#endif

@MainActor
enum ReminderActions {
    /// Arms the leave alert and returns what to say: the planner's
    /// confirmation (`Boat horn set for 5:00 PM`) only after the OS accepted it.
    static func remind(sailingId: String?) async -> String {
        let ctx = IntentContext.load()
        let settings = ctx.settingsStore.load()
        guard let current = ctx.state(settings: settings) else {
            return IntentContext.needsTimetable
        }
        var board = current.board
        var plan = current.plan
        var target = current.answer.primary?.sailing.id
        if let id = sailingId, let address = SailingAddress(sailingId: id) {
            target = id
            if address.from != current.from.id || address.to != current.to.id {
                guard
                    let b = ctx.store.board(
                        from: address.from, to: address.to, windowStart: address.serviceDate, days: 2, now: ctx.now)
                else { return "That sailing is no longer in the timetable" }
                board = b
                plan = ctx.plan(from: address.from, to: address.to, settings: settings)
            }
        }
        guard let target, let sailing = board.sailings.first(where: { $0.id == target }) else {
            // No boat to catch: the engine's own words (`No more boats today. No boats tomorrow`).
            return [current.answer.text.headline, current.answer.text.detail].joined(separator: ". ")
        }
        // The sheet's own default without location: the plan's minutes and, for a
        // drive with its parking apart, this boat's line allowance (travel-time.md
        // "Driver defaults"), so the alert sounds at the main screen's leave-by.
        let access = ReminderPlanner.typedAccessMinutes(board: board, sailingId: target, plan: plan, now: ctx.now)
        let reminder = ReminderPlanner.plan(
            board: board, sailingId: target, now: ctx.now, accessMinutes: access, marginMinutes: plan.marginMinutes,
            sound: settings.reminderSound, style: settings.clockStyle)
        let scheduler = ReminderScheduler(defaults: ctx.defaults, lockFile: AppConfig.current.remindersLockFile)
        let outcome = await scheduler.arm(
            plan: reminder, board: board, sailing: sailing, access: access, margin: plan.marginMinutes,
            sound: settings.reminderSound, now: ctx.now)
        switch outcome {
        case .armed(let text), .armedSilently(let text):
            await scheduler.rescheduleHeadsUps(settings: settings, store: ctx.store, now: ctx.now)
            #if os(iOS)
            await LiveActivities.show(
                key: reminder.key, board: board, sailingId: target,
                plan: Plan(accessMinutes: access, marginMinutes: plan.marginMinutes, placeLabel: nil), pace: settings.pace,
                mode: GettingThere(setting: settings.gettingThere) == .drive ? .drive : .walk, armed: scheduler.armed,
                at: LiveActivityMoment(now: ctx.now, style: settings.clockStyle, offset: ctx.timerOffset), defaults: ctx.defaults)
            #endif
            IntentContext.changed()
            return text
        case .denied:
            return "Notifications are off for WhenBoat, so no alert was set."
        case .tooLate(let text), .cancelled(let text), .failed(let text):
            return text
        }
    }
}

// MARK: Sailing entity

/// One dated sailing between two terminals (`5:20 PM ferry`), so Shortcuts
/// can set a leave alert for a ferry other than the next one.
struct SailingEntity: AppEntity {
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Ferry"
    static let defaultQuery = SailingQuery()

    /// The board's sailing id (`region:date:trip:from:to`).
    let id: String
    /// `5:20 PM ferry`.
    let title: String
    /// `today · San Francisco → Alameda Seaplane · leave by 5:00 PM`.
    let subtitle: String

    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(title)", subtitle: "\(subtitle)") }

    init(_ e: Evaluated, board: DepartureBoard, now: Date, style: ClockStyle) {
        let tz = board.timeZone
        id = e.sailing.id
        title = "\(WBTime.full(e.scheduled, tz, style)) ferry"
        let day = WBTime.dayLabel(WBTime.localDate(e.scheduled, tz), today: WBTime.localDate(now, tz))
        subtitle = "\(day) · \(board.from.shortName) → \(board.to.shortName) · leave by \(WBTime.full(e.leaveBy, tz, style))"
    }

    @MainActor
    static func find(_ id: String) -> Self? {
        guard let address = SailingAddress(sailingId: id) else { return nil }
        let ctx = IntentContext.load()
        let settings = ctx.settingsStore.load()
        guard let board = ctx.store.board(from: address.from, to: address.to, windowStart: address.serviceDate, days: 2, now: ctx.now),
            let s = board.sailings.first(where: { $0.id == id })
        else { return nil }
        let plan = ctx.plan(from: address.from, to: address.to, settings: settings)
        return Self(Engine.evaluate(s, now: ctx.now, plan: plan), board: board, now: ctx.now, style: settings.clockStyle)
    }

    /// The next catchable sailings on the route the app shows.
    @MainActor
    static func upcoming(limit: Int) -> [Self] {
        let ctx = IntentContext.load()
        let settings = ctx.settingsStore.load()
        guard let s = ctx.state(settings: settings) else { return [] }
        return Engine.catchable(s.board, now: ctx.now, plan: s.plan).prefix(limit).map {
            Self($0, board: s.board, now: ctx.now, style: s.style)
        }
    }
}

struct SailingQuery: EntityQuery {
    func entities(for identifiers: [String]) async throws -> [SailingEntity] {
        await MainActor.run { identifiers.compactMap(SailingEntity.find) }
    }

    func suggestedEntities() async throws -> [SailingEntity] {
        await MainActor.run { SailingEntity.upcoming(limit: 8) }
    }
}
