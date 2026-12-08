import XCTest

/// From where you are (docs/domain/travel-time.md, build order step 7) on
/// iPhone and iPad, run by apple/scripts/location-acceptance.sh on a fresh
/// simulator. Demo mode never calls an OS location API: its fixes are
/// injected (`-WBFixedLocation`, labelled `Demo location`) on the synthetic
/// table (`Demo travel times`). `testRealLocation` drives CoreLocation itself:
/// the first-run ask's When In Use prompt and the simulator's location
/// (`xcrun simctl location … set`). Since the commute model the switch is
/// `Use my location`, and a rider's typed time is one number per terminal
/// (the commute editor and its typed drive are gone, and with them the
/// `testDriverDefaultsReachATypedDrive` case that drove the editor).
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

    /// 4:48 PM, the demo trip's typed 15 minutes, from 1.7 km away: the
    /// leave time moves to 5:21 for the 6:05, `Might make the 5:20`, and the
    /// footnote's walk, attribution and demo markers; the reminder sheet
    /// starts from the estimate. The first look reads `Leave here by` and
    /// `39 minutes' walk from here`; once that look is in the trip memory the
    /// same 39 minutes read `Leave by` and `39 minutes to the terminal` (a
    /// look from today alone is not yet `Your usual`, commute-model.md
    /// "Without an estimate"), so only what both share is asserted.
    func testLocationOnLeavesFromHere() throws {
        let app = launch(now: "2026-12-07T16:48:00-08:00", ["-WBFixedLocation", Self.demoLocation])
        expect(app, "Leave in 33 minutes. Leave")
        expect(app, "by 5:21 PM for the 6:05 PM ferry. Next option: leave at 6:16 PM. Might make the 5:20 PM ferry if you leave now")
        XCTAssertTrue(app.buttons["not-walking"].waitForExistence(timeout: 5), "the way to change how you get there")
        attach(app, "location-on")
        app.swipeUp()
        expect(app, "39 minutes' walk")
        expect(app, "plus 5 minutes early")
        expect(app, "Demo timetable. Copyright OpenStreetMap contributors. Demo location. Demo travel times")
        attach(app, "location-on-footnote")
        app.swipeDown()
        app.buttons["Remind me to leave"].tap()
        expect(app, "Travel to the terminal: 39 min")
        expect(app, "alert at 5:21 PM")
        attach(app, "location-reminder-sheet")
    }

    /// Bike (travel-time.md "Bike"), from the same spot 1.7 km away: the ride
    /// from the demo table's bike layer, in the engine's words, never the
    /// walk's; no `Not walking?` for a rider who said Bike; and Settings lists
    /// Bike second in `Getting there`, with `Bus or another way` last.
    func testBikeFromHere() throws {
        let app = launch(now: "2026-12-07T16:48:00-08:00", ["-WBFixedLocation", Self.demoLocation, "-WBGettingThere", "bike"])
        expect(app, "Leave here by")
        XCTAssertFalse(app.buttons["not-walking"].exists, "the rider already said how they get there")
        attach(app, "bike-main")
        app.swipeUp()
        expect(app, "bike ride from here")
        XCTAssertFalse(element(app, "walk from here").exists, "never the walk's figure for a ride")
        attach(app, "bike-footnote")
        app.swipeDown()
        app.buttons["Settings"].tap()
        let list = app.descendants(matching: .any)
        let bike = scrollTo(app, list.matching(NSPredicate(format: "label == 'Bike'")).firstMatch)
        let walk = list.matching(NSPredicate(format: "label == 'Walk'")).firstMatch
        XCTAssertTrue(walk.exists, "Walk is listed")
        XCTAssertLessThan(walk.frame.minY, bike.frame.minY, "Bike comes second, after Walk")
        attach(app, "bike-settings")
        // The last choice, below the fold: `Bus or another way`, after Drive.
        let other = scrollTo(app, list.matching(NSPredicate(format: "label BEGINSWITH 'Bus or another way'")).firstMatch)
        let drive = list.matching(NSPredicate(format: "label == 'Drive'")).firstMatch
        XCTAssertTrue(drive.exists && drive.frame.minY < other.frame.minY, "Bus or another way comes last")
        XCTAssertFalse(element(app, "Bike, bus or another way").exists, "the old label is gone")
        attach(app, "bike-settings-last")
    }

    /// 5:12 PM from the same spot: the 5:20 is still in port, but a confident
    /// fix 10 minutes' run away can't make it.
    func testCantMakeIt() throws {
        let app = launch(now: "2026-12-07T17:12:00-08:00", ["-WBFixedLocation", Self.demoLocation])
        expect(app, "Can't walk to the 5:20 PM ferry in time")
        expect(app, "can't walk there in time")
        attach(app, "location-cant-make-it")
    }

    /// Off (a demo rider who never turned it on): the typed time's answer
    /// and footnote; Settings shows `Arrive early`, the typed `Time to the
    /// terminal` and the switch, off, with no pace. Turned on (demo: no
    /// prompt), the pace and the way of getting there show, and the main
    /// screen leaves from here.
    func testOffByDefaultThenOn() throws {
        let app = launch(now: "2026-12-07T16:48:00-08:00", [])
        expect(app, "Leave in 12 minutes. Leave by 5:00 PM for the 5:20 PM ferry")
        expect(app, "15 minutes to the terminal, plus 5 minutes early")
        XCTAssertFalse(element(app, "from here").exists, "nothing from here while it's off")
        XCTAssertFalse(app.buttons["not-walking"].exists)
        attach(app, "location-off")
        app.buttons["Settings"].tap()
        let toggle = scrollTo(app, app.switches["Use my location"])
        XCTAssertEqual(toggle.value as? String, "0", "off")
        // One adjustable, named for what it does, with its minutes as the value.
        let early = app.descendants(matching: .any)["timing-buffer"]
        XCTAssertTrue(early.exists)
        XCTAssertEqual(early.label, "Arrive early at the terminal")
        XCTAssertEqual(early.value as? String, "5 minutes")
        XCTAssertEqual(early.elementType, .stepper)
        expect(app, "Time to the terminal")
        // Location off: the typed time first, named for its terminal, then `Arrive early`, then the switch.
        let typed = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Time to San Francisco'")).firstMatch
        XCTAssertTrue(typed.exists, "the row is named `Time to <terminal>`")
        XCTAssertEqual(typed.value as? String, "15 minutes")
        XCTAssertLessThan(typed.frame.minY, early.frame.minY, "Time to the terminal comes before Arrive early")
        XCTAssertLessThan(early.frame.minY, toggle.frame.minY)
        XCTAssertFalse(element(app, "Your pace").exists, "no pace without an estimate to scale")
        XCTAssertFalse(element(app, "Getting there").exists)
        attach(app, "location-settings-off")
        toggle.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap()
        // The pace and the way of getting there arrive above the switch and push it down the form.
        expect(app, "Getting there")
        XCTAssertEqual(scrollTo(app, app.switches["Use my location"]).value as? String, "1")
        XCTAssertFalse(element(app, "Location is off").exists, "granted: no status row")
        attach(app, "location-settings-on")
        app.buttons["Done"].tap()
        expect(app, "by 5:21 PM for the 6:05 PM ferry")
    }

    /// The journey line (commute-model.md "The journey line"): drawn above
    /// FROM and hidden from VoiceOver, which hears it on FROM as the engine's
    /// `spokenFrom`, from the fix the leave time used. Far away: the
    /// distance with no leg. (XCUITest's tree still lists the hidden drawn
    /// line, so only FROM's label is checked.)
    func testJourneyLineIsHeardOnFrom() throws {
        let app = launch(now: "2026-12-07T16:48:00-08:00", ["-WBFixedLocation", Self.demoLocation])
        let from = app.buttons["route-from"]
        XCTAssertTrue(from.waitForExistence(timeout: 10))
        expect(app, "From San Francisco Ferry Building, 1.1 miles away in a straight line, 39 minutes' walk")
        attach(app, "journey-line")
        app.terminate()
        let far = launch(now: "2026-12-07T16:48:00-08:00", ["-WBFixedLocation", "37340000,-121890000,10"])
        XCTAssertTrue(far.buttons["route-from"].waitForExistence(timeout: 10))
        expect(far, "From San Francisco Ferry Building, 42 miles away in a straight line")
        XCTAssertTrue(far.buttons["route-from"].label.hasSuffix("42 miles away in a straight line"), "no leg far away")
        attach(far, "journey-far-away")
    }

    /// At the largest text the route follows the answer panel: the line and
    /// the dots after TO, scrolled into view.
    func testJourneyLineAtTheLargestText() throws {
        let app = launch(
            now: "2026-12-07T16:48:00-08:00",
            ["-WBFixedLocation", Self.demoLocation, "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
        let from = app.buttons["route-from"]
        XCTAssertTrue(from.waitForExistence(timeout: 10))
        for _ in 0..<6 where !app.buttons["route-to"].isHittable { app.swipeUp() }
        expect(app, "1.1 miles away in a straight line, 39 minutes' walk")
        attach(app, "journey-largest")
    }

    /// iOS denied location: the switch reads off (it shows the wish and the
    /// grant together) and Settings says why, with `Open Settings`; the main
    /// screen never nags and keeps the typed time's answer.
    func testDeniedShowsTheStatusRowOnly() throws {
        let app = launch(now: "2026-12-07T16:48:00-08:00", ["-WBFixedLocation", "denied"])
        expect(app, "Leave in 12 minutes. Leave by 5:00 PM for the 5:20 PM ferry")
        XCTAssertFalse(element(app, "from here").exists, "no nag, no estimate")
        XCTAssertFalse(element(app, "Location").exists)
        app.buttons["Settings"].tap()
        let toggle = scrollTo(app, app.switches["Use my location"])
        XCTAssertEqual(toggle.value as? String, "0", "nothing is estimated while iOS refuses")
        expect(app, "Location is off for WhenBoat")
        XCTAssertTrue(app.buttons["Open Settings"].exists)
        attach(app, "location-denied")
        // The picker's `Closest to me` opens the same place as `Open Settings`: iOS won't ask again.
        app.buttons["Done"].tap()
        app.buttons["route-from"].tap()
        let closest = app.buttons["pick-closest"]
        XCTAssertTrue(closest.waitForExistence(timeout: 5))
        closest.tap()
        let settings = XCUIApplication(bundleIdentifier: "com.apple.Preferences")
        XCTAssertTrue(settings.wait(for: .runningForeground, timeout: 10), "the Settings app opens")
        app.activate()
    }

    /// CoreLocation for real (not demo mode), on the bundled timetable at
    /// Mon 4:30 PM, a first launch: the first-run ask's `Use my location`
    /// raises When In Use, Allow While Using App, then a fix from the
    /// simulator's location. The answer leaves from here on the travel table
    /// the app ships, or on the one in `WB_TRAVEL_TABLE` (a folder with
    /// `sfbay-travel.deflate` and its sidecar, `-WBTravelTable`).
    /// NOT RUN since the commute model (2026-12-07): rewritten for the
    /// first-run ask, which replaced the Settings switch as the way in.
    func testRealLocation() throws {
        let env = ProcessInfo.processInfo.environment
        guard env["WB_REAL_LOCATION"] == "1" else { throw XCTSkip("location-acceptance.sh sets WB_REAL_LOCATION=1") }
        let app = XCUIApplication()
        app.launchArguments = ["-WBFixedNow", "2026-12-07T16:30:00-08:00", "-WBClock", "h12"]
        if let table = env["WB_TRAVEL_TABLE"], !table.isEmpty { app.launchArguments += ["-WBTravelTable", table] }
        app.launch()
        let ask = app.buttons["setup-use-location"]
        XCTAssertTrue(ask.waitForExistence(timeout: 15), "the first-run ask")
        attach(app, "location-real-ask")
        ask.tap()
        let prompt = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.firstMatch
        XCTAssertTrue(prompt.waitForExistence(timeout: 15), "the ask raises When In Use")
        attach(XCUIApplication(bundleIdentifier: "com.apple.springboard"), "location-real-prompt")
        let allow = ["Allow While Using App", "Allow While Using the App"].map { prompt.buttons[$0] }.first { $0.exists }
        XCTAssertNotNil(allow, "When In Use only: \(prompt.buttons.allElementsBoundByIndex.map(\.label))")
        XCTAssertFalse(prompt.buttons["Allow Always"].exists, "never Always")
        allow?.tap()
        XCTAssertTrue(app.buttons["Remind me to leave"].waitForExistence(timeout: 60), "the main screen after the fix")
        attach(app, "location-real-main")
        app.swipeUp()
        expect(app, "from here", timeout: 20)
        attach(app, "location-real-footnote")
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
