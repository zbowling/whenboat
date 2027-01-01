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
final class RoutePickerTests: XCTestCase, UITestSupport {
    override func setUp() async throws { continueAfterFailure = false }

    private static let demo = [
        "-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBClock", "h12", "-WBTrackStill", "YES",
    ]

    private func launch() -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = Self.demo + ["-WBOpen", "route"]
        app.launch()
        XCTAssertTrue(app.navigationBars["Change your trip"].waitForExistence(timeout: 15))
        return app
    }

    /// A stop on the main screen showing `name`.
    private func shows(_ app: XCUIApplication, _ id: String, _ name: String) -> Bool {
        let match = app.buttons.matching(identifier: id).matching(NSPredicate(format: "label CONTAINS %@", name)).firstMatch
        return match.waitForExistence(timeout: 8)
    }

    /// The row with this accessibility identifier, scrolled to.
    private func scrolled(_ app: XCUIApplication, _ identifier: String) -> XCUIElement {
        let row = app.buttons[identifier]
        for _ in 0..<4 where !(row.exists && row.isHittable) { app.swipeUp() }
        XCTAssertTrue(row.exists && row.isHittable, "row \(identifier)")
        return row
    }

    private func pick(_ app: XCUIApplication, _ id: String) { scrolled(app, "pick-\(id)").tap() }

    /// A link to a terminal that has closed, or to a pair with no boats, keeps the trip on screen and opens nothing.
    func testALinkToAPairNobodyRunsChangesNothing() {
        for link in [
            "board?from=gone&to=sf-ferry-building", "board?from=harbor-bay&to=alameda-seaplane",
            "sailing/x?from=gone&to=sf-ferry-building", "remind/x?from=sf-ferry-building&to=gone",
        ] {
            let app = XCUIApplication()
            app.launchArguments = Self.demo + ["-WBOpenURL", "whenboat://\(link)"]
            app.launch()
            XCTAssertTrue(shows(app, "route-from", "San Francisco"), link)
            XCTAssertTrue(shows(app, "route-to", "Alameda Seaplane"), link)
            XCTAssertFalse(app.buttons["Done"].waitForExistence(timeout: 2), "no sheet: \(link)")
        }
    }

    /// From a terminal with one destination: To becomes it, and the board is that route.
    func testAFromWithOneDestinationSelectsIt() throws {
        let app = launch()
        // No pick is live: `Closest to me` is the one selected row (the terminal on screen keeps its checkmark,
        // but assistive tech hears "selected" once), with why it can't find you as its value.
        XCTAssertFalse(app.buttons["pick-sf-ferry-building"].isSelected, "selected is said once")
        let closest = app.buttons["pick-closest"]
        XCTAssertTrue(closest.isSelected, "automatic is on")
        XCTAssertEqual(closest.label, "Closest to me")
        XCTAssertEqual(closest.value as? String, "Location is off")
        attach(app, "route-picker-leaving-from")
        pick(app, "harbor-bay")
        XCTAssertTrue(app.navigationBars["Change your trip"].waitForNonExistence(timeout: 5), "one tap picks and closes")
        XCTAssertTrue(shows(app, "route-from", "Harbor Bay Ferry Terminal"))
        XCTAssertTrue(shows(app, "route-to", "San Francisco Ferry Building"), "To follows to the only destination")
        // Harbor Bay → San Francisco at 4:48 PM on the demo Monday: its three boats left this morning.
        let answer = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", "No more boats today")).firstMatch
        XCTAssertTrue(answer.waitForExistence(timeout: 10))
        XCTAssertFalse(app.staticTexts["No boats today"].exists)
        attach(app, "route-picker-one-destination-board")
    }

    /// Leaving from the terminal the trip goes to swaps the trip, though more than one boat route starts there.
    func testTheTerminalYouAreGoingToAsLeavingFromSwapsTheTrip() throws {
        let app = launch()
        pick(app, "oakland")
        XCTAssertTrue(shows(app, "route-from", "Oakland Ferry Terminal"))
        app.buttons["route-to"].tap()
        XCTAssertTrue(app.navigationBars["Going to"].waitForExistence(timeout: 5))
        pick(app, "main-street-alameda")
        XCTAssertTrue(shows(app, "route-to", "Main Street Alameda Ferry Terminal"))
        app.buttons["route-from"].tap()
        XCTAssertTrue(app.navigationBars["Leaving from"].waitForExistence(timeout: 5))
        pick(app, "main-street-alameda")
        XCTAssertTrue(shows(app, "route-from", "Main Street Alameda Ferry Terminal"))
        XCTAssertTrue(shows(app, "route-to", "Oakland Ferry Terminal"), "the trip is swapped, not sent to its likely destination")
    }

    /// `Near you` (commute-model.md "Near you: the picker's closest
    /// terminals"): at Alameda City Hall (a public landmark, an injected
    /// `Demo location` on the bundled timetable and travel table), the
    /// three candidates and then Harbor Bay, the quickest way there first,
    /// under `Closest to me`, which reads `Not found yet` between them. `All
    /// terminals` still lists every terminal, those four included. Each row
    /// has its own identifier (`near-pick-…` under `Near you`), and
    /// "selected" is said once: `Closest to me` while automatic, then the
    /// pick, under `Near you` when it is listed there.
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
        // The first run fades off it.
        XCTAssertTrue(from.wait(for: \.isHittable, toEqual: true, timeout: 5))
        from.tap()
        XCTAssertTrue(app.navigationBars["Change your trip"].waitForExistence(timeout: 5))
        let closest = app.buttons["pick-closest"]
        XCTAssertEqual(closest.value as? String, "Not found yet", "between terminals")
        XCTAssertTrue(closest.isSelected, "automatic is on")
        XCTAssertTrue(app.staticTexts["Near you"].exists)
        let ids = { (prefix: String) in
            app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@", prefix)).allElementsBoundByIndex.map(\.identifier)
        }
        XCTAssertEqual(
            ids("near-pick-"),
            ["near-pick-alameda-bohol-circle", "near-pick-alameda-seaplane", "near-pick-main-street-alameda", "near-pick-harbor-bay"],
            "Near you, the quickest way there first")
        XCTAssertEqual(
            Array(ids("pick-").filter { $0 != "pick-closest" }.prefix(2)), ["pick-alameda-bohol-circle", "pick-alameda-seaplane"],
            "All terminals lists every terminal again")
        let selected = app.buttons.matching(NSPredicate(format: "selected == true")).allElementsBoundByIndex.map(\.identifier)
            .filter { $0.contains("pick-") }
        XCTAssertEqual(selected, ["pick-closest"], "selected is said once")
        attach(app, "route-picker-near-you")
        // A pick from `Near you` is the one selected row there, never also under `All terminals`.
        app.buttons["near-pick-main-street-alameda"].tap()
        XCTAssertTrue(app.navigationBars["Change your trip"].waitForNonExistence(timeout: 5), "one tap picks and closes")
        XCTAssertTrue(shows(app, "route-from", "Main Street Alameda Ferry Terminal"))
        from.tap()
        XCTAssertTrue(app.navigationBars["Change your trip"].waitForExistence(timeout: 5))
        XCTAssertFalse(closest.isSelected, "the rider's pick is on")
        XCTAssertTrue(app.buttons["near-pick-main-street-alameda"].isSelected)
        XCTAssertFalse(scrolled(app, "pick-main-street-alameda").isSelected, "not twice")
        // By name, where the ids would put Sausalito first.
        let sausalito = scrolled(app, "pick-sausalito")
        XCTAssertLessThan(app.buttons["pick-sf-ferry-building"].frame.minY, sausalito.frame.minY)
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
        XCTAssertTrue(app.navigationBars["Change your trip"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["pick-closest"].isSelected, "the rider's pick is on")
        XCTAssertTrue(scrolled(app, "pick-oakland").isSelected, "the pick is the selected row")
    }
}
