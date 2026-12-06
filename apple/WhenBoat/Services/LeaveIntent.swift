import AppIntents
import Foundation
import WhenBoatKit

/// "When should I leave for my ferry?" — answered from local data only.
struct WhenToLeaveIntent: AppIntent {
    static let title: LocalizedStringResource = "When should I leave for my ferry?"
    static let description = IntentDescription("Tells you when to leave for your usual ferry, using the timetable on this device.")
    static let openAppWhenRun = false

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let config = AppConfig.current
        let defaults = config.settingsSuite.flatMap(UserDefaults.init(suiteName:)) ?? .standard
        let settings = SettingsStore(defaults: defaults).load()
        let store = SnapshotStore.shared(appGroup: config.appGroup, demo: config.demo)
        guard let state = ClockState.make(settings: settings, store: store, now: config.clock.now()) else {
            return .result(dialog: "Open WhenBoat once to download the timetable.")
        }
        let parts = [state.answer.text.headline, state.answer.text.detail, state.answer.text.next].compactMap { $0 }
        return .result(dialog: IntentDialog(stringLiteral: parts.joined(separator: ". ") + "."))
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
    }
}
