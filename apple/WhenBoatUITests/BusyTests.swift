import XCTest

/// How full the boat usually is (docs/flows/how-full.md), in demo mode at
/// 4:48 PM on Mon 2026-12-07 with invented counts (`-WBDemoBusy YES`). The
/// simulator's own appearance and text size apply.
@MainActor
final class BusyTests: XCTestCase {
    override func setUp() async throws { continueAfterFailure = false }

    private func launch(_ more: [String] = ["-WBDemoBusy", "YES", "-WBDemoBoats", "YES"]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments =
            [
                "-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBClock", "h12",
                "-WBTrackStill", "YES",
            ] + more
        app.launch()
        return app
    }

    private func attach(_ app: XCUIApplication, _ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }

    private func text(_ app: XCUIApplication, _ words: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
    }

    /// The largest text sizes put the line below the first screenful.
    private func scroll(_ app: XCUIApplication, to element: XCUIElement) {
        for _ in 0..<12 where !element.isHittable { app.swipeUp(velocity: .slow) }
    }

    func testATapOpensThePastTripsUnderTheAnswer() {
        let app = launch()
        let section = app.buttons["how-full"]
        XCTAssertTrue(section.waitForExistence(timeout: 15))
        scroll(app, to: section)
        XCTAssertTrue(section.label.hasPrefix("On past Mondays, Demo, Usually"), section.label)
        XCTAssertEqual(section.value as? String, "Collapsed")
        XCTAssertGreaterThanOrEqual(section.frame.height, 43.5)
        XCTAssertFalse(text(app, "Demo operator").exists)
        XCTAssertFalse(text(app, "People on board").exists)
        attach(app, "busy-closed")
        section.tap()
        XCTAssertEqual(section.value as? String, "Expanded")
        XCTAssertTrue(text(app, "People on board").waitForExistence(timeout: 5))
        attach(app, "busy-open")
        scroll(app, to: text(app, "Demo operator"))
        attach(app, "busy-open-end")
    }

    /// Another ferry on the panel, the way back to the first and a new launch each find the past trips closed.
    func testThePastTripsCloseAgain() {
        let app = launch()
        let section = app.buttons["how-full"]
        let row = { (time: String) in app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "\(time) PM ferry")).firstMatch }
        XCTAssertTrue(section.waitForExistence(timeout: 15))
        scroll(app, to: section)
        section.tap()
        XCTAssertTrue(text(app, "People on board").waitForExistence(timeout: 5))
        for time in ["6:05", "5:20"] {
            scroll(app, to: row(time))
            row(time).tap()
            XCTAssertTrue(text(app, "People on board").waitForNonExistence(timeout: 5), time)
            XCTAssertTrue(section.waitForExistence(timeout: 5), time)
            XCTAssertEqual(section.value as? String, "Collapsed", time)
        }
        for _ in 0..<12 where !section.isHittable { app.swipeDown(velocity: .slow) }
        section.tap()
        XCTAssertTrue(text(app, "People on board").waitForExistence(timeout: 5))
        app.terminate()
        app.launch()
        XCTAssertTrue(section.waitForExistence(timeout: 15))
        XCTAssertEqual(section.value as? String, "Collapsed")
        XCTAssertFalse(text(app, "People on board").exists)
    }

    func testEveryRowWithAHistorySaysItsLevel() {
        let app = launch(["-WBDemoBusy", "YES", "-WBDemoBoats", "YES", "-WBOpen", "timetable"])
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 15))
        let row = app.buttons.matching(NSPredicate(format: "label CONTAINS '5:20 PM ferry' AND label CONTAINS 'Usually'")).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 5))
        let note = app.descendants(matching: .any)["timetable-how-full"].firstMatch
        XCTAssertEqual(note.label, "How full: from past Mondays, not live · Demo")
        attach(app, "busy-timetable")
    }

    func testNothingWithoutTheCounts() {
        let app = launch([])
        XCTAssertTrue(app.buttons["remind-me"].waitForExistence(timeout: 15))
        XCTAssertFalse(app.buttons["how-full"].exists)
    }
}
