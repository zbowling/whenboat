import AppIntents
import Foundation
import WhenBoatKit

// Siri, Shortcuts and Spotlight (App Shortcuts appear there by themselves).
// Every answer comes from the timetable on this device, in the engine's words.
// `SwitchDirectionIntent`, `RemindMeToLeaveIntent` and `SailingEntity` live in
// Shared/App because the widget extension uses them too.

/// "When should I leave for my ferry?"
struct WhenToLeaveIntent: AppIntent {
    static let title: LocalizedStringResource = "When should I leave for my ferry?"
    static let description = IntentDescription("Tells you when to leave for your usual ferry, using the timetable on this device.")
    static let openAppWhenRun = false

    @Parameter(title: "Commute", description: "Leave empty for your usual commute.")
    var commute: CommuteEntity?

    static var parameterSummary: some ParameterSummary { Summary("When to leave for \(\.$commute)") }

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog & ShowsSnippetView {
        let ctx = IntentContext.load()
        var settings = ctx.settingsStore.load()
        if let id = commute?.id, id != settings.defaultCommute?.id, settings.commutes.contains(where: { $0.id == id }) {
            // Another saved commute, in its automatic direction (the flip belongs to the usual one).
            settings.defaultCommuteId = id
            settings.browsing = false
            settings.directionOverride = nil
        }
        guard let state = ClockState.make(settings: settings, store: ctx.store, now: ctx.now) else {
            return .result(dialog: IntentDialog(stringLiteral: IntentContext.needsTimetable), view: NeedsTimetableSnippet())
        }
        // Spoken: the engine's accessibility sentence. Shown: the panel.
        return .result(
            dialog: IntentDialog(stringLiteral: Engine.spokenSummary(state.answer, style: state.style)),
            view: AnswerSnippet(state: state))
    }
}

/// The next few sailings, with when to leave for each.
struct NextFerriesIntent: AppIntent {
    static let title: LocalizedStringResource = "Next ferries"
    static let description = IntentDescription(
        "Lists the next sailings and when to leave for each, for your commute or for two terminals you choose.")
    static let openAppWhenRun = false

    @Parameter(title: "From", description: "Leave both terminals empty for your commute.")
    var from: TerminalEntity?

    @Parameter(title: "To")
    var to: TerminalEntity?

    static var parameterSummary: some ParameterSummary { Summary("Next ferries from \(\.$from) to \(\.$to)") }

    /// Rows in the snippet; the spoken answer reads the first three.
    static let rows = 4

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog & ShowsSnippetView {
        let ctx = IntentContext.load()
        let settings = ctx.settingsStore.load()
        var route: UserSettings.Route?
        if let from, let to, from.id != to.id { route = .init(region: "sfbay", from: from.id, to: to.id) }
        guard let state = ClockState.make(settings: settings, store: ctx.store, now: ctx.now, routeOverride: route) else {
            return .result(dialog: IntentDialog(stringLiteral: IntentContext.needsTimetable), view: NeedsTimetableSnippet())
        }
        let armed = Set(ArmedReminder.load(from: ctx.defaults).map(\.key))
        let rows = state.rows(limit: Self.rows, armed: armed, now: ctx.now)
        let spoken =
            rows.isEmpty
            ? [state.answer.text.headline, state.answer.text.detail].joined(separator: ". ")
            : rows.prefix(3).map(\.spoken).joined(separator: ". ")
        return .result(
            dialog: IntentDialog(stringLiteral: "\(state.from.shortName) → \(state.to.shortName). \(spoken)."),
            view: FerriesSnippet(state: state, rows: rows))
    }
}

struct WhenBoatShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: WhenToLeaveIntent(),
            phrases: [
                "When should I leave for my ferry in \(.applicationName)?",
                "When do I leave for the boat in \(.applicationName)?",
            ], shortTitle: "When to leave", systemImageName: "ferry")
        AppShortcut(
            intent: RemindMeToLeaveIntent(),
            phrases: [
                "Remind me for the next boat in \(.applicationName)",
                "Remind me to leave for the ferry in \(.applicationName)",
            ], shortTitle: "Remind me to leave", systemImageName: "bell")
        AppShortcut(
            intent: NextFerriesIntent(),
            phrases: [
                "Next ferries in \(.applicationName)",
                "Show the next boats in \(.applicationName)",
            ], shortTitle: "Next ferries", systemImageName: "list.bullet")
        AppShortcut(
            intent: SwitchDirectionIntent(),
            phrases: [
                "Switch direction in \(.applicationName)",
                "Flip my commute in \(.applicationName)",
            ], shortTitle: "Switch direction", systemImageName: "arrow.up.arrow.down")
    }
}
