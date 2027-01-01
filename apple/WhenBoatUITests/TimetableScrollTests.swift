import XCTest

/// The full timetable's sheet: its own scroll area that opens on the answer's
/// boat and keeps the rider's place once they scroll (`TimetableCentering`),
/// and the sheet a tapped alert opens lands on its sailing, however far down.
/// Demo mode at a fixed instant (the clock doesn't move, so the tick and follow
/// rules are pinned by `TimetableCenteringTests`). The list holds no departed
/// rows, so for the answer's boat the centering clamps to the top.
/// Screenshots: apple/scripts/timetable-screenshots.sh, light and dark.
@MainActor
final class TimetableScrollTests: XCTestCase, UITestSupport {
    override func setUp() async throws {
        continueAfterFailure = false
    }

    private func launch(_ time: String, _ extra: [String] = []) throws -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments =
            ["-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T\(time)-08:00", "-WBTrackStill", "YES"] + extra
        app.launch()
        return app
    }

    /// A tapped alert for tomorrow's last boat (8:10 PM, the eighteenth row at
    /// 7 AM Monday): the sheet opens with that row on screen, not the top of
    /// the list. The scroll is retried until the row is there, so a List that
    /// hasn't laid out that far on first appearance still lands on it.
    func testATappedAlertsSailingFarDownIsInView() throws {
        let id = "sfbay:2026-12-08:SEA-sf--2010:sf-ferry-building:alameda-seaplane"
        let app = try launch("07:00:00", ["-WBOpenURL", "whenboat://sailing/\(id)?from=sf-ferry-building&to=alameda-seaplane"])
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 10), "the timetable sheet")
        let list = timetable(app)
        let row = app.buttons["timetable-row-\(id)"]
        XCTAssertTrue(waitUntil { self.isInView(row, list) }, "tomorrow's 8:10 PM is on screen")
        XCTAssertTrue(row.label.hasPrefix("8:10 PM ferry"), row.label)
        // It stays there: nothing pulls the list back to the top.
        RunLoop.current.run(until: Date().addingTimeInterval(1.5))
        XCTAssertTrue(isInView(row, list), "still on screen")
        attach(app, "timetable-4-alert-far-down")

        // Closed and opened from the main screen, it is about the answer's boat again.
        app.buttons["Done"].tap()
        XCTAssertTrue(app.buttons["Done"].waitForNonExistence(timeout: 5), "the sheet has closed")
        app.buttons["Full timetable"].tap()
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 5), "the timetable again")
        RunLoop.current.run(until: Date().addingTimeInterval(1.5))
        XCTAssertFalse(isInView(row, list), "not at the alert's boat")
        let today = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'timetable-row-sfbay:2026-12-07:'")).firstMatch
        XCTAssertTrue(isInView(today, list), "at the answer's boat, the first one listed")
        attach(app, "timetable-5-opened-again")
    }

    /// 5:12 PM: the 5:20 is still in port (`past leave time`) above the 6:05,
    /// the answer's boat. The list opens with the 6:05 in view.
    func testOpensOnTheAnswersBoat() throws {
        let app = try launch("17:12:00")
        let time = answerTime(app)
        openTimetable(app)
        let list = timetable(app)
        XCTAssertLessThanOrEqual(list.frame.maxY, app.windows.firstMatch.frame.maxY + 1, "the list ends at the window")
        XCTAssertTrue(isInView(row(app, time), list), "the answer's boat is in view")
        attach(app, "timetable-1-open")
    }

    /// Scrolled down a few days, the list stays there; opened again, it is at the answer's boat.
    func testKeepsTheRidersPlaceUntilItCloses() throws {
        let app = try launch("17:12:00")
        let time = answerTime(app)
        openTimetable(app)
        let list = timetable(app)
        let row = row(app, time)
        for _ in 0..<4 { list.swipeUp(velocity: .fast) }
        XCTAssertFalse(isInView(row, list), "scrolled away from the answer's boat")
        attach(app, "timetable-2-scrolled")
        // Nothing pulls it back: a second look a moment later.
        RunLoop.current.run(until: Date().addingTimeInterval(2))
        XCTAssertFalse(isInView(row, list), "still where the rider left it")

        app.buttons["Done"].tap()
        XCTAssertTrue(app.buttons["Done"].waitForNonExistence(timeout: 5), "the sheet has closed")
        openTimetable(app)
        XCTAssertTrue(waitUntil { self.isInView(row, list) }, "the answer's boat is in view again")
    }

    // MARK: - Helpers

    private func timetable(_ app: XCUIApplication) -> XCUIElement {
        let list = app.descendants(matching: .any)["timetable-list"].firstMatch
        XCTAssertTrue(list.waitForExistence(timeout: 10), "the timetable list")
        return list
    }

    private func openTimetable(_ app: XCUIApplication) {
        app.buttons["full-timetable"].tap()
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 5), "the timetable sheet")
    }

    /// The answer's boat: the panel says `… for the 6:05 PM ferry.`
    private func answerTime(_ app: XCUIApplication) -> String {
        let panel = app.descendants(matching: .any)
            .matching(NSPredicate(format: "label BEGINSWITH 'Leave ' AND label CONTAINS ' ferry.'")).firstMatch
        XCTAssertTrue(panel.waitForExistence(timeout: 10), "the answer")
        let label = panel.label
        guard let range = label.range(of: #"for the [0-9:]+ [AP]M ferry"#, options: .regularExpression) else {
            XCTFail("no boat in \(label)")
            return ""
        }
        return String(label[range].dropFirst("for the ".count).dropLast(" ferry".count))
    }

    /// The timetable's row for that boat.
    private func row(_ app: XCUIApplication, _ time: String) -> XCUIElement {
        // Today's row: the first in the list with that time (each day has a 6:05).
        let first = app.buttons.matching(
            NSPredicate(format: "identifier BEGINSWITH 'timetable-row-' AND label BEGINSWITH %@", "\(time) ferry")
        ).firstMatch
        XCTAssertTrue(first.waitForExistence(timeout: 10), "the \(time) row")
        // Then by its sailing, so a later day's row never stands in for it.
        return app.buttons[first.identifier]
    }

    private func isInView(_ row: XCUIElement, _ list: XCUIElement) -> Bool {
        guard row.exists, !row.frame.isEmpty else { return false }
        return list.frame.contains(CGPoint(x: row.frame.midX, y: row.frame.midY))
    }

    private func waitUntil(_ condition: @escaping () -> Bool) -> Bool {
        let deadline = Date().addingTimeInterval(5)
        while Date() < deadline {
            if condition() { return true }
            RunLoop.current.run(until: Date().addingTimeInterval(0.2))
        }
        return condition()
    }
}
