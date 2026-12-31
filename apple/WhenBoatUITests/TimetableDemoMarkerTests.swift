import XCTest

/// Synthetic data always shows a visible Demo marker (AGENTS.md invariant 6):
/// the timetable says `Demo timetable` under its subtitle, as Android's does,
/// from the footnote's source of truth (`schedule.synthetic`). The real
/// bundled timetable has none.
@MainActor
final class TimetableDemoMarkerTests: XCTestCase {
    override func setUp() async throws { continueAfterFailure = false }

    private func openTimetable(_ extra: [String]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = extra + ["-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBClock", "h12", "-WBOpen", "timetable"]
        app.launch()
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 10), "the timetable sheet")
        return app
    }

    func testTheDemoTimetableSaysSo() throws {
        let app = openTimetable(["-WBDemo", "YES", "-WBDemoFresh", "YES"])
        let subtitle = app.staticTexts["San Francisco → Alameda Seaplane"]
        XCTAssertTrue(subtitle.waitForExistence(timeout: 5), "the subtitle")
        let marker = app.staticTexts["timetable-demo-marker"]
        XCTAssertTrue(marker.exists, "the Demo marker in the timetable")
        XCTAssertEqual(marker.label, "Demo timetable")
        XCTAssertGreaterThanOrEqual(marker.frame.minY, subtitle.frame.maxY, "under the subtitle")
        XCTAssertLessThan(marker.frame.minY - subtitle.frame.maxY, 12, "right under it")
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "timetable-demo"
        shot.lifetime = .keepAlways
        add(shot)
    }

    func testTheRealTimetableHasNoMarker() throws {
        let app = openTimetable([])
        XCTAssertTrue(app.staticTexts["Timetable"].exists)
        XCTAssertFalse(app.staticTexts["timetable-demo-marker"].exists, "real data: no Demo marker")
    }
}
