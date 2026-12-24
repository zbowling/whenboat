import XCTest

/// Too far from the terminal (docs/domain/travel-time.md "Too far from here"),
/// in demo mode at 4:48 PM with an injected `Demo location`: the 5:20 is the
/// next boat, the 6:05 the one after.
@MainActor
final class TooFarTests: XCTestCase {
    override func setUp() async throws { continueAfterFailure = false }

    private func launch(_ extra: [String]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments =
            ["-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBClock", "h12"] + extra
        app.launch()
        return app
    }

    /// Out of reach on foot and by bike (travel-time.md "Too far from here"):
    /// the answer counts to the boat and the footnote says why. Location is
    /// on, so nothing is greyed or invites the rider to turn it on. A row
    /// shows its boat, the reminder sheet opens, and On my way is in neither the
    /// panel nor the sheet.
    func testTooFarCountsToTheBoat() throws {
        for (way, title) in [("walk", "Walk"), ("bike", "Bike")] {
            let app = launch(["-WBFixedLocation", LocationTests.farAway, "-WBGettingThere", way])
            expect(app, "Departs in 32 minutes")
            XCTAssertFalse(element(app, "Leave here").exists, "no leave time the rider can't make")
            XCTAssertFalse(app.buttons["turn-on-location"].exists, "location is on")
            let mode = modes(app).buttons[title]
            XCTAssertTrue(mode.waitForExistence(timeout: 5) && mode.isSelected, "\(title) stays chosen")
            XCTAssertNotEqual(mode.value as? String, "Needs your location", "not greyed")
            XCTAssertFalse(app.buttons["clock-on-my-way"].exists, "no trip to a boat out of reach")
            attach(app, "too-far-\(way)")

            app.buttons.matching(NSPredicate(format: "label BEGINSWITH '6:05 PM ferry' AND identifier != 'track-boat'")).firstMatch.tap()
            expect(app, "Departs in 1 hour 17 minutes")
            XCTAssertFalse(app.buttons["clock-on-my-way"].exists)
            attach(app, "too-far-\(way)-later-boat")
            app.buttons["back-to-next"].tap()
            XCTAssertTrue(app.buttons["back-to-next"].waitForNonExistence(timeout: 5))
            expect(app, "Departs in 32 minutes")

            app.buttons["remind-me"].tap()
            // The sheet starts from the straight line, so no alert is on offer for a boat out of reach.
            XCTAssertTrue(app.descendants(matching: .any)["reminder-from"].firstMatch.waitForExistence(timeout: 5), "the sheet opens")
            expect(app, "minutes to the terminal. Copyright OpenStreetMap contributors")
            XCTAssertFalse(app.buttons["Set leave alert"].exists)
            expect(app, "Too far to \(way) from here")
            XCTAssertFalse(element(app, "Time to leave now").exists, "no order to go to a boat out of reach")
            attach(app, "too-far-\(way)-reminder")
            app.swipeUp()
            XCTAssertFalse(app.buttons["reminder-on-my-way"].exists, "not in the sheet either")
            attach(app, "too-far-\(way)-reminder-end")
            app.buttons["Close"].firstMatch.tap()
            app.swipeUp()
            expect(app, "Too far to \(way) from here")
            attach(app, "too-far-\(way)-footnote")
            app.terminate()
        }
    }

    /// The same place by car is never too far: the drive gives its leave time or says which boat is out of reach.
    func testFarAwayByCarIsNeverTooFar() throws {
        let app = launch(["-WBFixedLocation", LocationTests.farAway, "-WBGettingThere", "drive"])
        XCTAssertTrue(modes(app).waitForExistence(timeout: 10))
        XCTAssertTrue(modes(app).buttons["Drive"].isSelected)
        XCTAssertFalse(app.buttons["turn-on-location"].exists, "location is on")
        attach(app, "far-drive")
        app.swipeUp()
        XCTAssertFalse(element(app, "Too far to").exists)
        attach(app, "far-drive-footnote")
    }

    // MARK: Helpers

    private func expect(_ app: XCUIApplication, _ text: String) {
        let found = element(app, text).waitForExistence(timeout: 10)
        if !found { attach(app, "missing") }
        XCTAssertTrue(found, "missing: \(text)")
    }

    /// The mode row, heard as one segmented `Getting there` control.
    private func modes(_ app: XCUIApplication) -> XCUIElement { app.segmentedControls["getting-there"] }

    private func element(_ app: XCUIApplication, _ text: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    private func attach(_ app: XCUIApplication, _ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
