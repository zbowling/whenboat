import XCTest

/// Choose terminals: To follows From. Demo mode at a fixed instant, where the
/// screen shows San Francisco → Alameda Seaplane and Harbor Bay goes only to
/// San Francisco, as every Golden Gate Ferry terminal does (Larkspur,
/// Sausalito, Tiburon, Angel Island). Before the fix, choosing such a From
/// left To on Alameda Seaplane behind a blank row with Show departures
/// enabled, and the board read `No boats today` for a pair nobody runs. The
/// rule itself is `TerminalChoice` (WhenBoatKit, `TerminalChoiceTests`, on a
/// catalog with Larkspur).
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
        XCTAssertTrue(app.navigationBars["Choose terminals"].waitForExistence(timeout: 15))
        return app
    }

    /// A picker row and what it shows (its label and value, whichever the OS puts the choice in).
    private func row(_ app: XCUIApplication, _ id: String) -> XCUIElement {
        let el = app.descendants(matching: .any).matching(identifier: id).firstMatch
        XCTAssertTrue(el.waitForExistence(timeout: 10), id)
        return el
    }

    private func shows(_ app: XCUIApplication, _ id: String, _ name: String) -> Bool {
        let predicate = NSPredicate(format: "label CONTAINS %@ OR value CONTAINS %@", name, name)
        let match = app.descendants(matching: .any).matching(identifier: id).matching(predicate).firstMatch
        return match.waitForExistence(timeout: 5)
    }

    private func choose(_ app: XCUIApplication, _ id: String, _ name: String) {
        row(app, id).tap()
        let item = app.buttons[name].firstMatch
        XCTAssertTrue(item.waitForExistence(timeout: 5), "menu item \(name)")
        item.tap()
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
        XCTAssertTrue(shows(app, "route-from", "San Francisco Ferry Building"))
        XCTAssertTrue(shows(app, "route-to", "Alameda Seaplane Lagoon Ferry Terminal"))
        choose(app, "route-from", "Harbor Bay Ferry Terminal")
        XCTAssertTrue(shows(app, "route-from", "Harbor Bay Ferry Terminal"))
        XCTAssertTrue(shows(app, "route-to", "San Francisco Ferry Building"), "To follows to the only destination")
        XCTAssertFalse(shows(app, "route-to", "Choose a terminal"))
        attach(app, "route-picker-one-destination")
        let show = app.buttons["route-show"]
        XCTAssertTrue(show.isEnabled)
        show.tap()
        // Harbor Bay → San Francisco at 4:48 PM on the demo Monday: its three boats left this morning.
        let answer = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", "No more boats today")).firstMatch
        XCTAssertTrue(answer.waitForExistence(timeout: 10))
        let route = NSPredicate(format: "label CONTAINS %@ AND label CONTAINS %@", "Harbor Bay", "San Francisco")
        XCTAssertTrue(app.descendants(matching: .any).matching(route).firstMatch.waitForExistence(timeout: 5))
        XCTAssertFalse(app.staticTexts["No boats today"].exists)
        attach(app, "route-picker-one-destination-board")
    }

    /// From a terminal with several destinations, none of them the current To:
    /// the row asks, and Show departures waits for an answer.
    func testAFromWithSeveralDestinationsAsks() throws {
        let app = launch()
        choose(app, "route-from", "Oakland Ferry Terminal")
        XCTAssertTrue(shows(app, "route-to", "Choose a terminal"))
        XCTAssertFalse(shows(app, "route-to", "Alameda Seaplane"))
        let show = app.buttons["route-show"]
        XCTAssertFalse(show.isEnabled, "nothing to show until a destination is chosen")
        attach(app, "route-picker-asks")
        choose(app, "route-to", "Main Street Alameda Ferry Terminal")
        XCTAssertTrue(shows(app, "route-to", "Main Street Alameda Ferry Terminal"))
        XCTAssertFalse(shows(app, "route-to", "Choose a terminal"))
        XCTAssertTrue(show.isEnabled)
    }
}
