import XCTest

#if canImport(AppIntentsTesting)
import AppIntentsTesting
#endif

/// Siri phase 1 (docs/domain/siri.md) through Apple's AppIntentsTesting
/// (iOS 27): the intents run in the installed app the way Siri and Spotlight
/// run them. Spotlight finds terminals, the terminal it opens is shown, and
/// the one-terminal, cancel and when-to-leave intents run. The words are
/// pinned by the siri fixtures and `IntentAnswersTests`; AppIntentsTesting
/// returns an intent's value, not its dialog.
///
///   xcodebuild test -project WhenBoat.xcodeproj -scheme WhenBoatUITests \
///     -destination 'platform=iOS Simulator,name=iPhone 17' -only-testing:WhenBoatUITests/SiriTests
@MainActor
final class SiriTests: XCTestCase {
    static let bundle = "com.whenboat.app"

    override func setUp() async throws { continueAfterFailure = false }

    /// Demo mode at the screenshot instant, with nothing armed or remembered. `timed`: with the
    /// demo's own times to its terminals, so an answer has a leave time.
    private func launchDemo(timed: Bool = false) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = [
            "-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBClock", "h12", "-WBTrackStill", "YES",
        ]
        if !timed { app.launchArguments += ["-WBSetup", "done"] }
        app.launch()
        XCTAssertTrue(app.buttons.matching(identifier: "route-from").firstMatch.waitForExistence(timeout: 15))
        return app
    }

    /// Spotlight's terminal result opens the app on it: from Harbor Bay, to
    /// the only place its boats go, shown for a moment (never a pick).
    func testOpeningATerminalShowsIt() async throws {
        #if canImport(AppIntentsTesting)
        guard #available(iOS 27.0, *) else { throw XCTSkip("AppIntentsTesting needs iOS 27") }
        let app = launchDemo()
        let defs = IntentDefinitions(bundleIdentifier: Self.bundle)
        let terminal = defs.entities["TerminalEntity"]
        let found = try await terminal.entities(matching: "Harbor Bay")
        XCTAssertEqual(found.count, 1)
        let open = defs.intents["OpenTerminalIntent"].makeIntent(target: terminal.makeReference(identifier: "harbor-bay"))
        try await open.run()
        let from = app.buttons.matching(identifier: "route-from").matching(NSPredicate(format: "label CONTAINS %@", "Harbor Bay"))
            .firstMatch
        XCTAssertTrue(from.waitForExistence(timeout: 10), "the app shows Harbor Bay")
        let to = app.buttons.matching(identifier: "route-to").matching(NSPredicate(format: "label CONTAINS %@", "San Francisco")).firstMatch
        XCTAssertTrue(to.exists, "to the one place its boats go")
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "siri-open-terminal"
        shot.lifetime = .keepAlways
        add(shot)
        #else
        throw XCTSkip("AppIntentsTesting isn't in this SDK")
        #endif
    }

    /// The spoken intents run without a screen in the app's process: one
    /// terminal named, when to leave, and cancel with nothing armed.
    func testTheSpokenIntentsRun() async throws {
        #if canImport(AppIntentsTesting)
        guard #available(iOS 27.0, *) else { throw XCTSkip("AppIntentsTesting needs iOS 27") }
        _ = launchDemo()
        let defs = IntentDefinitions(bundleIdentifier: Self.bundle)
        let terminal = defs.entities["TerminalEntity"]
        try await defs.intents["NextFerriesIntent"].makeIntent(from: terminal.makeReference(identifier: "sf-ferry-building")).run()
        try await defs.intents["NextFerriesIntent"].makeIntent().run()
        try await defs.intents["WhenToLeaveIntent"].makeIntent().run()
        try await defs.intents["CancelReminderIntent"].makeIntent().run()
        #else
        throw XCTSkip("AppIntentsTesting isn't in this SDK")
        #endif
    }

    /// A Shortcut keeps its boat after the timetable has dropped it. No alert is set then: not for that
    /// boat, and not for the next one in its place. The app asks for notifications the first time it sets
    /// an alert, so on a new simulator the prompt or the bell would show one.
    func testRemindingForABoatTheTimetableDroppedSetsNoAlert() async throws {
        #if canImport(AppIntentsTesting)
        guard #available(iOS 27.0, *) else { throw XCTSkip("AppIntentsTesting needs iOS 27") }
        let app = launchDemo(timed: true)
        let defs = IntentDefinitions(bundleIdentifier: Self.bundle)
        let prompt = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.firstMatch
        // The demo's timetable covers three weeks, so it has no January 15.
        for date in ["2026-12-07", "2027-01-15"] {
            let ferry = defs.entities["SailingEntity"].makeReference(identifier: "sfbay:\(date):gone:sf-ferry-building:alameda-seaplane")
            let run = Task { try await defs.intents["RemindMeToLeaveIntent"].makeIntent(ferry: ferry).run() }
            XCTAssertFalse(prompt.waitForExistence(timeout: 15), "\(date): asked for notifications, to set an alert")
            _ = try await run.value
        }
        let bell = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "Reminder set")).firstMatch
        XCTAssertFalse(bell.exists, "an alert for another boat")
        #else
        throw XCTSkip("AppIntentsTesting isn't in this SDK")
        #endif
    }

    /// Settings shows the Siri tip with a phrase, and the link to the app's shortcuts.
    func testSettingsOffersTheSiriTip() throws {
        let app = XCUIApplication()
        app.launchArguments = [
            "-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBSetup", "done", "-WBOpen", "settings",
        ]
        app.launch()
        XCTAssertTrue(app.navigationBars["Settings"].waitForExistence(timeout: 15), "the Settings tab")
        let tip = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS[c] %@", "leave for my ferry")).firstMatch
        for _ in 0..<4 where !tip.exists { app.swipeUp() }
        XCTAssertTrue(tip.waitForExistence(timeout: 5), "the Siri tip names the phrase")
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "siri-settings-tip"
        shot.lifetime = .keepAlways
        add(shot)
    }

    /// The real timetable's terminals are in Spotlight (never in demo mode).
    func testSpotlightFindsTerminals() async throws {
        #if canImport(AppIntentsTesting)
        guard #available(iOS 27.0, *) else { throw XCTSkip("AppIntentsTesting needs iOS 27") }
        let app = XCUIApplication()
        app.launchArguments = ["-WBSetup", "done"]
        app.launch()
        let terminal = IntentDefinitions(bundleIdentifier: Self.bundle).entities["TerminalEntity"]
        var found: [AnyAppEntity] = []
        // The app indexes once its first activation is done; Spotlight takes a few seconds more.
        for _ in 0..<40 where found.isEmpty {
            try await Task.sleep(for: .seconds(1))
            found = try await terminal.spotlightQuery("Oakland")
        }
        XCTAssertFalse(found.isEmpty, "a terminal named Oakland is indexed")
        #else
        throw XCTSkip("AppIntentsTesting isn't in this SDK")
        #endif
    }
}
