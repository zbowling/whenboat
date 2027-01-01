import XCTest

/// Both ends of the trip (docs/design/arrive-by.md) in demo mode at Mon
/// 4:48 PM, San Francisco to Alameda with 15 typed minutes, on iPhone and
/// iPad. Run by apple/scripts/ends-screenshots.sh, light then dark.
@MainActor
final class EndsTests: XCTestCase {
    override func setUp() async throws { continueAfterFailure = false }

    /// Location is off, with the typed minutes: the ways that need it are greyed.
    private static let locationOff = ["-WBFixedLocation", "denied"]

    private func launch(_ extra: [String] = [], at now: String = "2026-12-07T16:48:00-08:00") -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments =
            [
                "-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", now, "-WBClock", "h12",
                "-WBTrackStill", "YES", "-WBDemoPlaces", "YES",
            ] + extra
        app.launch()
        return app
    }

    /// Nothing set: the two blue lines and an answer that counts to the boat,
    /// with nothing greyed over FROM.
    func testNothingSet() {
        let app = launch(["-WBFixedLocation", "denied", "-WBNoTypedTime", "YES"])
        expect(app, "Departs in 32 minutes")
        XCTAssertTrue(app.buttons["set-leaving-from"].exists)
        XCTAssertTrue(app.buttons["set-arrive-by"].exists)
        XCTAssertFalse(app.buttons["clear-leaving-from"].exists)
        XCTAssertFalse(app.descendants(matching: .any)["getting-there"].exists, "no mode row")
        attach(app, "ends-nothing-set")
    }

    /// A saved place: its minutes, its name in the headline, its own modes, no On my way; × goes back to the blue text.
    func testLeavingFromAPlace() {
        let app = launch()
        expect(app, "Leave here in 12 minutes")
        app.buttons["leaving-from"].tap()
        tap(app, app.segmentedControls["ends-way"].buttons["Walk"])
        tap(app, app.buttons["place-Home"])
        attach(app, "ends-sheet-from")
        app.buttons["Done"].tap()
        expect(app, "Leave Home")
        XCTAssertTrue(app.buttons["leaving-from"].label.contains("Home"))
        XCTAssertTrue(app.buttons["leaving-from"].label.contains("walk to the ferry"))
        XCTAssertFalse(app.buttons["clock-on-my-way"].exists, "it follows the rider from where they are")
        attach(app, "ends-from-set")

        let modes = app.segmentedControls["getting-there"]
        modes.buttons["Custom time"].tap()
        // From 5 to 90, none checked; closed without a choice, nothing has changed.
        XCTAssertTrue(app.buttons["90 min"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["10 min"].isSelected)
        app.otherElements["PopoverDismissRegion"].firstMatch.tap()
        XCTAssertTrue(app.buttons["90 min"].waitForNonExistence(timeout: 5))
        XCTAssertTrue(modes.buttons["Walk"].isSelected)
        expect(app, "Leave Home")
        modes.buttons["Custom time"].tap()
        tap(app, app.buttons["20 min"])
        expect(app, "Leave Home in 7 minutes")

        app.buttons["clear-leaving-from"].tap()
        expect(app, "Departs in 32 minutes")
        XCTAssertTrue(app.buttons["set-leaving-from"].waitForExistence(timeout: 5))
        // The typed time comes back with a tap on its minutes.
        app.buttons["set-leaving-from"].tap()
        tap(app, app.segmentedControls["ends-way"].buttons["Custom time"])
        tap(app, app.buttons["minutes-15"])
        app.buttons["Done"].tap()
        expect(app, "Leave here in 12 minutes")
    }

    /// The way is picked first: every place's words follow it, and a place chosen next keeps it.
    func testTheWayAtTheTopTimesEveryPlace() {
        let app = launch(["-WBFixedLocation", "denied", "-WBNoTypedTime", "YES"])
        tap(app, app.buttons["set-leaving-from"])
        let ways = app.segmentedControls["ends-way"]
        tap(app, ways.buttons["Drive"])
        XCTAssertTrue(app.buttons["place-Home"].label.contains("drive to the ferry"), app.buttons["place-Home"].label)
        tap(app, ways.buttons["Walk"])
        XCTAssertTrue(app.buttons["place-Home"].label.contains("walk to the ferry"), app.buttons["place-Home"].label)
        XCTAssertFalse(app.buttons["minutes-20"].exists, "no minutes until they are asked for")
        tap(app, app.buttons["place-Home"])
        tap(app, ways.buttons["Custom time"])
        tap(app, app.buttons["minutes-20"])
        attach(app, "ends-sheet-own-minutes")
        app.buttons["Done"].tap()
        expect(app, "20 minutes to the ferry")
    }

    /// Home is a walk and Work too far to walk: the way gives way to Work until the rider picks one.
    func testAFarPlaceMovesAWayTheyDidNotPick() {
        let app = launch(["-WBFixedLocation", "denied", "-WBNoTypedTime", "YES"])
        tap(app, app.buttons["set-leaving-from"])
        let ways = app.segmentedControls["ends-way"]
        XCTAssertTrue(ways.buttons["Walk"].waitForExistence(timeout: 5))
        XCTAssertTrue(ways.buttons["Walk"].isSelected, "it opens on Home's way")
        let work = app.buttons["place-Work"]
        XCTAssertTrue(work.label.contains("Too far to walk"), work.label)
        tap(app, work)
        XCTAssertTrue(ways.buttons["Drive"].isSelected)
        XCTAssertTrue(work.label.contains("drive to the ferry"), work.label)
        XCTAssertFalse(app.buttons["minutes-20"].exists, "Work has a time")
        tap(app, ways.buttons["Walk"])
        XCTAssertTrue(ways.buttons["Walk"].isSelected)
        XCTAssertTrue(app.buttons["minutes-20"].waitForExistence(timeout: 5), "a way they picked stays, and asks")
        XCTAssertTrue(ways.buttons["Walk"].isSelected)
    }

    /// A time: the latest boat that gets there, when, and the table's third
    /// column; a tapped row and the way back; × ends it.
    func testArriveByATime() {
        let app = launch(Self.locationOff)
        setTime(app, later: 4)
        attach(app, "ends-sheet-by")
        app.buttons["Done"].tap()
        XCTAssertTrue(app.buttons["arrive-by"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["arrive-by"].label.contains("Arrive by 7:00 PM"))
        expect(app, "for the 6:05 PM ferry")
        expect(app, "There about 6:")
        XCTAssertTrue(app.descendants(matching: .any)["getting-there"].exists, "their own time keeps the mode row")
        attach(app, "ends-time-set")

        let earlier = app.buttons.matching(NSPredicate(format: "label BEGINSWITH '5:20 PM ferry'")).firstMatch
        reveal(app, earlier)
        earlier.tap()
        let back = app.buttons["back-to-next"]
        XCTAssertTrue(back.waitForExistence(timeout: 5))
        XCTAssertEqual(back.label, "Show 6:05 PM ferry", "the time's boat")
        attach(app, "ends-way-back")
        back.tap()
        XCTAssertTrue(back.waitForNonExistence(timeout: 5))

        app.buttons["clear-arrive-by"].tap()
        XCTAssertTrue(app.buttons["set-arrive-by"].waitForExistence(timeout: 5))
        expect(app, "Leave here in 12 minutes")
    }

    /// The time goes with its trip.
    func testSwappingEndsTheTime() {
        let app = launch()
        setTime(app, later: 4)
        app.buttons["Done"].tap()
        XCTAssertTrue(app.buttons["arrive-by"].waitForExistence(timeout: 5))
        app.buttons["Switch direction"].tap()
        XCTAssertTrue(app.buttons["set-arrive-by"].waitForExistence(timeout: 5))
    }

    /// Another terminal to leave from, going to the same place: the time stays, and the answer is that terminal's.
    func testLeavingFromAnotherTerminalKeepsTheTime() {
        let app = launch(Self.locationOff)
        app.buttons["Switch direction"].tap()
        tap(app, app.buttons["set-arrive-by"])
        app.buttons["Done"].tap()
        let row = app.buttons["arrive-by"]
        XCTAssertTrue(row.waitForExistence(timeout: 5))
        XCTAssertTrue(row.label.contains("Arrive by 6:00 PM"), row.label)
        expect(app, "for the 5:25 PM ferry")

        // On the name: on iPad the middle of the row is the directions button.
        app.buttons["route-from"].coordinate(withNormalizedOffset: CGVector(dx: 0.1, dy: 0.5)).tap()
        let oakland = app.buttons["pick-oakland"]
        let list = app.collectionViews["terminal-list"]
        XCTAssertTrue(list.waitForExistence(timeout: 10))
        for _ in 0..<8 where !(oakland.exists && oakland.isHittable) { list.swipeUp(velocity: .slow) }
        oakland.tap()
        // Oakland's last boat today has left.
        expect(app, "No more boats today")
        XCTAssertTrue(app.buttons["route-from"].label.contains("Oakland"))
        XCTAssertTrue(app.buttons["route-to"].label.contains("San Francisco"))
        XCTAssertTrue(row.label.contains("Can't make 6:00 PM"), row.label)
    }

    /// Late in the evening the sheet starts on tomorrow's first boats, and a time tonight is offered one tomorrow.
    func testTheEveningBefore() {
        let app = launch(Self.locationOff, at: "2026-12-07T22:12:00-08:00")
        tap(app, app.buttons["set-arrive-by"])
        let day = app.staticTexts["ends-day"]
        XCTAssertTrue(day.waitForExistence(timeout: 10))
        XCTAssertTrue(day.label.contains("AM tomorrow"), day.label)
        attach(app, "ends-sheet-evening")
        let earlier = app.buttons["ends.earlier"]
        for _ in 0..<60 where !day.label.contains("today") { earlier.tap() }
        XCTAssertEqual(day.label, "Arrive by 11:45 PM today")
        let use = app.buttons["ends-use-time"]
        XCTAssertTrue(use.exists)
        XCTAssertTrue(use.label.contains("AM tomorrow"), use.label)
        attach(app, "ends-sheet-evening-problem")
        app.buttons["Done"].tap()
        let row = app.buttons["arrive-by"]
        XCTAssertTrue(row.waitForExistence(timeout: 5))
        XCTAssertTrue(row.label.contains("Can't make 11:45 PM"), row.label)
        attach(app, "ends-evening-cannot-be-met")
    }

    /// The largest text puts the panel over the route, so it has the soonest arrival as well.
    func testTheTimeCannotBeMetAtTheLargestText() {
        let app = launch(Self.locationOff + ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
        reveal(app, app.buttons["set-arrive-by"])
        app.buttons["set-arrive-by"].tap()
        let earlier = app.buttons["ends.earlier"]
        reveal(app, earlier)
        for _ in 0..<4 { earlier.tap() }
        let use = app.buttons["ends-use-time"]
        for _ in 0..<12 where !(use.exists && use.isHittable) { app.swipeUp(velocity: .slow) }
        attach(app, "ends-large-text-sheet-problem")
        app.buttons["Done"].tap()
        for _ in 0..<6 { app.swipeDown(velocity: .fast) }
        let panel = app.descendants(matching: .any)
            .matching(NSPredicate(format: "label CONTAINS 'be there by 5:00 PM' AND label CONTAINS 'Soonest is about'")).firstMatch
        XCTAssertTrue(panel.waitForExistence(timeout: 5))
        attach(app, "ends-large-text-problem")
        reveal(app, app.buttons["arrive-by"])
        attach(app, "ends-large-text-problem-row")
    }

    /// No boat gets there: why, the soonest one, and `Use …` in the sheet.
    func testTheTimeCannotBeMet() {
        let app = launch(Self.locationOff)
        setTime(app, later: -2)
        let use = app.buttons["ends-use-time"]
        // The time is above the places.
        for _ in 0..<6 where !(use.exists && use.isHittable) { app.swipeDown(velocity: .slow) }
        XCTAssertTrue(use.exists)
        attach(app, "ends-sheet-by-problem")
        app.buttons["Done"].tap()
        expect(app, "by 5:30 PM")
        expect(app, "Soonest is about")
        let row = app.buttons["arrive-by"].label
        XCTAssertTrue(row.contains("Can't make 5:30 PM") && row.contains("Soonest is about"), row)
        attach(app, "ends-cannot-be-met")

        app.buttons["arrive-by"].tap()
        reveal(app, use)
        use.tap()
        XCTAssertTrue(use.waitForNonExistence(timeout: 5), "the soonest arrival can be met")
        app.buttons["Done"].tap()
        XCTAssertTrue(element(app, "Soonest is about").waitForNonExistence(timeout: 5))
    }

    /// − is off at 5:00 PM, 12 minutes from now: 4:45 PM comes again only tomorrow.
    func testTheTimeNeverStepsPastNow() {
        let app = launch(Self.locationOff)
        tap(app, app.buttons["set-arrive-by"])
        let earlier = app.buttons["ends.earlier"], day = app.staticTexts["ends-day"]
        XCTAssertTrue(earlier.waitForExistence(timeout: 10))
        for _ in 0..<4 { earlier.tap() }
        XCTAssertEqual(day.label, "Arrive by 5:00 PM today")
        XCTAssertFalse(earlier.isEnabled)
        XCTAssertTrue(app.buttons["ends.later"].isEnabled)
        app.buttons["ends.later"].tap()
        XCTAssertEqual(day.label, "Arrive by 5:15 PM today")
        XCTAssertTrue(earlier.isEnabled)
    }

    /// A second pin called Home moves Home.
    func testAPinWithASavedPlacesNameMovesIt() {
        let app = launch()
        app.buttons["leaving-from"].tap()
        tap(app, app.buttons["ends-drop-pin"])
        XCTAssertTrue(app.staticTexts["pin-minutes"].waitForExistence(timeout: 10))
        app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.35, dy: 0.42)).tap()
        let name = app.textFields["pin-name"]
        name.tap()
        name.typeText("Home\n")
        tap(app, app.buttons["use-pin"])
        let home = app.buttons.matching(identifier: "place-Home")
        XCTAssertTrue(home.firstMatch.waitForExistence(timeout: 5))
        XCTAssertEqual(home.count, 1)
        XCTAssertTrue(home.firstMatch.isSelected)
        app.buttons["Done"].tap()
        expect(app, "Leave Home")
    }

    /// The pin: a tap moves it, a name, and it is the place they leave from.
    func testDropAPin() {
        let app = launch()
        app.buttons["leaving-from"].tap()
        tap(app, app.buttons["ends-drop-pin"])
        let minutes = app.staticTexts["pin-minutes"]
        XCTAssertTrue(minutes.waitForExistence(timeout: 10))
        let before = minutes.label
        app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.35, dy: 0.42)).tap()
        let moved = expectation(for: NSPredicate(format: "label != %@", before), evaluatedWith: minutes)
        wait(for: [moved], timeout: 10)
        XCTAssertTrue(element(app, "© OpenStreetMap contributors").exists)
        sleep(3)  // the map's tiles
        attach(app, "ends-pin")
        let name = app.textFields["pin-name"]
        name.tap()
        name.typeText("Gym\n")
        tap(app, app.buttons["use-pin"])
        XCTAssertTrue(app.buttons["place-Gym"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["place-Gym"].isSelected)
        app.buttons["Done"].tap()
        expect(app, "Leave Gym")
    }

    /// The pin's point stands on the spot tapped, zoomed in too.
    func testThePinsPointLandsWhereTheMapIsTapped() {
        let app = launch()
        app.buttons["leaving-from"].tap()
        tap(app, app.buttons["ends-drop-pin"])
        XCTAssertTrue(app.staticTexts["pin-minutes"].waitForExistence(timeout: 10))
        let pin = app.descendants(matching: .any)["pin"].firstMatch
        let window = app.windows.firstMatch.frame
        let map = app.windows.firstMatch.coordinate(withNormalizedOffset: .zero)
        var zoomed = false
        for (x, y) in [(0.3, 0.42), (0.62, 0.4)] {
            let spot = CGVector(dx: window.width * x, dy: window.height * y)
            if zoomed {
                app.pinch(withScale: 2, velocity: 2)
                sleep(2)
            }
            zoomed = true
            map.withOffset(spot).tap()
            let lands = expectation(
                for: NSPredicate { _, _ in
                    MainActor.assumeIsolated {
                        abs(pin.frame.midX - window.minX - spot.dx) <= 2 && abs(pin.frame.maxY - window.minY - spot.dy) <= 2
                    }
                }, evaluatedWith: nil)
            if XCTWaiter().wait(for: [lands], timeout: 5) != .completed {
                XCTFail("tapped \(spot), the pin is \(pin.frame)")
            }
        }
        // A drag from the pin's head moves the point as far as the finger, with no jump.
        let head = pin.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.4))
        let before = pin.frame
        head.press(forDuration: 0.1, thenDragTo: head.withOffset(CGVector(dx: -60, dy: 30)), withVelocity: .slow, thenHoldForDuration: 0.3)
        XCTAssertEqual(pin.frame.midX, before.midX - 60, accuracy: 4, "dragged from \(before) to \(pin.frame)")
        XCTAssertEqual(pin.frame.maxY, before.maxY + 30, accuracy: 4, "dragged from \(before) to \(pin.frame)")
        attach(app, "ends-pin-point")
    }

    /// The largest text with the keyboard up: the pin's card scrolls to its button and leaves the map in view.
    func testThePinsCardScrollsAtTheLargestText() {
        let app = launch(["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
        reveal(app, app.buttons["leaving-from"])
        app.buttons["leaving-from"].tap()
        reveal(app, app.buttons["ends-drop-pin"])
        tap(app, app.buttons["ends-drop-pin"])
        let card = app.scrollViews["pin-card"]
        XCTAssertTrue(card.waitForExistence(timeout: 10))
        let name = app.textFields["pin-name"]
        for _ in 0..<8 where !name.isHittable { card.swipeUp(velocity: .slow) }
        name.tap()
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 5))
        attach(app, "ends-pin-large-text")
        XCTAssertGreaterThan(card.frame.minY, app.navigationBars.firstMatch.frame.maxY + 40, "the map stays in view")
        let use = app.buttons["use-pin"]
        for _ in 0..<8 where !use.isHittable { card.swipeUp(velocity: .slow) }
        use.tap()
        XCTAssertTrue(card.waitForNonExistence(timeout: 5))
    }

    /// The box in Arrive by is heard with its times in full.
    func testTheDraftsAnswerIsHeardInFull() {
        let app = launch(Self.locationOff)
        setTime(app, later: 4)
        XCTAssertTrue(element(app, "minutes early").waitForExistence(timeout: 5))
    }

    /// The largest text: every target is whole, and none covers another.
    func testLargestText() {
        let app = launch([
            "-WBFixedLocation", "37780000,-122396000,10", "-UIPreferredContentSizeCategoryName",
            "UICTContentSizeCategoryAccessibilityXXXL",
        ])
        for set in [false, true] {
            if set {
                reveal(app, app.buttons["set-arrive-by"])
                app.buttons["set-arrive-by"].tap()
                app.buttons["Done"].tap()
                XCTAssertTrue(app.buttons["clear-arrive-by"].waitForExistence(timeout: 5))
            }
            reveal(app, app.buttons[set ? "arrive-by" : "set-arrive-by"])
            let small = ["clear-leaving-from", "directions", "Switch direction", "clear-arrive-by"]
            let ids = small + ["route-from", "route-to", "set-arrive-by", "arrive-by"]
            let frames = ids.filter { app.buttons[$0].exists }.map { ($0, app.buttons[$0].frame.insetBy(dx: 1, dy: 1)) }
            for (i, a) in frames.enumerated() {
                XCTAssertGreaterThanOrEqual(a.1.height, 41.5, a.0)
                // A row's words run under the directions glyph's target, as before.
                for b in frames[(i + 1)...] where a.0 != "directions" && b.0 != "directions" {
                    XCTAssertFalse(a.1.intersects(b.1), "\(a.0) \(a.1) and \(b.0) \(b.1)")
                }
            }
            XCTAssertFalse(app.buttons["directions"].frame.insetBy(dx: 1, dy: 1).intersects(app.buttons["clear-leaving-from"].frame))
            attach(app, set ? "ends-large-text" : "ends-large-text-from")
        }
    }

    /// No connection: one line in the pin's place; places and minutes still work.
    func testOffline() {
        let app = launch(["-WBOffline", "YES"])
        app.buttons["leaving-from"].tap()
        XCTAssertTrue(app.staticTexts["ends-offline"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["ends-drop-pin"].exists)
        attach(app, "ends-offline")
        tap(app, app.buttons["place-Home"])
        app.buttons["Done"].tap()
        expect(app, "Leave Home")
    }

    // MARK: Helpers

    /// Opens `Arrive by` (6:00 PM first), chooses Work and steps the time by quarter hours.
    private func setTime(_ app: XCUIApplication, later: Int) {
        tap(app, app.buttons["set-arrive-by"])
        let step = app.buttons[later > 0 ? "ends.later" : "ends.earlier"]
        XCTAssertTrue(step.waitForExistence(timeout: 10))
        for _ in 0..<abs(later) { step.tap() }
        let work = app.buttons["place-Work"]
        reveal(app, work)
        work.tap()
    }

    private func tap(_ app: XCUIApplication, _ el: XCUIElement) {
        if !el.waitForExistence(timeout: 10) { attach(app, "missing") }
        XCTAssertTrue(el.exists, "missing: \(el)")
        el.tap()
    }

    private func reveal(_ app: XCUIApplication, _ el: XCUIElement) {
        for _ in 0..<6 where !(el.exists && el.isHittable && el.frame.maxY < app.frame.maxY - 90) { app.swipeUp(velocity: .slow) }
        XCTAssertTrue(el.exists, "missing: \(el)")
    }

    private func element(_ app: XCUIApplication, _ text: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    private func expect(_ app: XCUIApplication, _ text: String) {
        let found = element(app, text).waitForExistence(timeout: 10)
        if !found { attach(app, "missing") }
        XCTAssertTrue(found, "missing: \(text)")
    }

    /// `TEST_RUNNER_WB_SHOT_SUFFIX` (e.g. `-dark`) names a second run's screenshots.
    private func attach(_ app: XCUIApplication, _ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name + (ProcessInfo.processInfo.environment["WB_SHOT_SUFFIX"] ?? "")
        shot.lifetime = .keepAlways
        add(shot)
    }
}

extension EndsTests {
    /// An address typed over the map: the card makes room, and a pick moves the pin, names the place and is used.
    func testFindAnAddress() {
        let app = launch(["-WBDemoSearch", "YES"])
        app.buttons["leaving-from"].tap()
        let row = app.buttons["ends-drop-pin"]
        tap(app, row)
        let field = app.textFields["address"]
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        let before = app.staticTexts["pin-minutes"].label
        sleep(3)  // the map's tiles
        attach(app, "ends-address-open")
        field.tap()
        field.typeText("13")
        XCTAssertFalse(app.buttons["suggestion-0"].waitForExistence(timeout: 1), "two letters aren't asked about")
        field.typeText("55 mark")
        let first = app.buttons["suggestion-0"]
        XCTAssertTrue(first.waitForExistence(timeout: 5))
        XCTAssertTrue(first.label.contains("1355 Market Street"))
        XCTAssertTrue(element(app, "Overture Maps Foundation").exists)
        XCTAssertFalse(app.buttons["use-pin"].exists)
        attach(app, "ends-address")
        first.tap()
        XCTAssertTrue(app.staticTexts["pin-minutes"].waitForExistence(timeout: 5))
        XCTAssertNotEqual(app.staticTexts["pin-minutes"].label, before)
        XCTAssertEqual(app.textFields["pin-name"].value as? String, "1355 Market Street")
        XCTAssertTrue(app.descendants(matching: .any)["pin"].firstMatch.isHittable)
        sleep(3)
        attach(app, "ends-address-picked")

        // The nearest number says to check the pin, and gives the place no name.
        field.tap()
        app.buttons["clear-address"].tap()
        field.typeText("1323")
        XCTAssertTrue(first.waitForExistence(timeout: 5))
        XCTAssertTrue(first.label.contains("Nearest number"))
        first.tap()
        XCTAssertTrue(element(app, "Close, but not exact").waitForExistence(timeout: 5))
        let name = app.textFields["pin-name"].value as? String ?? ""
        XCTAssertFalse(name.contains("Market Street"), "the name is \(name)")
        field.tap()
        app.buttons["clear-address"].tap()
        field.typeText("zzyzx")
        XCTAssertTrue(element(app, "Nothing found").waitForExistence(timeout: 5))
        // Search before the list has answered takes nothing and stays in the field; after, it takes the first.
        app.buttons["clear-address"].tap()
        field.typeText("pierwait\n")
        XCTAssertFalse(app.buttons["use-pin"].waitForExistence(timeout: 2), "the card is back before the answer")
        XCTAssertTrue(app.keyboards.firstMatch.exists)
        XCTAssertEqual(field.value as? String, "pierwait")
        field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 4))
        XCTAssertTrue(first.waitForExistence(timeout: 5))
        // The list can still be an earlier text's here, and then Search waits again.
        for _ in 0..<5 where !app.textFields["pin-name"].exists {
            field.typeText("\n")
            _ = app.textFields["pin-name"].waitForExistence(timeout: 2)
        }
        XCTAssertEqual(app.textFields["pin-name"].value as? String, "Pier 39")
        tap(app, app.buttons["use-pin"])
        XCTAssertTrue(app.buttons["place-Pier 39"].waitForExistence(timeout: 5))
        app.buttons["Done"].tap()
        expect(app, "Leave Pier 39")
    }
}
