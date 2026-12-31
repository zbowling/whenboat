import AppIntents
import Foundation
import WhenBoatKit

// App Intents the widget extension needs too: the interactive widget's flip
// button, and the control "Remind me for the next boat" (Control Center, the
// Lock Screen and the Action button on iOS; Control Center on macOS 26).
// Compiled into the app and the WhenBoatWidgets extension, never Woodstock.
// All of them answer from the timetable on this device in the engine's words
// (`IntentSupport.swift`); none reaches the network.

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
        // With no trip known there is nothing to flip, and no trip is written: the answer says to pick a terminal.
        if ctx.inputs(settings: settings).known {
            let flipped = TripSurface.flipped(
                settings: settings, decision: ctx.decisionStore.load(), now: ctx.now, only: ctx.config.fixedPair,
                catalog: ctx.store.terminals)
            ctx.decisionStore.save(flipped)
            if let leg = flipped.timeline.first {
                TripFiles.pendingPick(appGroup: ctx.config.appGroup, demo: ctx.config.demo).save(leg.pair)
            }
            IntentContext.changed()
        }
        // The answer dialog for the flipped trip (docs/domain/siri.md).
        return .result(dialog: IntentDialog(IntentAnswers.whenToLeave(ctx.inputs(settings: settings)).dialog))
    }
}

// MARK: Remind me to leave

/// "Remind me for the next boat" (the control) or for a chosen ferry. Plans
/// with the rider's minutes for that direction, hands the alert to the OS,
/// and shows the Live Activity. When the answer has no leave time it opens the
/// app on the boat's reminder sheet and sets nothing. On iOS it runs in the app's process
/// (`LiveActivityIntent`), because only the app can start a Live Activity.
/// On the Mac it opens the app (a menu-bar app: no window) and runs there, so
/// the Mac control never arms an alert from the widget extension: the app
/// asks for notification permission, finds the horn in its own bundle and
/// reconciles what it armed, exactly as from its own sheet.
struct RemindMeToLeaveIntent: AppIntent {
    static let title: LocalizedStringResource = "Remind me to leave"
    static let description = IntentDescription(
        "Sets a leave alert for the next boat you can catch, or for the ferry you choose, from the timetable on this device.")
    #if os(macOS)
    static let openAppWhenRun = true
    #else
    static let openAppWhenRun = false
    #endif

    @Parameter(title: "Ferry", description: "Leave empty for the next boat you can catch.")
    var ferry: SailingEntity?

    static var parameterSummary: some ParameterSummary { Summary("Remind me to leave for \(\.$ferry)") }

    init() {}
    init(ferry: SailingEntity?) { self.ferry = ferry }

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog & OpensIntent {
        await ReminderActions.result(sailingId: ferry?.id)
    }
}

#if os(iOS)
extension RemindMeToLeaveIntent: LiveActivityIntent {}
#endif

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
    /// `today · San Francisco → Alameda Seaplane · leave by 5:00 PM`, or the day and the route when there is no leave time.
    /// For a boat the timetable doesn't list, what is missing.
    let subtitle: String

    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(title)", subtitle: "\(subtitle)") }

    init(_ sailing: Sailing, board: DepartureBoard, plan: Plan, now: Date, style: ClockStyle) {
        id = sailing.id
        (title, subtitle) = Voice.sailingEntity(sailing, board: board, plan: plan, now: now, style: style, lang: EngineLanguage.current)
    }

    private init(missing id: String, board: DepartureBoard?, now: Date) {
        self.id = id
        (title, subtitle) = Voice.missingEntity(id, board: board, now: now, lang: EngineLanguage.current)
    }

    /// The boat a Shortcut kept, also when the timetable no longer lists it: with none
    /// found, the system runs the intent with no ferry, which is the next boat.
    @MainActor
    static func find(_ id: String) -> Self {
        let ctx = IntentContext.load()
        let settings = ctx.settingsStore.load()
        let board = SailingAddress(sailingId: id).flatMap {
            ctx.store.board(from: $0.from, to: $0.to, windowStart: $0.serviceDate, days: 2, now: ctx.now)
        }
        guard let board, let s = board.sailings.first(where: { $0.id == id }) else { return Self(missing: id, board: board, now: ctx.now) }
        let plan = ctx.plan(from: board.from.id, to: board.to.id, settings: settings)
        return Self(s, board: board, plan: plan, now: ctx.now, style: settings.clockStyle)
    }

    /// The next catchable sailings on the route the app shows.
    @MainActor
    static func upcoming(limit: Int) -> [Self] {
        let ctx = IntentContext.load()
        let settings = ctx.settingsStore.load()
        guard let s = ctx.state(settings: settings) else { return [] }
        return Engine.catchable(s.board, now: ctx.now, plan: s.plan).prefix(limit).map {
            Self($0.sailing, board: s.board, plan: s.plan, now: ctx.now, style: s.style)
        }
    }
}

struct SailingQuery: EntityQuery {
    func entities(for identifiers: [String]) async throws -> [SailingEntity] {
        await MainActor.run { identifiers.map(SailingEntity.find) }
    }

    func suggestedEntities() async throws -> [SailingEntity] {
        await MainActor.run { SailingEntity.upcoming(limit: 8) }
    }
}
