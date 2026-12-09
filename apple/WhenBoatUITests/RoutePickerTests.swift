import XCTest

/// The picker on a stop (commute-model.md "The one-tap override"): one tap
/// picks and closes, and To follows From. Demo mode at a fixed instant,
/// where the screen shows San Francisco → Alameda Seaplane and Harbor Bay
/// goes only to San Francisco, as every Golden Gate Ferry terminal does.
/// A From that doesn't serve the current To never leaves a pair nobody runs
/// on screen: the trip chooser fills in a destination that From serves, and
/// `Going to` lists only those.
///
///   xcodebuild test -project WhenBoat.xcodeproj -scheme WhenBoatUITests \
///     -destination 'platform=iOS Simulator,name=iPhone 17' -only-testing:WhenBoatUITests/RoutePickerTests
@MainActor
final class RoutePickerTests: XCTestCase {
    override func setUp() async throws { continueAfterFailure = false }

    private func launch() -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = [
            "-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBClock", "h12", "-WBTrackStill", "YES",
            "-WBOpen", "route",
        ]
        app.launch()
        XCTAssertTrue(app.navigationBars["Leaving from"].waitForExistence(timeout: 15))
        return app
    }

    /// A stop on the main screen showing `name`.
    private func shows(_ app: XCUIApplication, _ id: String, _ name: String) -> Bool {
        let match = app.buttons.matching(identifier: id).matching(NSPredicate(format: "label CONTAINS %@", name)).firstMatch
        return match.waitForExistence(timeout: 8)
    }

    private func pick(_ app: XCUIApplication, _ id: String) {
        let row = app.buttons["pick-\(id)"]
        for _ in 0..<4 where !(row.exists && row.isHittable) { app.swipeUp() }
        XCTAssertTrue(row.exists && row.isHittable, "row \(id)")
        row.tap()
    }

    private func attach(_ app: XCUIApplication, _ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }

    /// From a terminal with one destination: To becomes it, and the board is that route.
    func testAFromWithOneDestinationSelectsIt() throws {
        let app = launch()
        XCTAssertTrue(app.buttons["pick-sf-ferry-building"].isSelected, "the terminal on screen is marked")
        // No pick is live: `Closest to me` is selected, with why it can't find you as its value.
        let closest = app.buttons["pick-closest"]
        XCTAssertTrue(closest.isSelected, "automatic is on")
        XCTAssertEqual(closest.label, "Closest to me")
        XCTAssertEqual(closest.value as? String, "Location is off")
        attach(app, "route-picker-leaving-from")
        pick(app, "harbor-bay")
        XCTAssertTrue(app.navigationBars["Leaving from"].waitForNonExistence(timeout: 5), "one tap picks and closes")
        XCTAssertTrue(shows(app, "route-from", "Harbor Bay Ferry Terminal"))
        XCTAssertTrue(shows(app, "route-to", "San Francisco Ferry Building"), "To follows to the only destination")
        // Harbor Bay → San Francisco at 4:48 PM on the demo Monday: its three boats left this morning.
        let answer = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", "No more boats today")).firstMatch
        XCTAssertTrue(answer.waitForExistence(timeout: 10))
        XCTAssertFalse(app.staticTexts["No boats today"].exists)
        attach(app, "route-picker-one-destination-board")
    }

    /// `Near you` (commute-model.md "Near you: the picker's closest
    /// terminals"): at Alameda City Hall (a public landmark, an injected
    /// `Demo location` on the bundled timetable and travel table), the
    /// four Alameda terminals, the quickest to reach first, under `Closest to
    /// me`, which reads `Not found yet` between them. `All terminals` still
    /// lists every terminal, those four included, in the catalog's order.
    func testNearYouListsTheClosestTerminalsFirst() throws {
        let app = XCUIApplication()
        app.launchArguments = [
            "-WBFixedNow", "2026-12-07T16:40:00-08:00", "-WBClock", "h12", "-WBTrackStill", "YES", "-WBSetup", "ask",
            "-WBFixedLocation", "37765200,-122242800,15",
        ]
        app.launch()
        let ask = app.buttons["setup-use-location"]
        XCTAssertTrue(ask.waitForExistence(timeout: 15), "the first-run ask")
        ask.tap()
        let from = app.buttons["route-from"]
        XCTAssertTrue(from.waitForExistence(timeout: 30), "the main screen once the terminal is found")
        from.tap()
        XCTAssertTrue(app.navigationBars["Leaving from"].waitForExistence(timeout: 5))
        let closest = app.buttons["pick-closest"]
        XCTAssertEqual(closest.value as? String, "Not found yet", "between terminals")
        XCTAssertTrue(app.staticTexts["Near you"].exists)
        let rows = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'pick-'")).allElementsBoundByIndex.map(\.identifier)
        XCTAssertEqual(
            Array(rows.prefix(5)),
            ["pick-closest", "pick-alameda-bohol-circle", "pick-alameda-seaplane", "pick-main-street-alameda", "pick-harbor-bay"],
            "Closest to me, then Near you, quickest first")
        XCTAssertEqual(
            Array(rows.dropFirst(5).prefix(2)), ["pick-alameda-bohol-circle", "pick-alameda-seaplane"],
            "All terminals lists every terminal again, in the catalog's order")
        attach(app, "route-picker-near-you")
    }

    /// From a terminal with several destinations, none of them the current
    /// To: To becomes one that From serves, and `Going to` offers only those.
    func testAFromWithSeveralDestinationsKeepsARealPair() throws {
        let app = launch()
        pick(app, "oakland")
        XCTAssertTrue(shows(app, "route-from", "Oakland Ferry Terminal"))
        XCTAssertFalse(shows(app, "route-to", "Alameda Seaplane"), "Oakland doesn't go to Alameda Seaplane")
        attach(app, "route-picker-several")
        app.buttons["route-to"].tap()
        XCTAssertTrue(app.navigationBars["Going to"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["pick-main-street-alameda"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["pick-alameda-seaplane"].exists, "only where Oakland's boats go")
        XCTAssertFalse(app.buttons["pick-closest"].exists, "Closest to me is for where you leave from")
        attach(app, "route-picker-going-to")
        pick(app, "main-street-alameda")
        XCTAssertTrue(shows(app, "route-to", "Main Street Alameda Ferry Terminal"))
        // A pick is live now: `Closest to me` is no longer the selected row.
        app.buttons["route-from"].tap()
        XCTAssertTrue(app.navigationBars["Leaving from"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["pick-closest"].isSelected, "the rider's pick is on")
    }
}
