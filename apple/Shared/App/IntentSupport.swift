import AppIntents
import Foundation
import WhenBoatKit
import WidgetKit

// What every App Intent reads and does, with no intent types of its own, so
// Woodstock (its two App Shortcuts) compiles it without WhenBoat's intents.
// Compiled into WhenBoat, its widget extension and Woodstock. Every answer
// comes from the timetable on this device in the engine's words
// (`IntentAnswers`, `Voice`); nothing here reaches the network, reads
// location or reads the trip memory.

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

    /// The engine language every reply is in (`EngineLanguage.current`).
    var lang: String { EngineLanguage.current }

    /// Moves Live Activity timers onto the real clock when the clock is pinned
    /// (`-WBFixedNow` screenshots); 0 otherwise.
    var timerOffset: TimeInterval { config.timerOffset }

    /// The trip the app would show: its decision file (outside backups), never the trip memory.
    var decisionStore: TripFileStore<TripDecision> { TripFiles.decision(appGroup: config.appGroup, demo: config.demo) }

    /// What `IntentAnswers` reads, for these settings.
    func inputs(settings: UserSettings) -> IntentAnswers.Inputs {
        IntentAnswers.Inputs(
            settings: settings, store: store, decision: decisionStore.load(), now: now, appName: config.appName, only: config.fixedPair,
            tooFarFlag: TripFiles.tooFarFlag(appGroup: config.appGroup, demo: config.demo).load(), lang: lang)
    }

    /// The state for the trip the app would show, without location.
    func state(settings: UserSettings) -> ClockState? { inputs(settings: settings).shown }

    /// The rider's usual time and buffer for a pair that isn't the one shown.
    func plan(from: String, to: String, settings: UserSettings) -> Plan {
        TripSurface.plan(settings: settings, store: store, decision: decisionStore.load(), from: from, only: config.fixedPair)
    }

    /// `Open WhenBoat once to download the timetable.` (`Open Woodstock …`).
    var needsTimetable: String { Voice.needsTimetable(appName: config.appName, lang: lang) }

    /// Tells widgets and (when this runs inside the app) the open screen.
    @MainActor
    static func changed() {
        WidgetCenter.shared.reloadAllTimelines()
        NotificationCenter.default.post(name: .whenBoatIntentChanged, object: nil)
    }
}

extension Notification.Name {
    /// An App Intent changed settings or reminders, or asked to open a terminal, in this process.
    static let whenBoatIntentChanged = Notification.Name("com.whenboat.intentChanged")
}

extension IntentDialog {
    /// The engine's dialog verbatim: `full` without a screen, `supporting` beside the snippet.
    init(_ d: VoiceDialog) { self.init(full: "\(d.full)", supporting: "\(d.supporting)") }
}

/// A terminal Spotlight asked the app to open (`OpenTerminalIntent`): the
/// running app shows it once (`AppModel.takeOpenRequest`). In memory only.
@MainActor
enum IntentOpen {
    private static var pending: TripPair?

    static func request(_ pair: TripPair) {
        pending = pair
        IntentContext.changed()
    }

    static func take() -> TripPair? {
        defer { pending = nil }
        return pending
    }
}

// MARK: Reminders

