import XCTest

/// The full timetable beside the answer (iPad's two columns, as the Mac
/// window): its own scroll area that opens on the answer's boat, keeps the
/// rider's place once they scroll, and finds the answer's boat again when the
/// trip changes (`TimetableCentering`). Demo mode at a fixed instant (the
/// clock doesn't move, so the tick rule is pinned by `TimetableCenteringTests`).
/// Screenshots: apple/scripts/timetable-screenshots.sh, light and dark.
@MainActor
final class TimetableScrollTests: XCTestCase {
    override func setUp() async throws {
        continueAfterFailure = false
        guard UIDevice.current.userInterfaceIdiom == .pad else { throw XCTSkip("The side timetable is iPad's (and the Mac's)") }
    }

    private func launch(_ time: String) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T\(time)-08:00", "-WBTrackStill", "YES"]
        app.launch()
        return app
    }

    /// 5:12 PM: the 5:20 is still in port (`past leave time`) above the 6:05,
    /// the answer's boat. The list opens with the 6:05 in view and the 5:20 a
    /// scroll away at most; the page itself doesn't grow (the list is as
    /// tall as the window, below its heading).
    func testOpensOnTheAnswersBoat() throws {
        let app = launch("17:12:00")
        let list = timetable(app)
        XCTAssertLessThanOrEqual(list.frame.maxY, app.windows.firstMatch.frame.maxY + 1, "the list ends at the window")
        let row = answerRow(app)
        XCTAssertTrue(isInView(row, list), "the answer's boat is in view")
        attach(app, "timetable-1-open")
    }

    /// Scrolled down a few days, the list stays there; switching direction
    /// brings the new trip's answer into view.
    func testKeepsTheRidersPlaceUntilTheTripChanges() throws {
        let app = launch("17:12:00")
        let list = timetable(app)
        let row = answerRow(app)
        for _ in 0..<4 { list.swipeUp(velocity: .fast) }
        XCTAssertFalse(isInView(row, list), "scrolled away from the answer's boat")
        attach(app, "timetable-2-scrolled")
        // Nothing pulls it back: a second look a moment later.
        RunLoop.current.run(until: Date().addingTimeInterval(2))
        XCTAssertFalse(isInView(row, list), "still where the rider left it")

        let before = panel(app).label
        app.buttons["Switch direction"].firstMatch.tap()
        XCTAssertTrue(waitUntil { self.panel(app).label != before }, "the answer for the other way")
        let flipped = answerRow(app)
        XCTAssertTrue(waitUntil { self.isInView(flipped, list) }, "the new trip's answer is in view")
        attach(app, "timetable-3-switched")
    }

    /// The column is one region named `Timetable`, its heading first.
    func testTheColumnIsALabelledRegion() throws {
        let app = launch("16:48:00")
        _ = timetable(app)
        let region = app.otherElements["Timetable"].firstMatch
        XCTAssertTrue(region.exists, "a region named Timetable")
        XCTAssertTrue(region.staticTexts["Timetable"].exists, "its heading inside it")
    }

    // MARK: - Helpers

    private func timetable(_ app: XCUIApplication) -> XCUIElement {
        let list = app.descendants(matching: .any)["timetable-list"].firstMatch
        XCTAssertTrue(list.waitForExistence(timeout: 10), "the timetable list")
        return list
    }

    /// The timetable's row for the answer's boat: the panel says `… for the 6:05 PM ferry.`
    private func panel(_ app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Leave ' AND label CONTAINS ' ferry.'")).firstMatch
    }

    private func answerRow(_ app: XCUIApplication) -> XCUIElement {
        let panel = panel(app)
        XCTAssertTrue(panel.waitForExistence(timeout: 10), "the answer")
        let label = panel.label
        guard let range = label.range(of: #"for the [0-9:]+ [AP]M ferry"#, options: .regularExpression) else {
            XCTFail("no boat in \(label)")
            return panel
        }
        let time = label[range].dropFirst("for the ".count).dropLast(" ferry".count)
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

    /// `TEST_RUNNER_WB_SHOT_SUFFIX` (e.g. `-dark`) names a second run's screenshots.
    private func attach(_ app: XCUIApplication, _ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name + (ProcessInfo.processInfo.environment["WB_SHOT_SUFFIX"] ?? "")
        shot.lifetime = .keepAlways
        add(shot)
    }
}
