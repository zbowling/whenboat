import XCTest

/// On an iPhone Duo open and upright, each tab's first line is beside the
/// clock, not under it (docs/platforms/apple.md "The strip beside the clock").
@MainActor
final class TopBandUITests: XCTestCase {
    /// The status area's height and width there.
    private let strip: CGFloat = 82
    private let clock: CGFloat = 144

    func testTheTopLineIsBesideTheClock() throws {
        for (tab, name) in [("next", "next-boat"), ("live", "live-boats"), ("settings", "settings")] {
            let app = XCUIApplication()
            app.launchArguments = ["-WBDemo", "YES", "-WBSetup", "done", "-WBOpen", tab]
            app.launch()
            let window = app.windows.firstMatch
            XCTAssertTrue(window.waitForExistence(timeout: 10))
            sleep(3)
            keep("top-band-\(name)")
            let size = window.frame.size
            try XCTSkipUnless((640..<700).contains(size.width) && size.height > 900, "an iPhone Duo open and upright only")
            switch tab {
            case "next":
                try beside(app.staticTexts["WhenBoat"].firstMatch, window)
                try beside(app.staticTexts["Timetable"].firstMatch, window)
            case "live":
                try beside(app.buttons["2D"].firstMatch, window)
                app.buttons["2D"].firstMatch.tap()
                XCTAssertTrue(app.buttons["2D"].firstMatch.isSelected, "a button in the strip takes a tap")
            default: break
            }
        }
    }

    private func beside(_ element: XCUIElement, _ window: XCUIElement) throws {
        XCTAssertTrue(element.waitForExistence(timeout: 5))
        XCTAssertLessThanOrEqual(element.frame.maxY, strip + 1, "\(element)")
        XCTAssertLessThanOrEqual(element.frame.maxX, window.frame.maxX - clock, "\(element)")
    }

    private func keep(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
