import XCTest

/// The first launch, the sheet after an update and Your ferries on the demo
/// timetable (docs/flows/welcome.md). Which screens show and when is the kit's
/// `WelcomeTests`; the demo shares nothing, so it has no sharing screen.
@MainActor
final class WelcomeUITests: XCTestCase {
    override func setUp() async throws { continueAfterFailure = false }

    private func launch(_ extra: [String]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments =
            [
                "-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBClock", "h12",
                "-WBDemoRouteAlerts", "YES",
            ] + extra
        app.launch()
        return app
    }

    private func ferry(_ app: XCUIApplication) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'ferry-'")).firstMatch
    }

    func testANewRiderPinsAFerryAndSeesWhatElseItDoes() throws {
        let app = launch(["-WBSetup", "ask", "-WBWelcome", "start"])
        let go = app.buttons["setup-use-location"]
        XCTAssertTrue(go.waitForExistence(timeout: 10), "the first question")
        XCTAssertEqual(app.otherElements["welcome-step"].firstMatch.label, "Step 1 of 3")
        go.tap()
        app.buttons["setup-terminal-oakland"].tap()

        XCTAssertTrue(app.staticTexts["Which ferries do you ride?"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["welcome-back"].exists, "the first question is answered")
        XCTAssertFalse(app.buttons["Live boats"].exists, "the tab bar is out of reach")
        XCTAssertFalse(app.buttons["welcome-pin"].isEnabled, "nothing is picked for the rider")
        attach(app, "welcome-ferries")
        ferry(app).tap()
        XCTAssertTrue(ferry(app).isSelected)
        attach(app, "welcome-ferries-picked")
        app.buttons["welcome-pin-only"].tap()

        XCTAssertTrue(app.staticTexts["You're all set"].waitForExistence(timeout: 5))
        attach(app, "welcome-clips")
        app.buttons["welcome-back"].tap()
        XCTAssertTrue(app.staticTexts["Which ferries do you ride?"].waitForExistence(timeout: 5), "Back")
        app.buttons["welcome-not-now"].tap()
        XCTAssertTrue(app.buttons["welcome-done"].waitForExistence(timeout: 5))
        app.buttons["welcome-done"].tap()

        let from = app.buttons["route-from"]
        XCTAssertTrue(from.waitForExistence(timeout: 5), "the answer")
        XCTAssertFalse(app.buttons["welcome-not-now"].exists, "no sheet about news for a new rider")
        from.tap()
        XCTAssertTrue(app.staticTexts["Your ferries"].waitForExistence(timeout: 5))
        let pinned = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'pinned-'"))
        XCTAssertEqual(pinned.count, 1)
        attach(app, "your-ferries")
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Unpin '")).firstMatch.tap()
        XCTAssertTrue(pinned.firstMatch.waitForNonExistence(timeout: 5), "the star unpins it")
        app.buttons["pin-this"].tap()
        XCTAssertTrue(pinned.firstMatch.waitForExistence(timeout: 5), "and pins the route on screen")
        pinned.firstMatch.tap()
        XCTAssertTrue(from.waitForExistence(timeout: 5), "one tap switches and closes")
    }

    func testTheSheetAfterAnUpdateLeavesTheAnswerInView() throws {
        let app = launch(["-WBWelcome", "news"])
        let no = app.buttons["welcome-not-now"]
        XCTAssertTrue(no.waitForExistence(timeout: 10), "the sheet")
        XCTAssertTrue(app.buttons["route-from"].isHittable, "the route is in reach above it")
        attach(app, "welcome-news")
        no.tap()
        XCTAssertTrue(no.waitForNonExistence(timeout: 5))
        XCTAssertTrue(app.buttons["Live boats"].firstMatch.exists)
    }

    private func attach(_ app: XCUIApplication, _ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
