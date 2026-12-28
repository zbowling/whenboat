import XCTest

/// On an iPhone Duo open and upright, the first line is beside the
/// clock, not under it (docs/platforms/apple.md "The strip beside the clock").
@MainActor
final class TopBandUITests: XCTestCase {
    /// The status area's height and width there.
    private let strip: CGFloat = 82
    private let clock: CGFloat = 144

    func testTheTopLineIsBesideTheClock() throws {
        let (app, window) = try open(["-WBDemo", "YES"])
        try beside(app.staticTexts["WhenBoat"].firstMatch, window)
        try beside(app.staticTexts["Timetable"].firstMatch, window)
    }

    func testTheFirstRunIsBesideTheClock() throws {
        for stage in ["ask", "fallback"] {
            let (app, window) = try open(["-WBDemo", "YES", "-WBDemoFresh", "YES"], setup: stage)
            try beside(app.staticTexts["WhenBoat"].firstMatch, window)
        }
    }

    /// The list scrolls under the name, never behind the clock.
    func testTheFirstRunScrollsBelowTheClock() throws {
        let size = ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]
        let (app, window) = try open(["-WBDemo", "YES", "-WBDemoFresh", "YES"] + size, setup: "fallback")
        let title = app.staticTexts["Where do you catch the boat?"].firstMatch
        XCTAssertTrue(title.waitForExistence(timeout: 5))
        let start = title.frame.minY
        let from = window.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7))
        from.press(forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: 0, dy: -200)), withVelocity: .slow, thenHoldForDuration: 0.3)
        XCTAssertLessThan(title.frame.minY, start, "the list scrolls")
        try beside(app.staticTexts["WhenBoat"].firstMatch, window)
    }

    /// The map has buttons only with positions to show, so this needs a live feed, as `LiveBoatsTests` does.
    func testTheMapButtonsAreBesideTheClockAndTakeATap() throws {
        guard ProcessInfo.processInfo.environment["WB_LIVE"] == "1" else { throw XCTSkip("needs a live feed") }
        let (app, window) = try open(["-WBOpen", "live"])
        let flat = app.buttons["2D"].firstMatch
        XCTAssertTrue(flat.waitForExistence(timeout: 20))
        try beside(flat, window)
        flat.tap()
        XCTAssertTrue(flat.wait(for: \.isSelected, toEqual: true, timeout: 5), "a button in the strip takes a tap")
        try beside(flat, window)
    }

    private func open(_ extra: [String], setup: String = "done") throws -> (XCUIApplication, XCUIElement) {
        let app = XCUIApplication()
        app.launchArguments = ["-WBSetup", setup] + extra
        app.launch()
        let window = app.windows.firstMatch
        XCTAssertTrue(window.waitForExistence(timeout: 10))
        sleep(2)
        let size = window.frame.size
        try XCTSkipUnless((640..<700).contains(size.width) && size.height > 900, "an iPhone Duo open and upright only")
        return (app, window)
    }

    private func beside(_ element: XCUIElement, _ window: XCUIElement) throws {
        XCTAssertTrue(element.waitForExistence(timeout: 5))
        let frame = element.frame
        XCTAssertFalse(frame.isEmpty, "\(element)")
        XCTAssertGreaterThanOrEqual(frame.minY, window.frame.minY, "\(element)")
        XCTAssertGreaterThanOrEqual(frame.minX, window.frame.minX, "\(element)")
        XCTAssertLessThanOrEqual(frame.maxY, window.frame.minY + strip + 1, "\(element)")
        XCTAssertLessThanOrEqual(frame.maxX, window.frame.maxX - clock, "\(element)")
    }
}
