import XCTest

/// The answer's likely boat (`Likely boat: Argo`): named for the next boat
/// and for one tapped in the timetable, and a tap opens Live boats. Demo mode
/// has no live feed; finding the boat there is `LiveBoatsTests`.
@MainActor final class PanelBoatTests: XCTestCase {
    private func launch(_ extra: [String]) -> XCUIApplication {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments =
            [
                "-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBClock", "h12",
                "-WBTrackStill", "YES",
            ] + extra
        app.launch()
        return app
    }

    private func keep(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }

    func testTheAnswerNamesItsBoatAndLeadsToLiveBoats() {
        let app = launch(["-WBDemoBoats", "YES"])
        let boat = app.buttons["panel-boat"]
        XCTAssertTrue(boat.waitForExistence(timeout: 10))
        XCTAssertTrue(boat.label.hasPrefix("Likely boat: "), boat.label)
        keep("panel-boat-next")
        let next = boat.label

        // The timetable's row: the boat drawn on the wave is `6:05 PM ferry. Next option.`
        let later = app.buttons.matching(NSPredicate(format: "label BEGINSWITH '6:05 PM ferry, '")).firstMatch
        XCTAssertTrue(later.waitForExistence(timeout: 5))
        later.tap()
        XCTAssertTrue(app.buttons["back-to-next"].waitForExistence(timeout: 5))
        XCTAssertTrue(boat.waitForExistence(timeout: 5))
        XCTAssertNotEqual(boat.label, next, "the tapped ferry has its own boat")
        keep("panel-boat-tapped")

        boat.tap()
        XCTAssertTrue(boat.waitForNonExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Live boats"].firstMatch.waitForExistence(timeout: 5))
    }

    func testNoLikelyBoatNoLine() {
        let app = launch([])
        let row = app.buttons.matching(NSPredicate(format: "label BEGINSWITH '5:20 PM ferry, '")).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["panel-boat"].exists)
    }
}
