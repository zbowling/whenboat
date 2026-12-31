import AppIntents
import Foundation
import WhenBoatKit

// Siri, Shortcuts and Spotlight (docs/domain/siri.md). Every answer comes from
// the timetable on this device, in the engine's words (`IntentAnswers`,
// `Voice`), as `IntentDialog(full:supporting:)`: `full` when there's no
// screen, `supporting` beside the snippet. `SwitchDirectionIntent`,
// `RemindMeToLeaveIntent` and `SailingEntity` live in Shared/App because the
// widget extension uses them too.

/// "When should I leave for my ferry?"
struct WhenToLeaveIntent: AppIntent {
    static let title: LocalizedStringResource = "When should I leave for my ferry?"
    static let description = IntentDescription("Tells you when to leave for your ferry, using the timetable on this device.")
    static let openAppWhenRun = false

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog & ShowsSnippetView {
        let ctx = IntentContext.load()
        // The trip the app would show (no saved commutes to choose between any more).
        let reply = IntentAnswers.whenToLeave(ctx.inputs(settings: ctx.settingsStore.load()))
        return .result(dialog: IntentDialog(reply.dialog), view: IntentSnippet(reply.shown, ctx: ctx))
    }
}

/// The next few sailings, with when to leave for each. With only one
/// terminal ("Next ferry from Larkspur"), the engine picks the other end
/// (`Voice.terminalChoice`) and names the others.
struct NextFerriesIntent: AppIntent {
    static let title: LocalizedStringResource = "Next ferries"
    static let description = IntentDescription(
        "Lists the next sailings and when to leave for each, for your trip, for two terminals you choose, or from one terminal.")
    static let openAppWhenRun = false

    @Parameter(title: "From", description: "Leave both terminals empty for your trip.")
    var from: TerminalEntity?

    @Parameter(title: "To")
    var to: TerminalEntity?

    static var parameterSummary: some ParameterSummary { Summary("Next ferries from \(\.$from) to \(\.$to)") }

    init() {}
    init(from: TerminalEntity?, to: TerminalEntity? = nil) {
        self.from = from
        self.to = to
    }

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog & ShowsSnippetView {
        let ctx = IntentContext.load()
        let reply = IntentAnswers.nextFerries(ctx.inputs(settings: ctx.settingsStore.load()), from: from?.id, to: to?.id)
        return .result(dialog: IntentDialog(reply.dialog), view: IntentSnippet(reply.shown, ctx: ctx))
    }
}

/// "Cancel my boat alert": the next leave alert still ahead, named and
/// confirmed first, then removed the way the sheet's `Remove reminder`
/// removes it (its countdown ends too). Only that one (docs/domain/siri.md
/// "Cancelling an alert").
struct CancelReminderIntent: AppIntent {
    static let title: LocalizedStringResource = "Cancel my boat alert"
    static let description = IntentDescription("Removes your next leave alert. Any later ones stay set.")
    static let openAppWhenRun = false

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let text = try await ReminderActions.cancelNext { ask in
            try await requestConfirmation(actionName: .turnOff, dialog: IntentDialog(VoiceDialog.said(ask)))
        }
        return .result(dialog: IntentDialog(VoiceDialog.said(text)))
    }
}

#if os(iOS)
// Runs in the app's process, which alone can end the alert's Live Activity.
extension CancelReminderIntent: LiveActivityIntent {}
#endif

/// Siri phrases, and the app's shortcuts in Spotlight and the Shortcuts app,
/// on iPhone, iPad and the Mac (the provider is compiled into both; the Siri
/// tip and the Shortcuts link in Settings are iOS-only API). Apple allows ten
/// App Shortcuts and one optional parameter per phrase; every phrase names
/// the app (`AppShortcutsTests`).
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
                "Next ferry from \(\.$from) in \(.applicationName)",
                "When's the next boat from \(\.$from) in \(.applicationName)?",
            ], shortTitle: "Next ferries", systemImageName: "list.bullet")
        AppShortcut(
            intent: CancelReminderIntent(),
            phrases: [
                "Cancel my boat alert in \(.applicationName)",
                "Cancel my leave alert in \(.applicationName)",
            ], shortTitle: "Cancel my boat alert", systemImageName: "bell.slash")
        AppShortcut(
            intent: SwitchDirectionIntent(),
            phrases: [
                "Switch direction in \(.applicationName)",
                "Flip my trip in \(.applicationName)",
            ], shortTitle: "Switch direction", systemImageName: "arrow.up.arrow.down")
    }
}