@MainActor
enum ReminderActions {
    /// Arms the leave alert and returns what to say: the planner's
    /// confirmation with the route (`San Francisco to Alameda Seaplane. Boat
    /// horn set for 5:00 PM.`) only after the OS accepted it. `pair` is the
    /// way the rider chose (Woodstock's remind intent); nil is the trip shown.
    static func remind(sailingId: String?, pair: TripPair? = nil) async -> VoiceDialog {
        let ctx = IntentContext.load()
        let settings = ctx.settingsStore.load()
        let chosen = pair.flatMap { ctx.inputs(settings: settings).state(from: $0.from, to: $0.to) }
        guard let current = chosen ?? ctx.state(settings: settings) else { return .said(ctx.needsTimetable) }
        var board = current.board
        var plan = current.plan
        var target = current.answer.primary?.sailing.id
        if let id = sailingId, let address = SailingAddress(sailingId: id) {
            target = id
            if address.from != current.from.id || address.to != current.to.id {
                guard
                    let b = ctx.store.board(
                        from: address.from, to: address.to, windowStart: address.serviceDate, days: 2, now: ctx.now)
                else { return .said(Voice.sentences(ctx.lang).sailingGone) }
                board = b
                plan = ctx.plan(from: address.from, to: address.to, settings: settings)
            }
        }
        guard let target, let sailing = board.sailings.first(where: { $0.id == target }) else {
            // A chosen ferry that has gone; else no boat to catch: the answer dialog
            // (the engine's spoken `No more boats today. Next: …`).
            return sailingId == nil ? IntentAnswers.answer(current) : .said(Voice.sentences(ctx.lang).sailingGone)
        }
        // The sheet's own default without location: the plan's minutes (the
        // boarding line adds none), so the alert sounds at the main screen's leave-by.
        let access = ReminderPlanner.typedAccessMinutes(board: board, sailingId: target, plan: plan, now: ctx.now)
        let reminder = ReminderPlanner.plan(
            board: board.named(ctx.config.terminalLabels), sailingId: target, now: ctx.now, accessMinutes: access,
            marginMinutes: plan.marginMinutes,
            sound: settings.reminderSound, style: settings.clockStyle, lang: ctx.lang)
        let scheduler = ReminderScheduler(defaults: ctx.defaults, lockFile: ctx.config.remindersLockFile)
        let outcome = await scheduler.arm(
            plan: reminder, board: board, sailing: sailing, access: access, margin: plan.marginMinutes,
            sound: settings.reminderSound, now: ctx.now)
        switch outcome {
        case .armed(let text), .armedSilently(let text):
            await scheduler.rescheduleHeadsUps(settings: settings, store: ctx.store, now: ctx.now)
            #if os(iOS) && !WOODSTOCK
            // Woodstock's countdown is off (decision 13a), as in its app.
            await LiveActivities.show(
                key: reminder.key, board: board, sailingId: target,
                plan: Plan(accessMinutes: access, marginMinutes: plan.marginMinutes, placeLabel: nil), pace: settings.pace,
                mode: settings.gettingThere(from: board.from.id).liveMode, armed: scheduler.armed,
                at: LiveActivityMoment(now: ctx.now, style: settings.clockStyle, offset: ctx.timerOffset), defaults: ctx.defaults)
            #endif
            IntentContext.changed()
            return .said(Voice.reminded(from: board.from, to: board.to, text: text, lang: ctx.lang))
        case .denied:
            return .said(Voice.notificationsOff(appName: ctx.config.appName, lang: ctx.lang))
        case .tooLate(let text), .cancelled(let text), .failed(let text):
            return .said(Voice.reminded(from: board.from, to: board.to, text: text, lang: ctx.lang))
        }
    }

    /// "Cancel my boat alert": names the next armed alert still ahead
    /// (`Voice.cancelChoice`) and asks first (`confirm` with the engine's
    /// question; a misheard request never drops an alert), then removes it
    /// through the scheduler's remove path, as the sheet's `Remove reminder`
    /// does (its countdown ends with it), and says so.
    static func cancelNext(confirm: (String) async throws -> Void) async throws -> String {
        let ctx = IntentContext.load()
        let settings = ctx.settingsStore.load()
        let scheduler = ReminderScheduler(defaults: ctx.defaults, lockFile: ctx.config.remindersLockFile)
        let armed = scheduler.armed
        let choice = Voice.cancelChoice(armed.map(Voice.ArmedAlert.init), now: ctx.now, style: settings.clockStyle, lang: ctx.lang)
        guard let key = choice.key else { return choice.text }
        if let ask = choice.ask { try await confirm(ask) }
        let sailingId = armed.first { $0.key == key }?.sailingId
        scheduler.remove(key: key)
        await scheduler.rescheduleHeadsUps(settings: settings, store: ctx.store, now: ctx.now)
        #if os(iOS)
        for k in LiveActivities.keys(endingWithAlert: key, sailingId: sailingId) { await LiveActivities.end(key: k) }
        #endif
        IntentContext.changed()
        return choice.text
    }
}

extension VoiceDialog {
    /// One sentence, the same with or without a screen.
    static func said(_ text: String) -> Self { Self(full: text, supporting: text) }
}
