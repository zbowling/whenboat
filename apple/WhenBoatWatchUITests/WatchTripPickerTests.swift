import XCTest

/// The watch's own trip choice (docs/platforms/apple.md "The watch's own
/// choice"): the swap button (the top-leading corner) reverses the trip, with
/// no caption, and swapping back follows the phone again; the route
/// opens the picker (`Use iPhone's trip`, `Your trips`, `Leaving from`), with
/// one checkmark at most, a FROM opens `Going to` with only the terminals it
/// serves (short names), one tap picks and closes, and `Use iPhone's trip`
/// goes back to the phone's trip. Demo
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

    private func waitForRoute(_ app: XCUIApplication, _ label: String) -> Bool {
        app.buttons.matching(NSPredicate(format: "label == %@", label)).firstMatch.waitForExistence(timeout: 5)
    }

    /// Drags with no fling, so a short list never passes a row.
    private func reveal(_ app: XCUIApplication, _ element: XCUIElement) {
        let (low, high) = (CGVector(dx: 0.5, dy: 0.75), CGVector(dx: 0.5, dy: 0.4))
        for _ in 0..<8 where !(element.exists && element.isHittable) {
            app.coordinate(withNormalizedOffset: low)
                .press(
                    forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: high), withVelocity: .slow, thenHoldForDuration: 0.3
                )
        }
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
        // The toolbar slot reports the button twice (its item and the button): either taps it.
        let swap = app.buttons["watch-swap"].firstMatch
        swap.tap()
        XCTAssertTrue(waitForRoute(app, "From Alameda Seaplane to San Francisco"))
        shoot(app, "2-swapped")
        // Swapped back: the phone's own trip, so no choice.
        swap.tap()
        XCTAssertTrue(waitForRoute(app, "From San Francisco to Alameda Seaplane"))
        swap.tap()
        XCTAssertTrue(waitForRoute(app, "From Alameda Seaplane to San Francisco"))

        // The picker: the phone's trip first, then the usual trips, then every FROM.
        app.buttons["watch-route"].tap()
        let usePhone = app.buttons["watch-use-phone"]
        XCTAssertTrue(usePhone.waitForExistence(timeout: 5))
        let mine = app.buttons["watch-trip-alameda-seaplane-sf-ferry-building"]
        XCTAssertTrue(mine.exists)
        XCTAssertTrue(app.buttons["watch-trip-sf-ferry-building-alameda-seaplane"].exists)
        // One checkmark: the watch's choice, not `Use iPhone's trip`.
        XCTAssertTrue(mine.isSelected)
        XCTAssertFalse(usePhone.isSelected)
        shoot(app, "3-picker")
        // `Leaving from` rows only open the next list: never checked.
        let seaplane = app.buttons["watch-from-alameda-seaplane"]
        reveal(app, seaplane)
        XCTAssertFalse(seaplane.isSelected)
        let oakland = app.buttons["watch-from-oakland"]
        reveal(app, oakland)
        XCTAssertEqual(oakland.label, "Oakland")
        shoot(app, "4-from-list")

        // Going to: only where Oakland's boats go.
        oakland.tap()
        let mainStreet = app.buttons["watch-to-main-street-alameda"]
        XCTAssertTrue(mainStreet.waitForExistence(timeout: 5))
        XCTAssertEqual(mainStreet.label, "Main Street Alameda")
        XCTAssertTrue(app.buttons["watch-to-sf-ferry-building"].exists)
        XCTAssertFalse(app.buttons["watch-to-harbor-bay"].exists)
        XCTAssertFalse(app.buttons["watch-to-alameda-seaplane"].exists)
        shoot(app, "5-to-list")
        mainStreet.tap()
        XCTAssertTrue(waitForRoute(app, "From Oakland to Main Street Alameda"))
        shoot(app, "6-chosen")

        // Use iPhone's trip: back to the phone's.
        app.buttons["watch-route"].tap()
        XCTAssertTrue(usePhone.waitForExistence(timeout: 5))
        usePhone.tap()
        XCTAssertTrue(waitForRoute(app, "From San Francisco to Alameda Seaplane"))
        shoot(app, "7-iphone-trip")
        // Picking the phone's own trip under `Your trips` is no choice either.
        app.buttons["watch-route"].tap()
        XCTAssertTrue(usePhone.waitForExistence(timeout: 5))
        XCTAssertTrue(usePhone.isSelected)
        app.buttons["watch-trip-sf-ferry-building-alameda-seaplane"].tap()
        XCTAssertTrue(waitForRoute(app, "From San Francisco to Alameda Seaplane"))
    }

    /// The largest accessibility text size: the route, the swap and the picker
    /// still fit and scroll, and the answer's number is on the first screen.
    func testLargestText() throws {
        let app = launch(["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
        XCTAssertTrue(app.buttons["watch-swap"].firstMatch.isHittable)
        shoot(app, "8-ax-main")
        // The answer starts on the first screen, under the route (not below the fold).
        let window = app.windows.firstMatch.frame
        let route = app.buttons["watch-route"].frame
        XCTAssertLessThan(route.maxY, window.maxY - 40, "the route leaves room for the answer")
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
