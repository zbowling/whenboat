import XCTest

/// From where you are (docs/domain/travel-time.md, build order step 7) on
/// iPhone and iPad, run by apple/scripts/location-acceptance.sh on a fresh
/// simulator. Demo mode never calls an OS location API: its fixes are
/// injected (`-WBFixedLocation`, labelled `Demo location`) on the synthetic
/// table (`Demo travel times`). `testRealLocation` drives CoreLocation itself:
/// the Settings switch's When In Use prompt and the simulator's location
/// (`xcrun simctl location … set`).
@MainActor
final class LocationTests: XCTestCase {
    /// About 1.7 km from the demo San Francisco terminal (DemoTravel.bayLocation).
    static let demoLocation = "37780000,-122396000,10"

    override func setUp() async throws { continueAfterFailure = false }

    private func launch(now: String, _ extra: [String]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", now, "-WBClock", "h12"] + extra
        app.launch()
        return app
    }

    /// 4:48 PM, the demo commute's 15 minutes from work, from 1.7 km away:
    /// `Leave here by`, `Might make the 5:20`, and the footnote's band label,
    /// attribution and demo markers; the reminder sheet starts from the band.
    func testLocationOnLeavesFromHere() throws {
        let app = launch(now: "2026-12-07T16:48:00-08:00", ["-WBFixedLocation", Self.demoLocation])
        expect(app, "Leave in 33 minutes. Leave here by 5:21 PM for the 6:05 PM ferry. Next option: leave at 6:16 PM.")
        expect(app, "Might make the 5:20 PM ferry if you leave now")
        attach(app, "location-on")
        app.swipeUp()
        expect(
            app,
            "17 to 39 minutes' walk from here, plus 5 minutes' margin. Demo timetable. Copyright OpenStreetMap contributors. Demo location. Demo travel times"
        )
        attach(app, "location-on-footnote")
        app.swipeDown()
        app.buttons["Remind me to leave"].tap()
        expect(app, "Travel to the terminal: 39 min")
        expect(app, "17 to 39 minutes' walk from here. Copyright OpenStreetMap contributors. Demo location. Demo travel times")
        attach(app, "location-reminder-sheet")
    }

    /// 5:12 PM from the same spot: the 5:20 is still in port, but a confident
    /// fix 10 minutes' run away can't make it.
    func testCantMakeIt() throws {
        let app = launch(now: "2026-12-07T17:12:00-08:00", ["-WBFixedLocation", Self.demoLocation])
        expect(app, "Can't walk to the 5:20 PM ferry in time")
        expect(app, "can't walk there in time")
        attach(app, "location-cant-make-it")
    }

    /// Off by default: today's answer and footnote; the Settings section with
    /// its switch off and the owner's footer. Turned on (demo: no prompt), the
    /// browsing mode shows, and the main screen leaves from here.
    func testOffByDefaultThenOn() throws {
        let app = launch(now: "2026-12-07T16:48:00-08:00", [])
        expect(app, "Leave in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry")
        XCTAssertFalse(element(app, "from here").exists, "nothing from here while it's off")
        attach(app, "location-off")
        app.buttons["Settings"].tap()
        let toggle = scrollTo(app, app.switches["Estimate from my location"])
        XCTAssertEqual(toggle.value as? String, "0", "off by default")
        expect(app, "WhenBoat never sends or saves your location")
        XCTAssertFalse(app.buttons["Getting there when browsing"].exists)
        attach(app, "location-settings-off")
        toggle.switches.firstMatch.tap()
        XCTAssertEqual(toggle.value as? String, "1")
        expect(app, "Getting there when browsing")
        XCTAssertFalse(element(app, "Location is off").exists, "granted: no status row")
        attach(app, "location-settings-on")
        app.buttons["Done"].tap()
        expect(app, "Leave here by 5:21 PM for the 6:05 PM ferry")
    }

    /// iOS denied location: the switch stays on and Settings says so, with
    /// `Open Settings`; the main screen never nags and keeps today's answer.
    func testDeniedShowsTheStatusRowOnly() throws {
        let app = launch(now: "2026-12-07T16:48:00-08:00", ["-WBFixedLocation", "denied"])
        expect(app, "Leave in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry")
        XCTAssertFalse(element(app, "from here").exists, "no nag, no estimate")
        XCTAssertFalse(element(app, "Location").exists)
        app.buttons["Settings"].tap()
        let toggle = scrollTo(app, app.switches["Estimate from my location"])
        XCTAssertEqual(toggle.value as? String, "1", "the switch stays on")
        expect(app, "Location is off for WhenBoat")
        XCTAssertTrue(app.buttons["Open Settings"].exists)
        attach(app, "location-denied")
    }

