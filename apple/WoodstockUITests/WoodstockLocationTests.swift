import XCTest

/// From where you are in Woodstock (docs/domain/travel-time.md, build order
/// step 7), run by apple/scripts/location-acceptance.sh: demo mode's water
/// shuttle on Tue 2026-12-08 with an injected `Demo location` on the
/// synthetic table. The same rules, strings and controls as WhenBoat's, with
/// `Getting there` and the dock.
@MainActor
final class WoodstockLocationTests: XCTestCase {
    /// About 1 km south of the demo Alameda dock (DemoTravel.waterShuttleLocation).
    static let demoLocation = "37782000,-122288900,10"

    override func setUp() async throws { continueAfterFailure = false }

    private func launch(now: String = "2026-12-08T17:04:00-08:00", _ extra: [String]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", now, "-WBClock", "h12"] + extra
        app.launch()
        return app
    }

    /// 5:04 PM Towards Oakland, 8 minutes to the dock and 2 of margin, from 1 km away.
    func testLocationOnLeavesFromHere() throws {
        let app = launch(["-WBFixedLocation", Self.demoLocation])
        // `Leave here by` on the first look, `Leave by` once it's in the trip memory: the same time.
        expect(app, "by 5:19 PM for the 5:48 PM ferry")
        expect(app, "Might make the 5:26 PM ferry if you leave now")
        expect(app, "27 minutes' walk")
        expect(app, "plus 2 minutes early")
        attach(app, "location-on")
    }

    /// The mode row (docs/design/mode-picker.md) under the dock route, above
    /// the panel, with WhenBoat's five choices and labels in Woodstock's
    /// colors; Drive changes the answer at once, and Settings agrees.
    func testGettingThereRowUnderTheDockRoute() throws {
        let app = launch(["-WBFixedLocation", Self.demoLocation])
        let row = app.segmentedControls["getting-there"]
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        XCTAssertEqual(row.buttons.allElementsBoundByIndex.map(\.label), ["Walk", "Bike", "Walk or drive", "Drive", "Bus or another way"])
        XCTAssertTrue(row.buttons["Walk"].isSelected)
        let route = expect(app, "to Jack London Square").frame
        XCTAssertGreaterThan(row.frame.minY, route.maxY, "under the dock route")
        // The dots after TO hang 15 pt below the dock route at this size (TO's dot 4.5 pt above its
        // bottom, then 19.5 pt of dots): the row starts 8 pt or more past the last one, as in WhenBoat.
        XCTAssertGreaterThanOrEqual(row.frame.minY - route.maxY, 15 + 8, "the dots after TO clear the row")
        XCTAssertLessThan(row.frame.maxY, expect(app, "for the 5:48 PM ferry").frame.minY, "above the answer panel")
        attach(app, "getting-there")
        row.buttons["Drive"].tap()
        let chosen = XCTNSPredicateExpectation(predicate: NSPredicate(format: "isSelected == true"), object: row.buttons["Drive"])
        XCTAssertEqual(XCTWaiter.wait(for: [chosen], timeout: 5), .completed)
        expect(app, "drive from here")
        attach(app, "getting-there-drive")
        app.buttons["Settings"].tap()
        let form = app.collectionViews.firstMatch.descendants(matching: .any)
        let drive = scrollTo(app, form.matching(NSPredicate(format: "label == 'Drive'")).firstMatch)
        XCTAssertTrue(drive.isSelected, "Settings shows the row's choice")
    }

    /// The journey line (woodstock.md): heard as the route element's FROM
    /// part, with the dock's official name, then TO.
    func testJourneyLineIsHeardWithTheDocks() throws {
        let app = launch(["-WBFixedLocation", Self.demoLocation])
        expect(app, "0.7 miles away in a straight line, 27 minutes' walk, to Jack London Square")
        attach(app, "journey-line")
    }

    /// 7:12 PM, 2 km from the dock: the day's last boat at 7:16 is still there,
    /// but the reach misses it by more than the last boat's 5 minutes.
    func testCantMakeTheLastBoat() throws {
        let app = launch(now: "2026-12-08T19:12:00-08:00", ["-WBFixedLocation", "37773500,-122288900,10"])
        expect(app, "No more boats today")
        expect(app, "Can't walk to the 7:16 PM ferry in time")
        attach(app, "location-cant-make-it")
    }

    func testOffByDefaultThenOn() throws {
        let app = launch([])
        expect(app, "Leave by 5:16 PM for the 5:26 PM ferry")
        XCTAssertFalse(element(app, "from here").exists)
        XCTAssertFalse(app.segmentedControls["getting-there"].exists, "no mode row while location is off")
        attach(app, "location-off")
        app.buttons["Settings"].tap()
        let toggle = scrollTo(app, app.switches["Use my location"])
        XCTAssertEqual(toggle.value as? String, "0", "off")
        XCTAssertFalse(element(app, "Your pace").exists, "no pace without an estimate to scale")
        attach(app, "location-settings-off")
        toggle.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap()
        // The pace and the way of getting there arrive above the switch and push it down the form
        // (the form's own picker: the main screen's mode row, also `Getting there`, appears behind the sheet).
        XCTAssertTrue(app.collectionViews.firstMatch.descendants(matching: .any)["timing-getting-there"].waitForExistence(timeout: 10))
        XCTAssertEqual(scrollTo(app, app.switches["Use my location"]).value as? String, "1")
        attach(app, "location-settings-on")
        app.buttons["Done"].tap()
        expect(app, "by 5:19 PM for the 5:48 PM ferry")
    }

    func testDeniedShowsTheStatusRowOnly() throws {
        let app = launch(["-WBFixedLocation", "denied"])
        expect(app, "Leave by 5:16 PM for the 5:26 PM ferry")
        XCTAssertFalse(element(app, "from here").exists, "no nag, no estimate")
        app.buttons["Settings"].tap()
        let toggle = scrollTo(app, app.switches["Use my location"])
        XCTAssertEqual(toggle.value as? String, "0", "nothing is estimated while iOS refuses")
        expect(app, "Location is off for Woodstock")
        XCTAssertTrue(app.buttons["Open Settings"].exists)
        attach(app, "location-denied")
    }

    // MARK: Helpers

    @discardableResult
    private func expect(_ app: XCUIApplication, _ text: String, timeout: TimeInterval = 10) -> XCUIElement {
        let el = element(app, text)
        if !el.waitForExistence(timeout: timeout) {
            attach(app, "missing")
            let tree = XCTAttachment(string: app.debugDescription)
            tree.lifetime = .keepAlways
            add(tree)
            XCTFail("missing: \(text)")
        }
        return el
    }

    private func element(_ app: XCUIApplication, _ text: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    private func scrollTo(_ app: XCUIApplication, _ el: XCUIElement) -> XCUIElement {
        for _ in 0..<10 where !(el.exists && el.isHittable) { app.swipeUp() }
        XCTAssertTrue(el.exists && el.isHittable, "scrolled to \(el)")
        return el
    }

    private func attach(_ app: XCUIApplication, _ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
