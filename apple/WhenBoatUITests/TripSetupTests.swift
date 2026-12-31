import XCTest

/// The first run (commute-model.md "Setup"): one ask, nothing else on
/// screen to act on, and `Pick a terminal myself` leads to the list; a pick
/// is the trip. With location off and no time set there is no leave time: the
/// answer counts to the boat (leave-time.md, `untimed`).
@MainActor
final class TripSetupTests: XCTestCase, UITestSupport {
    func testTheAskThenPickingATerminal() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = [
            "-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T08:20:00-08:00", "-WBClock", "h12", "-WBSetup", "ask",
        ]
        app.launch()
        XCTAssertTrue(app.staticTexts["Where are you leaving from?"].waitForExistence(timeout: 10), "the ask")
        XCTAssertTrue(app.buttons["setup-use-location"].exists)
        XCTAssertFalse(app.buttons["Remind me to leave"].exists, "the screen underneath is out of reach")
        XCTAssertFalse(app.buttons["Live boats"].exists, "and its tab bar")
        attach(app, "setup-ask")
        app.buttons["setup-pick-myself"].tap()
        XCTAssertTrue(app.staticTexts["Where do you catch the boat?"].waitForExistence(timeout: 5), "the list")
        attach(app, "setup-pick-a-terminal")
        app.buttons["setup-terminal-oakland"].tap()
        let from = app.buttons.matching(identifier: "route-from").matching(
            NSPredicate(format: "label CONTAINS %@", "Oakland Ferry Terminal"))
        XCTAssertTrue(from.firstMatch.waitForExistence(timeout: 10), "the pick is where the trip leaves from")
        XCTAssertFalse(app.buttons["setup-use-location"].exists, "setup is over")
        XCTAssertTrue(app.buttons["Live boats"].firstMatch.waitForExistence(timeout: 5), "the tab bar is back")
        expect(app, "Departs in 20 minutes")
        expect(app, "Your time to the terminal isn't set")
        XCTAssertFalse(element(app, "Leave here in").exists, "and no leave time shows")
        attach(app, "setup-picked")
    }

    /// The ask at the largest text size (frame 4a): only `Use my location`
    /// stays pinned; the headline, the reason, the promise and then `Pick a
    /// terminal myself` scroll in one column, with the wave dropped.
    func testTheAskAtTheLargestTextSize() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = [
            "-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBClock", "h12", "-WBSetup", "ask",
            "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL",
        ]
        app.launch()
        let use = app.buttons["setup-use-location"]
        XCTAssertTrue(use.waitForExistence(timeout: 10))
        XCTAssertTrue(use.isHittable, "pinned on screen")
        let promise = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Your location stays on this device'")).firstMatch
        let pick = app.buttons["setup-pick-myself"]
        for _ in 0..<6 where !(pick.exists && pick.isHittable) { app.swipeUp() }
        XCTAssertTrue(pick.isHittable, "the quiet button is reached by scrolling")
        XCTAssertTrue(promise.exists)
        XCTAssertLessThan(promise.frame.maxY, pick.frame.minY, "the promise comes before the quiet button")
        XCTAssertLessThan(pick.frame.maxY, use.frame.minY + 1, "the quiet button is in the column, above the pinned one")
        attach(app, "setup-ask-largest-text")
    }
}