    /// CoreLocation for real (not demo mode), on the bundled timetable at
    /// Mon 4:30 PM, browsing Oakland → San Francisco: the switch raises When
    /// In Use, Allow While Using App, then a one-shot fix from the
    /// simulator's location. The answer leaves from here on the travel table
    /// the app ships (since 2026-12-06), or on the one in `WB_TRAVEL_TABLE` (a
    /// folder with `sfbay-travel.deflate` and its sidecar, `-WBTravelTable`).
    func testRealLocation() throws {
        let env = ProcessInfo.processInfo.environment
        guard env["WB_REAL_LOCATION"] == "1" else { throw XCTSkip("location-acceptance.sh sets WB_REAL_LOCATION=1") }
        let app = XCUIApplication()
        app.launchArguments = [
            "-WBFixedNow", "2026-12-07T16:30:00-08:00", "-WBClock", "h12",
            "-WBOpenURL", "whenboat://board?from=oakland&to=sf-ferry-building",
        ]
        if let table = env["WB_TRAVEL_TABLE"], !table.isEmpty { app.launchArguments += ["-WBTravelTable", table] }
        app.launch()
        expect(app, "Leave by 4:40 PM for the 4:55 PM ferry")
        app.buttons["Settings"].tap()
        let toggle = scrollTo(app, app.switches["Estimate from my location"])
        toggle.switches.firstMatch.tap()
        let prompt = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.firstMatch
        XCTAssertTrue(prompt.waitForExistence(timeout: 15), "the switch asks When In Use")
        attach(XCUIApplication(bundleIdentifier: "com.apple.springboard"), "location-real-prompt")
        let allow = ["Allow While Using App", "Allow While Using the App"].map { prompt.buttons[$0] }.first { $0.exists }
        XCTAssertNotNil(allow, "When In Use only: \(prompt.buttons.allElementsBoundByIndex.map(\.label))")
        XCTAssertFalse(prompt.buttons["Allow Always"].exists, "never Always")
        allow?.tap()
        XCTAssertTrue(app.switches["Estimate from my location"].waitForExistence(timeout: 5))
        XCTAssertFalse(element(app, "Location is off").exists)
        attach(app, "location-real-settings")
        app.buttons["Done"].tap()
        expect(app, "Leave here by", timeout: 20)
        attach(app, "location-real-main")
        app.swipeUp()
        attach(app, "location-real-footnote")
    }

    // MARK: Driver defaults (travel-time.md "Driver defaults")

    /// A typed drive, location off, on a travel table that carries Alameda
    /// Seaplane's parking 12 and its 8-minute weekday-morning line
    /// (`WB_DRIVER_TABLE`: a folder with `sfbay-travel.deflate` and its
    /// sidecar; skipped until the shipped table has them). Tuesday 6:10 AM on
    /// the demo timetable: the commute editor's `Parking and walk` starts at
    /// the terminal's 12, and the saved commute's 7:00 boat takes the line on
    /// the main screen, in the footnote and in the reminder sheet's default.
    func testDriverDefaultsReachATypedDrive() throws {
        guard let table = ProcessInfo.processInfo.environment["WB_DRIVER_TABLE"], !table.isEmpty else {
            throw XCTSkip("needs WB_DRIVER_TABLE, a travel table with Seaplane's line")
        }
        let app = launch(now: "2026-12-08T06:10:00-08:00", ["-WBTravelTable", table, "-WBOpen", "setup"])
        let begins = { (label: String) in app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", label)).firstMatch }
        scrollTo(app, begins("Getting there")).tap()
        app.buttons["Drive"].tap()
        scrollTo(app, begins("Does that include parking")).tap()
        app.buttons["No"].tap()
        app.swipeUp()  // the new row is under the fold
        expect(app, "Parking and walk: 12 min")
        attach(app, "driver-defaults-setup")
        scrollTo(app, app.buttons["Add to travel time"]).tap()
        scrollTo(app, app.buttons["Save commute"]).tap()
        expect(app, "Leave in 13 minutes. Leave home by 6:23 AM for the 7:00 AM ferry")
        attach(app, "driver-defaults-main")
        app.swipeUp()
        expect(app, "Drive 12 minutes, plus 12 minutes' parking, plus 8 minutes for the line, plus 5 minutes' margin")
        attach(app, "driver-defaults-footnote")
        app.swipeDown()
        app.buttons["Remind me to leave"].tap()
        expect(app, "Travel to the terminal: 32 min")
        expect(app, "6:23 AM")
        attach(app, "driver-defaults-reminder-sheet")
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

    /// Scrolls the Settings form until `el` can be tapped.
    @discardableResult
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
