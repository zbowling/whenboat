import AppIntents
import Foundation
import WhenBoatKit

// Woodstock's two App Shortcuts (owner, build 4; docs/design/woodstock.md
// "Lifted for Siri", docs/domain/siri.md). Its own intents, never WhenBoat's:
// no controls, no Spotlight terminals, no other phrases. Words are the
// engine's (`Voice.shuttle`, `Voice.reminded`) with the data's short names and
// the noun `ferry` until the owner decides otherwise. Spoken only: Woodstock
// adds no new layouts, so no snippet.

/// "When's the next shuttle?": riders catch whichever boat comes next and
/// often don't say which way, so both directions, the one the app shows
/// first. Intents read no location, so the side the rider is on is unknown.
struct NextShuttleIntent: AppIntent {
    static let title: LocalizedStringResource = "When's the next shuttle?"
    static let description = IntentDescription(
        "Tells you when to leave for the next shuttle each way, using the timetable on this device.")
    static let openAppWhenRun = false

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let ctx = IntentContext.load()
        let reply = IntentAnswers.shuttle(ctx.inputs(settings: ctx.settingsStore.load()))
        return .result(dialog: IntentDialog(reply.dialog))
    }
}

/// "Remind me for the next shuttle": the leave alert for the next boat the
/// way the app shows, as its `Remind me to leave` sets it; the confirmation
/// names the way.
struct RemindNextShuttleIntent: AppIntent {
    static let title: LocalizedStringResource = "Remind me for the next shuttle"
    static let description = IntentDescription(
        "Sets a leave alert for the next shuttle the way the app shows, from the timetable on this device.")
    static let openAppWhenRun = false

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        .result(dialog: IntentDialog(await ReminderActions.remind(sailingId: nil)))
    }
}

/// Two shortcuts of Apple's ten; every phrase names the app (`AppShortcutsTests`).
struct WoodstockShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: NextShuttleIntent(),
            phrases: [
                "When's the next shuttle in \(.applicationName)?",
                "Next shuttle in \(.applicationName)",
            ], shortTitle: "Next shuttle", systemImageName: "ferry")
        AppShortcut(
            intent: RemindNextShuttleIntent(),
            phrases: [
                "Remind me for the next shuttle in \(.applicationName)",
                "Remind me to leave for the shuttle in \(.applicationName)",
            ], shortTitle: "Remind me to leave", systemImageName: "bell")
    }

    static var shortcutTileColor: ShortcutTileColor { .navy }
}
