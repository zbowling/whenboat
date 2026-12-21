import XCTest

/// A tap on a later ferry shows it in the answer panel
/// (docs/domain/leave-time.md "A picked sailing"), in demo mode at 4:48 PM:
/// the 5:20 is the next boat, the 6:05 the one after.
@MainActor
final class BrowseFerriesTests: XCTestCase {
    override func setUp() async throws { continueAfterFailure = false }

    private func launch(_ extra: [String] = []) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments =
            [
                "-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBClock", "h12", "-WBTrackStill",
                "YES",
            ] + extra
        app.launch()
        return app
    }

    func testALaterRowShowsInThePanelAndBack() throws {
        let app = launch()
        expect(app, "Leave here in 12 minutes. Leave by 5:00 PM for the 5:20 PM ferry.")
        XCTAssertFalse(app.buttons["back-to-next"].exists)
        row(app, "6:05 PM ferry").tap()
        expect(app, "Leave here in 57 minutes. Leave by 5:45 PM for the 6:05 PM ferry.")
        XCTAssertFalse(app.buttons["Close"].exists, "no reminder sheet")
        attach(app, "browse-later-ferry")

        // The boat already shown opens its reminder sheet.
        row(app, "6:05 PM ferry").tap()
        XCTAssertTrue(app.buttons["Set leave alert"].waitForExistence(timeout: 5), "the reminder sheet")
        app.buttons["Close"].tap()

        app.buttons["back-to-next"].tap()
        expect(app, "Leave here in 12 minutes. Leave by 5:00 PM for the 5:20 PM ferry.")
        XCTAssertTrue(app.buttons["back-to-next"].waitForNonExistence(timeout: 5))
    }

    func testOnMyWayFollowsThePickedFerry() throws {
        let app = launch()
        let go = app.buttons["clock-on-my-way"]
        let stop = app.buttons["clock-stop-trip"]
        row(app, "6:05 PM ferry").tap()
        XCTAssertTrue(app.buttons["back-to-next"].waitForExistence(timeout: 5))
        XCTAssertTrue(go.waitForExistence(timeout: 5))
        go.tap()
        XCTAssertTrue(stop.waitForExistence(timeout: 10))
        XCTAssertFalse(app.alerts.firstMatch.exists, "a trip that started never says to try again")
        let boat = app.descendants(matching: .any)["clock-trip-boat"].firstMatch
        XCTAssertFalse(boat.exists, "the panel already names the trip's boat")
        // Another boat in the panel, as when the answer moves on past the leave time: Stop stays, with the trip's boat.
        app.buttons["back-to-next"].tap()
        XCTAssertTrue(boat.waitForExistence(timeout: 5))
        XCTAssertTrue(boat.label.contains("6:05"), boat.label)
        XCTAssertTrue(stop.isHittable)
        XCTAssertFalse(go.exists)
        attach(app, "on-my-way-other-boat")
        row(app, "6:05 PM ferry").tap()
        XCTAssertTrue(boat.waitForNonExistence(timeout: 5))
        XCTAssertTrue(stop.exists)
        stop.tap()
        XCTAssertTrue(go.waitForExistence(timeout: 10))
    }

    /// At San Francisco's gate the panel counts to the picked boat's departure,
    /// with the way back and no reminder: there is no leave time to be reminded of.
    func testAtTheTerminalALaterRowShowsInThePanelAndBack() throws {
        let app = launch(["-WBFixedLocation", "37795500,-122393700,10"])
        expect(app, "Departs in 32 minutes.")
        XCTAssertFalse(app.buttons["back-to-next"].exists)
        row(app, "6:05 PM ferry").tap()
        expect(app, "Departs in 1 hour 17 minutes.")
        XCTAssertTrue(app.buttons["back-to-next"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["Close"].exists, "no reminder sheet")
        XCTAssertFalse(app.buttons["Remind me to leave"].exists, "no reminder link")
        attach(app, "browse-at-terminal")
        app.buttons["back-to-next"].tap()
        expect(app, "Departs in 32 minutes.")
        XCTAssertTrue(app.buttons["back-to-next"].waitForNonExistence(timeout: 5))
    }

    func testATimetableRowShowsInThePanel() throws {
        let app = launch()
        if app.buttons["full-timetable"].waitForExistence(timeout: 5) { app.buttons["full-timetable"].tap() }
        let later = app.collectionViews.buttons.matching(NSPredicate(format: "label BEGINSWITH '7:00 PM ferry'")).firstMatch
        XCTAssertTrue(later.waitForExistence(timeout: 10))
        later.tap()
        XCTAssertTrue(app.buttons["back-to-next"].waitForExistence(timeout: 5), "the panel shows the 7:00")
        XCTAssertFalse(app.buttons["Done"].exists, "the timetable closed")
        attach(app, "browse-from-timetable")
    }

    func testSwitchingDirectionEndsThePick() throws {
        let app = launch()
        row(app, "6:05 PM ferry").tap()
        XCTAssertTrue(app.buttons["back-to-next"].waitForExistence(timeout: 5))
        app.buttons["Switch direction"].firstMatch.tap()
        XCTAssertTrue(app.buttons["back-to-next"].waitForNonExistence(timeout: 5))
        app.buttons["Switch direction"].firstMatch.tap()
        expect(app, "Leave here in 12 minutes. Leave by 5:00 PM for the 5:20 PM ferry.")
    }

    private func row(_ app: XCUIApplication, _ text: String) -> XCUIElement {
        let el = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@ AND identifier != 'track-boat'", text)).firstMatch
        XCTAssertTrue(el.waitForExistence(timeout: 10), "row \(text)")
        return el
    }

    private func expect(_ app: XCUIApplication, _ spoken: String) {
        let el = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", spoken)).firstMatch
        XCTAssertTrue(el.waitForExistence(timeout: 10), spoken)
    }

    private func attach(_ app: XCUIApplication, _ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
