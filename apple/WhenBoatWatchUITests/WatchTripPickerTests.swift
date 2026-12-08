import XCTest

/// The watch's own trip choice (docs/platforms/apple.md "The watch's own
/// choice"): the swap button reverses the trip and shows `YOUR CHOICE`; the
/// route opens the picker (`Use iPhone's trip`, `Your trips`, `Leaving from`),
/// a FROM opens `Going to` with only the terminals it serves, one tap picks
/// and closes, and `Use iPhone's trip` goes back to the phone's trip. Demo
/// mode at the screenshot instant, where the phone's trip is San Francisco →
/// Alameda Seaplane. `TEST_RUNNER_WB_SHOT_DIR` also writes each screen there.
///
///   apple/scripts/watch-picker-screenshots.sh   # on a new watch simulator, then deletes it
@MainActor
final class WatchTripPickerTests: XCTestCase {
    override func setUp() async throws { continueAfterFailure = false }

    private func launch(_ extra: [String] = []) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-WBDemo", "YES", "-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBClock", "h12"] + extra
        app.launch()
        XCTAssertTrue(app.buttons["watch-route"].waitForExistence(timeout: 20), "the main screen")
        return app
    }

    private func route(_ app: XCUIApplication) -> String { app.buttons["watch-route"].label }

    private func reveal(_ app: XCUIApplication, _ element: XCUIElement) {
        for _ in 0..<8 where !(element.exists && element.isHittable) { app.swipeUp() }
        XCTAssertTrue(element.exists && element.isHittable, element.debugDescription)
    }

    private func shoot(_ app: XCUIApplication, _ name: String) {
        let shot = app.screenshot()
        let attachment = XCTAttachment(screenshot: shot)
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        if let dir = ProcessInfo.processInfo.environment["WB_SHOT_DIR"], !dir.isEmpty {
            try? shot.pngRepresentation.write(to: URL(fileURLWithPath: dir).appendingPathComponent("\(name).png"))
        }
    }

    func testSwapAndPickOnTheWatch() throws {
        let app = launch()
        XCTAssertEqual(route(app), "From San Francisco to Alameda Seaplane")
        shoot(app, "1-main")

        // The swap: the way back, as the watch's own choice.
        app.buttons["watch-swap"].tap()
        XCTAssertTrue(
            app.buttons.matching(NSPredicate(format: "label == %@", "Your choice. From Alameda Seaplane to San Francisco")).firstMatch
                .waitForExistence(timeout: 5))
        shoot(app, "2-swapped")

        // The picker: the phone's trip first, then the usual trips, then every FROM.
        app.buttons["watch-route"].tap()
        let usePhone = app.buttons["watch-use-phone"]
        XCTAssertTrue(usePhone.waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["watch-trip-alameda-seaplane-sf-ferry-building"].exists)
        XCTAssertTrue(app.buttons["watch-trip-sf-ferry-building-alameda-seaplane"].exists)
        shoot(app, "3-picker")
        let oakland = app.buttons["watch-from-oakland"]
        reveal(app, oakland)
        shoot(app, "4-from-list")

        // Going to: only where Oakland's boats go.
        oakland.tap()
        let mainStreet = app.buttons["watch-to-main-street-alameda"]
        XCTAssertTrue(mainStreet.waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["watch-to-sf-ferry-building"].exists)
        XCTAssertFalse(app.buttons["watch-to-harbor-bay"].exists)
        XCTAssertFalse(app.buttons["watch-to-alameda-seaplane"].exists)
        shoot(app, "5-to-list")
        mainStreet.tap()
        XCTAssertTrue(
            app.buttons.matching(NSPredicate(format: "label == %@", "Your choice. From Oakland to Main Street Alameda")).firstMatch
                .waitForExistence(timeout: 5))
        shoot(app, "6-chosen")

        // Use iPhone's trip: back to the phone's, without the caption.
        app.buttons["watch-route"].tap()
        XCTAssertTrue(usePhone.waitForExistence(timeout: 5))
        usePhone.tap()
        XCTAssertTrue(
            app.buttons.matching(NSPredicate(format: "label == %@", "From San Francisco to Alameda Seaplane")).firstMatch
                .waitForExistence(timeout: 5))
        shoot(app, "7-iphone-trip")
    }

    /// The largest accessibility text size: the route, the swap and the picker still fit and scroll.
    func testLargestText() throws {
        let app = launch(["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
        XCTAssertTrue(app.buttons["watch-swap"].isHittable)
        shoot(app, "8-ax-main")
        app.buttons["watch-route"].tap()
        XCTAssertTrue(app.buttons["watch-use-phone"].waitForExistence(timeout: 5))
        shoot(app, "9-ax-picker")
        let oakland = app.buttons["watch-from-oakland"]
        reveal(app, oakland)
        oakland.tap()
        XCTAssertTrue(app.buttons["watch-to-main-street-alameda"].waitForExistence(timeout: 5))
        shoot(app, "10-ax-to-list")
    }
}
