import XCTest

/// Directions to the dock in Woodstock (docs/design/directions.md), demo
/// mode at 5:04 PM on Tue 2026-12-08, Towards Oakland (from the Alameda
/// dock). As WhenBoat's (`DirectionsTests`): `-WBMapApps` stands in for the
/// installed map apps and a tap only notes its link, so no real app opens.
/// The dock route is one element; the button is its own, after it.
@MainActor
final class WoodstockDirectionsTests: XCTestCase {
    /// About 1 km south of the demo Alameda dock (DemoTravel.waterShuttleLocation).
    static let demoLocation = "37782000,-122288900,10"

    override func setUp() async throws { continueAfterFailure = false }

    private func launch(_ extra: [String]) -> XCUIApplication {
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
        guard let lang = ProcessInfo.processInfo.environment["WB_SHOT_LANG"] else { throw XCTSkip("screenshots only") }
        let words = ["-AppleLanguages", "(\(lang))", "-AppleLocale", lang == "en" ? "en_US" : lang.replacingOccurrences(of: "-", with: "_")]
        var app = launch(["-WBMapApps", "googleMaps"] + words)
        let button = inView(app, directions(app))
        attach(app, "after-from")
        button.tap()
        sleep(1)
        attach(app, "sheet")
        app.terminate()
        app = launch(["-WBFixedLocation", Self.demoLocation, "-WBMapApps", "googleMaps"] + words)
        _ = inView(app, directions(app))
        attach(app, "you-line")
        app.terminate()
        app = launch(["-WBMapApps", "googleMaps", "-WBOpen", "settings"] + words)
        let row = app.descendants(matching: .any)["timing-directions"]
        XCTAssertTrue(app.descendants(matching: .any)["timing-buffer"].waitForExistence(timeout: 10))
        for _ in 0..<12 where !(row.exists && row.isHittable) { app.swipeUp() }
        attach(app, "settings")
    }

    /// At accessibility sizes the route follows the panel: scrolled up until the button is in the upper part of the screen.
    private func inView(_ app: XCUIApplication, _ button: XCUIElement) -> XCUIElement {
        for _ in 0..<4 where button.frame.maxY > app.frame.height * 0.7 { app.swipeUp() }
        return button
    }

    private func directions(_ app: XCUIApplication) -> XCUIElement {
        let b = app.buttons["directions"]
        if !b.waitForExistence(timeout: 10) {
            add(XCTAttachment(string: app.debugDescription))
            XCTFail("no directions button")
        }
        return b
    }

    private func choice(_ app: XCUIApplication, _ name: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label == %@ AND identifier != 'directions'", name)).firstMatch
    }

    private func opened(_ app: XCUIApplication, _ count: Int, _ prefix: String) {
        let marker = app.descendants(matching: .any)["directions-opened"]
        let want = "\(count): \(prefix)"
        let done = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label BEGINSWITH %@", want), object: marker)
        if XCTWaiter.wait(for: [done], timeout: 5) != .completed { XCTFail("opened \(marker.label), not \(want)") }
    }

    private func attach(_ app: XCUIApplication, _ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
