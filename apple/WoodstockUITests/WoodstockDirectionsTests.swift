import XCTest

/// Directions to the dock in Woodstock (docs/design/directions.md), demo
/// mode at 5:04 PM on Tue 2026-12-08, Towards Oakland (from the Alameda
/// dock). As WhenBoat's (`DirectionsTests`): `-WBMapApps` stands in for the
/// installed map apps and a tap only notes its link, so no real app opens.
/// The dock route is one element; the button is its own, after it.
@MainActor
final class WoodstockDirectionsTests: XCTestCase, DirectionsTestSupport {
    /// About 1 km south of the demo Alameda dock (DemoTravel.waterShuttleLocation).
    static let demoLocation = "37782000,-122288900,10"

    override func setUp() async throws { continueAfterFailure = false }

    func launch(_ extra: [String]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments =
            ["-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-08T17:04:00-08:00", "-WBClock", "h12"] + extra
        app.launch()
        return app
    }

    /// Location off: after the FROM dock's name; with Google Maps the first
    /// tap asks, Apple Maps opens the demo dock's point and is remembered;
    /// Settings shows `Directions open in`.
    func testAfterTheDockNameAsksThenRemembers() throws {
        let app = launch(["-WBMapApps", "googleMaps"])
        let button = directions(app)
        XCTAssertEqual(button.label, "Directions to Alameda Bohol Circle Dock")
        let route = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'From '")).firstMatch
        XCTAssertTrue(route.exists)
        XCTAssertLessThan(button.frame.midY, route.frame.midY, "on FROM's line, the upper half of the route")
        attach(app, "after-dock")
        button.tap()
        XCTAssertTrue(app.staticTexts["Open directions in"].waitForExistence(timeout: 5))
        XCTAssertTrue(choice(app, "Google Maps").exists)
        XCTAssertFalse(choice(app, "Waze").exists)
        attach(app, "sheet")
        choice(app, "Apple Maps").tap()
        opened(app, 1, "appleMaps walking 37.791500,-122.288900")
        button.tap()
        XCTAssertFalse(app.staticTexts["Open directions in"].waitForExistence(timeout: 1), "remembered")
        opened(app, 2, "appleMaps walking")
        app.buttons["Settings"].firstMatch.tap()
        let row = app.descendants(matching: .any)["timing-directions"]
        for _ in 0..<10 where !(row.exists && row.isHittable) { app.swipeUp() }
        XCTAssertTrue(row.exists, "Directions open in")
        attach(app, "settings-row")
    }

    /// Location on: the button ends the You line, above the dock names; the
    /// other direction's button goes to the Oakland dock.
    func testOnTheYouLineAndTheOtherWay() throws {
        let app = launch(["-WBFixedLocation", Self.demoLocation, "-WBMapApps", "none"])
        let button = directions(app)
        let to = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'to Jack London Square'")).firstMatch
        XCTAssertTrue(to.exists)
        XCTAssertLessThan(button.frame.midY, to.frame.minY + 30, "on the You line, at the route's top")
        attach(app, "you-line")
        button.tap()
        opened(app, 1, "appleMaps walking")
        app.segmentedControls["direction"].buttons["Towards Alameda"].tap()
        let other = app.buttons.matching(NSPredicate(format: "label == 'Directions to Jack London Square Water Shuttle Dock'")).firstMatch
        XCTAssertTrue(other.waitForExistence(timeout: 5))
    }

    /// Screenshots of directions (apple/scripts/directions-acceptance.sh
    /// sets the appearance and text size on the simulator): in the language
    /// `TEST_RUNNER_WB_SHOT_LANG` names, the button after FROM, the sheet, on
    /// the You line, and the Settings row. Skipped without it.
    func testScreenshots() throws {
        try directionsScreenshots()
    }
}
