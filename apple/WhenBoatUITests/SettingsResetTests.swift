import XCTest

/// Reset puts every choice back to its default and stores that at once, and
/// Settings says nothing about route counts: no telemetry in v1
/// (`Telemetry.available` is false), so no switch, no footer, no Reset
/// sentence and no line in the privacy summary. `Arrive early` goes from its
/// default 5 min to 6, then Reset: 5 again, and still 5 on the next launch.
/// About has the app's version, the timetable's, the days saved, `Update now` and the links last. Real data, on
/// whatever the simulator holds: a Reset first gives the known defaults.
@MainActor
final class SettingsResetTests: XCTestCase, UITestSupport {
    override func setUp() async throws { continueAfterFailure = false }

    private func openSettings() -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBSetup", "done", "-WBOpen", "settings"]
        app.launch()
        return app
    }

    func testResetPutsEveryChoiceBackAndThereAreNoRouteCounts() throws {
        var app = openSettings()
        XCTAssertTrue(app.navigationBars["Settings"].waitForExistence(timeout: 10), "the Settings tab")
        expectNoRouteCounts(app)
        app = resetEverything(app)

        var margin = marginStepper(app, minutes: 5)
        scroll(app, to: margin, up: false)
        margin.buttons.matching(NSPredicate(format: "label ENDSWITH %@", "Increment")).firstMatch.tap()
        XCTAssertTrue(marginStepper(app, minutes: 6).waitForExistence(timeout: 5), "arrive 6 min early")

        app = resetEverything(app)
        margin = marginStepper(app, minutes: 5)
        scroll(app, to: margin, up: false)
        XCTAssertTrue(margin.exists, "back to the default 5 min after Reset")

        app.terminate()
        app = openSettings()
        XCTAssertTrue(app.navigationBars["Settings"].waitForExistence(timeout: 10))
        XCTAssertTrue(marginStepper(app, minutes: 5).waitForExistence(timeout: 5), "the next launch finds the default")
        expectNoRouteCounts(app)

        // From the bottom up: About, then Privacy.
        let version = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", "Timetable version")).firstMatch
        let support = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", "Support")).firstMatch
        let update = app.buttons["Update now"]
        scroll(app, to: support, up: false)
        scroll(app, to: update, up: false)
        if support.exists { XCTAssertGreaterThan(support.frame.minY, update.frame.maxY, "Support comes after Update now") }
        let saved = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "saved offline (")).firstMatch
        scroll(app, to: saved, up: false)
        XCTAssertLessThan(saved.frame.minY, update.frame.minY, "the days saved come before Update now")
        scroll(app, to: version, up: false)
        let ours = app.descendants(matching: .any).matching(NSPredicate(format: "label MATCHES %@", "WhenBoat, [0-9.]+")).firstMatch
        scroll(app, to: ours, up: false)
        attach(app, "settings-about")

        // The privacy summary: what is stored, and what is sent.
        let summary = app.buttons["What stays on this device"]
        scroll(app, to: summary, up: false)
        summary.tap()
        let sent = app.staticTexts["Requests for the public timetable (no personal data in them)."]
        XCTAssertTrue(sent.waitForExistence(timeout: 5), "what is sent: the timetable requests")
        for part in [
            "the places you save", "With More exact times on, recent points where you were, rounded to about 50 m",
            "To time the way to a place you save, its location, rounded to about 50 m.",
        ] {
            XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", part)).firstMatch.exists, part)
        }
        XCTAssertEqual(routeCountMentions(app).count, 0, "the privacy summary says nothing about route counts")
        attach(app, "settings-privacy-summary")
    }

    private func marginStepper(_ app: XCUIApplication, minutes: Int) -> XCUIElement {
        // One adjustable named for what it does; its value says the minutes (`None` at 0).
        let value = minutes == 0 ? "None" : minutes == 1 ? "1 minute" : "\(minutes) minutes"
        return app.steppers.matching(NSPredicate(format: "label == %@ AND value == %@", "Arrive early at the terminal", value)).firstMatch
    }

    private func routeCountMentions(_ app: XCUIApplication) -> XCUIElementQuery {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS[c] %@", "route count"))
    }

    /// Nothing about route counts anywhere in the form, which loads lazily:
    /// each screenful is checked from the top down to the Reset footer.
    private func expectNoRouteCounts(_ app: XCUIApplication) {
        let reset = app.buttons["Reset WhenBoat"]
        for _ in 0..<12 {
            XCTAssertEqual(routeCountMentions(app).count, 0, "nothing about route counts")
            if reset.exists && reset.isHittable { break }
            app.swipeUp()
        }
        app.swipeUp()  // the Reset footer sits under the button
        XCTAssertTrue(reset.exists, "scrolled to Reset")
        XCTAssertEqual(routeCountMentions(app).count, 0, "nothing about route counts")
        XCTAssertFalse(app.switches["Share anonymous route counts"].exists, "no route counts switch")
    }

    /// Reset goes back to the first run, over the tabs: Settings again on the next launch.
    private func resetEverything(_ app: XCUIApplication) -> XCUIApplication {
        let reset = app.buttons["Reset WhenBoat"]
        scroll(app, to: reset, up: true)
        reset.tap()
        let confirm = app.buttons["Reset"]
        XCTAssertTrue(confirm.waitForExistence(timeout: 5), "the confirmation")
        confirm.tap()
        XCTAssertTrue(confirm.waitForNonExistence(timeout: 5))
        app.terminate()
        return openSettings()
    }

    /// Swipes the Settings form (lazily loaded) until `element` is on screen.
    private func scroll(_ app: XCUIApplication, to element: XCUIElement, up: Bool) {
        for _ in 0..<10 where !(element.exists && element.isHittable) {
            if up { app.swipeUp() } else { app.swipeDown() }
        }
        XCTAssertTrue(element.exists && element.isHittable, "\(element) on screen")
    }
}
