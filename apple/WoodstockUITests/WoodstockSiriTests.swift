import XCTest

#if canImport(AppIntentsTesting)
import AppIntentsTesting
#endif

/// Woodstock's two App Shortcuts (docs/domain/siri.md):
/// exactly its own two intents, and "When's the next shuttle?" runs in the
/// app the way Siri runs it. Its words (both ways, the shown one first) are
/// pinned by the siri fixtures and `IntentAnswersTests`. The Siri tip is in
/// Settings.
@MainActor
final class WoodstockSiriTests: XCTestCase {
    override func setUp() async throws { continueAfterFailure = false }

    private func launch(_ extra: [String] = []) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments =
            [
                "-WBFixedNow", "2027-01-05T17:04:00-08:00", "-WBDockMinutes", "8", "-WBMarginMinutes", "2", "-WBClock", "h12", "-WBSetup",
                "done",
            ]
            + extra
        app.launch()
        return app
    }

    func testTheNextShuttleIntentRuns() async throws {
        #if canImport(AppIntentsTesting)
        guard #available(iOS 27.0, *) else { throw XCTSkip("AppIntentsTesting needs iOS 27") }
        let app = launch()
        XCTAssertTrue(app.segmentedControls["direction"].waitForExistence(timeout: 10))
        try await IntentDefinitions(bundleIdentifier: "com.whenboat.woodstock").intents["NextShuttleIntent"].makeIntent().run()
        #else
        throw XCTSkip("AppIntentsTesting isn't in this SDK")
        #endif
    }

    func testSettingsOffersTheSiriTip() throws {
        let app = launch(["-WBOpen", "settings"])
        XCTAssertTrue(app.navigationBars["Settings"].waitForExistence(timeout: 10), "the Settings tab")
        let tip = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS[c] %@", "next shuttle")).firstMatch
        for _ in 0..<4 where !tip.exists { app.swipeUp() }
        XCTAssertTrue(tip.waitForExistence(timeout: 5), "the Siri tip names the phrase")
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "woodstock-settings-siri-tip"
        shot.lifetime = .keepAlways
        add(shot)
    }
}
