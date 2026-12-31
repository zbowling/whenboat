import XCTest

/// The reminder sheet opens with the rider's own minutes, before any scroll:
/// on iPad and small iPhones its lower sections are off screen at first.
@MainActor
final class ReminderSheetTests: XCTestCase {
    private let app = XCUIApplication()

    /// A trip at the default 10 minutes, and its reminder sheet.
    override func setUp() async throws {
        continueAfterFailure = false
        app.launchArguments = [
            "-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T15:30:00-08:00", "-WBClock", "h12", "-WBSetup", "ask",
            "-WBFixedLocation", "denied",
        ]
        app.launch()
        XCTAssertTrue(app.buttons["setup-use-location"].waitForExistence(timeout: 10), "the first run")
        app.buttons["setup-use-location"].tap()
        XCTAssertTrue(app.buttons["setup-terminal-oakland"].waitForExistence(timeout: 5), "the list")
        app.buttons["setup-terminal-oakland"].tap()
        XCTAssertTrue(app.buttons["remind-me"].waitForExistence(timeout: 10), "the answer")
        app.buttons["remind-me"].tap()
        XCTAssertTrue(app.navigationBars["Remind me to leave"].waitForExistence(timeout: 5), "the sheet")
    }

    func testItOpensWithTheRidersMinutes() throws {
        XCTAssertTrue(label("Travel to the terminal: 10 min").waitForExistence(timeout: 2), "the rider's 10 minutes, before any scroll")
        XCTAssertFalse(label("Travel to the terminal: 15 min").exists)
        attach("reminder-sheet-as-it-opens")
    }

    func testMinutesChangedBeforeScrollingAreKept() throws {
        app.steppers.firstMatch.buttons["Increment"].firstMatch.tap()
        XCTAssertTrue(label("Travel to the terminal: 11 min").waitForExistence(timeout: 2), "one minute more")
        let set = app.buttons["reminder-set-alert"]
        for _ in 0..<4 where !(set.exists && set.isHittable) { app.swipeUp() }
        XCTAssertTrue(set.isHittable, "Set leave alert, scrolled to")
        XCTAssertTrue(label("11 min travel").exists, "the alert's own summary keeps the change")
        for _ in 0..<4 where !label("Travel to the terminal").exists { app.swipeDown() }
        XCTAssertTrue(label("Travel to the terminal: 11 min").exists, "still 11 minutes")
    }

    private func label(_ text: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    private func attach(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
