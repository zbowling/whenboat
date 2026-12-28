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
        expectWayBack(app, "Show 5:20 PM ferry")
        attach(app, "browse-later-ferry")

        // The boat already shown stays there: no reminder sheet.
        row(app, "6:05 PM ferry").tap()
        expectNoReminder(app)
        expect(app, "Leave here in 57 minutes. Leave by 5:45 PM for the 6:05 PM ferry.")

        app.buttons["back-to-next"].tap()
        expect(app, "Leave here in 12 minutes. Leave by 5:00 PM for the 5:20 PM ferry.")
        XCTAssertTrue(app.buttons["back-to-next"].waitForNonExistence(timeout: 5))
    }

    /// The next boat's own row, then the panel's action: only the second opens the reminder.
    func testOnlyThePanelOpensAReminder() throws {
        let app = launch()
        row(app, "5:20 PM ferry").tap()
        expectNoReminder(app)
        XCTAssertFalse(app.buttons["back-to-next"].exists, "the next boat is no pick")
        openTimetable(app)
        timetableRow(app, "5:20 PM ferry").tap()
        XCTAssertTrue(app.buttons["Done"].waitForNonExistence(timeout: 5), "the timetable closed")
        expectNoReminder(app)
        expect(app, "Leave here in 12 minutes. Leave by 5:00 PM for the 5:20 PM ferry.")
        app.buttons["remind-me"].tap()
        XCTAssertTrue(app.buttons["Set leave alert"].waitForExistence(timeout: 5), "the reminder sheet")
    }

    /// Scrolled down at a large text size, a tap brings the panel back into
    /// view, also for the boat it already shows.
    func testARowTapScrollsThePanelIntoView() throws {
        let app = launch(["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityL"])
        let remind = app.buttons["remind-me"]
        XCTAssertTrue(remind.waitForExistence(timeout: 10))
        let top = remind.frame.minY
        for _ in 0..<2 {
            app.swipeUp()
            XCTAssertLessThan(remind.frame.minY, top - 100, "scrolled away from the panel")
            row(app, "6:05 PM ferry").tap()
            XCTAssertTrue(app.buttons["back-to-next"].waitForExistence(timeout: 5), "the panel shows the 6:05")
            let back = XCTNSPredicateExpectation(
                predicate: NSPredicate { _, _ in
                    MainActor.assumeIsolated { app.buttons["back-to-next"].isHittable && app.frame.contains(remind.frame) }
                },
                object: nil)
            XCTAssertEqual(XCTWaiter().wait(for: [back], timeout: 5), .completed, "the panel is back in view")
            expectNoReminder(app)
        }
    }

    /// 5:12 PM: the 5:20 is still in port, past its leave time. A tap on its
    /// row in either list shows it in the panel, as one to leave for now.
    func testARowPastItsLeaveTimeShowsItsBoat() throws {
        let app = launch(["-WBFixedNow", "2026-12-07T17:12:00-08:00"])
        let answer = app.descendants(matching: .any).matching(
            NSPredicate(format: "label BEGINSWITH 'Leave ' AND label CONTAINS 'for the 6:05 PM ferry.'"))
        XCTAssertTrue(answer.firstMatch.waitForExistence(timeout: 10), "the 6:05 is the answer")
        for inTimetable in [false, true] {
            if inTimetable { openTimetable(app) }
            let scope = inTimetable ? app.collectionViews.firstMatch : app
            // Today's: the timetable also lists tomorrow's 5:20.
            let past = NSPredicate(
                format: inTimetable
                    ? "identifier BEGINSWITH 'timetable-row-sfbay:2026-12-07:' AND label BEGINSWITH '5:20 PM ferry'"
                    : "label BEGINSWITH '5:20 PM ferry' AND identifier != 'track-boat'")
            let button = scope.buttons.matching(past).firstMatch
            XCTAssertTrue(button.waitForExistence(timeout: 10), "the 5:20 row")
            button.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
            XCTAssertTrue(app.buttons["back-to-next"].waitForExistence(timeout: 5), "the panel shows the 5:20")
            expectWayBack(app, "Show 6:05 PM ferry")
            XCTAssertTrue(app.buttons["clock-on-my-way"].waitForExistence(timeout: 5), "On my way is for it")
            XCTAssertFalse(app.buttons["remind-me"].exists, "no leave time left to be reminded of")
            XCTAssertFalse(app.buttons["Done"].exists, "the timetable closes")
            expectNoReminder(app)
            attach(app, inTimetable ? "past-row-timetable" : "past-row-main")
            app.buttons["back-to-next"].tap()
            XCTAssertTrue(answer.firstMatch.waitForExistence(timeout: 5), "the 6:05 again")
        }
    }

    /// 7:55 PM: the 8:10, the day's last boat, is still in port past its leave
    /// time. With its row tapped, there is no other boat to leave for, so no link.
    func testTheLastBoatHasNoWayBack() throws {
        let app = launch(["-WBFixedNow", "2026-12-07T19:55:00-08:00"])
        row(app, "8:10 PM ferry").tap()
        expect(app, "Leave now.")
        XCTAssertTrue(app.buttons["clock-on-my-way"].waitForExistence(timeout: 5), "On my way is for it")
        XCTAssertFalse(app.buttons["back-to-next"].exists, "no other boat to leave for")
        attach(app, "last-boat-past-leave-time")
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
        expectWayBack(app, "Show 5:20 PM ferry")
        XCTAssertFalse(app.buttons["Close"].exists, "no reminder sheet")
        XCTAssertFalse(app.buttons["Remind me to leave"].exists, "no reminder link")
        attach(app, "browse-at-terminal")
        app.buttons["back-to-next"].tap()
        expect(app, "Departs in 32 minutes.")
        XCTAssertTrue(app.buttons["back-to-next"].waitForNonExistence(timeout: 5))
    }

    func testATimetableRowShowsInThePanel() throws {
        let app = launch()
        openTimetable(app)
        attach(app, "browse-timetable")
        timetableRow(app, "7:00 PM ferry").tap()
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

    private func openTimetable(_ app: XCUIApplication) {
        let link = app.buttons["full-timetable"]
        if link.waitForExistence(timeout: 5) { link.tap() }
    }

    private func timetableRow(_ app: XCUIApplication, _ text: String) -> XCUIElement {
        let el = app.collectionViews.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", text)).firstMatch
        XCTAssertTrue(el.waitForExistence(timeout: 10), "timetable row \(text)")
        return el
    }

    private func expectWayBack(_ app: XCUIApplication, _ label: String) {
        let link = app.buttons["back-to-next"]
        XCTAssertTrue(link.waitForExistence(timeout: 5), label)
        XCTAssertEqual(link.label, label)
    }

    /// A sheet would be up within two seconds of the tap.
    private func expectNoReminder(_ app: XCUIApplication) {
        XCTAssertFalse(app.buttons["Set leave alert"].waitForExistence(timeout: 2), "no reminder sheet")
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
