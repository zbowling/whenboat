import XCTest

/// Directions to the terminal (docs/design/directions.md) on iPhone and
/// iPad, in demo mode at 4:48 PM on Mon 2026-12-07 (from San Francisco).
/// `-WBMapApps` stands in for the installed map apps and makes a tap note
/// its link (`directions-opened`) instead of opening it: these tests never
/// open a real app. Run by apple/scripts/directions-acceptance.sh on a new
/// simulator, which also takes the screenshots.
@MainActor
final class DirectionsTests: XCTestCase {
    /// About 1.7 km from the demo San Francisco terminal (DemoTravel.bayLocation).
    static let demoLocation = "37780000,-122396000,10"
    /// The demo terminal's made-up access point (DemoTravel.points).
    static let ferryBuilding = "37.795500%2C-122.393700"

    override func setUp() async throws { continueAfterFailure = false }

    private func launch(_ extra: [String]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments =
            ["-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBClock", "h12"] + extra
        app.launch()
        return app
    }

    /// Location off: no You line, so the button follows FROM's name, on its
    /// first line, after the name; only Apple Maps, so a tap opens it at once
    /// (no sheet, nothing saved) and Settings has no `Directions open in`.
    func testAfterFromNameOpensAppleMapsAlone() throws {
        let app = launch(["-WBMapApps", "none"])
        let button = directions(app)
        XCTAssertEqual(button.label, "Directions to San Francisco Ferry Building")
        let from = app.buttons["route-from"]
        XCTAssertTrue(from.exists)
        // Inside FROM's row, beside the name (not above it), and a 44 pt target.
        XCTAssertGreaterThan(button.frame.midY, from.frame.minY)
        XCTAssertLessThan(button.frame.midY, from.frame.maxY)
        // 44 pt, centred on the glyph (a fractional centre rounds the frame to the pixel grid).
        XCTAssertGreaterThanOrEqual(button.frame.width, 43.5)
        XCTAssertGreaterThanOrEqual(button.frame.height, 43.5)
        XCTAssertLessThan(button.frame.maxY, app.buttons["route-to"].frame.maxY, "never over TO")
        attach(app, "after-from")
        button.tap()
        XCTAssertFalse(app.staticTexts["Open directions in"].waitForExistence(timeout: 1), "no sheet with one app")
        opened(app, 1, "appleMaps walking 37.795500,-122.393700")
        app.buttons["Settings"].firstMatch.tap()
        XCTAssertTrue(app.descendants(matching: .any)["timing-buffer"].waitForExistence(timeout: 5))
        for _ in 0..<4 { app.swipeUp() }
        XCTAssertFalse(app.descendants(matching: .any)["timing-directions"].exists, "hidden with Apple Maps alone")
    }

    /// Location on: the button ends the You line. Google Maps installed: the
    /// first tap asks `Open directions in` (Apple Maps, Google Maps); Cancel
    /// saves nothing (the next tap asks again); a pick is opened and saved,
    /// so the next tap opens it directly; Settings shows the choice and puts
    /// it back to `Ask next time`.
    func testOnTheYouLineAsksOnceThenRemembers() throws {
        let app = launch(["-WBFixedLocation", Self.demoLocation, "-WBMapApps", "googleMaps"])
        let button = directions(app)
        let from = app.buttons["route-from"]
        XCTAssertLessThan(button.frame.midY, from.frame.minY + 4, "on the You line, above FROM")
        attach(app, "you-line")
        button.tap()
        let sheet = expectSheet(app, ["Apple Maps", "Google Maps"])
        attach(app, "sheet")
        cancel(app, sheet)
        opened(app, 0, "none")
        button.tap()
        _ = expectSheet(app, ["Apple Maps", "Google Maps"])
        choice(app, "Google Maps").tap()
        opened(app, 1, "googleMaps walking https://www.google.com/maps/dir/?api=1&destination=\(Self.ferryBuilding)&travelmode=walking")
        // Saved: the next tap opens Google Maps without asking.
        button.tap()
        XCTAssertFalse(app.staticTexts["Open directions in"].waitForExistence(timeout: 1), "remembered")
        opened(app, 2, "googleMaps walking")
        // Settings: the row, last in Your timing, shows the choice; Ask next time forgets it.
        app.buttons["Settings"].firstMatch.tap()
        let row = scrollTo(app, app.descendants(matching: .any)["timing-directions"])
        attach(app, "settings-row")
        _ = scrollTo(
            app, app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'The map app gets only where'")).firstMatch)
        expectText(app, "The map app gets only where the boat leaves from and how you're getting there.")
        XCTAssertTrue(row.label.contains("Directions open in"), row.label)
        XCTAssertTrue(row.label.contains("Google Maps") || (row.value as? String ?? "").contains("Google Maps"), "shows the pick")
        row.tap()
        let ask = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Ask next time'")).firstMatch
        XCTAssertTrue(ask.waitForExistence(timeout: 5))
        attach(app, "settings-menu")
        ask.tap()
        app.buttons["Next boat"].firstMatch.tap()
        button.tap()
        _ = expectSheet(app, ["Apple Maps", "Google Maps"])
        opened(app, 2, "googleMaps")
    }

    /// Waze is a choice only for a drive: with Drive, the sheet lists Apple
    /// Maps and Waze, and Waze opens its drive link.
    func testWazeOnlyForADrive() throws {
        let app = launch(["-WBFixedLocation", Self.demoLocation, "-WBGettingThere", "drive", "-WBMapApps", "waze"])
        directions(app).tap()
        _ = expectSheet(app, ["Apple Maps", "Waze"])
        choice(app, "Waze").tap()
        opened(app, 1, "waze driving https://waze.com/ul?ll=37.795500%2C-122.393700&navigate=yes")
    }

    /// Custom time: Apple Maps with transit; Waze isn't offered, so with Waze alone there's no sheet.
    func testAnotherWayIsTransit() throws {
        let app = launch(["-WBGettingThere", "other", "-WBMapApps", "waze"])
        directions(app).tap()
        XCTAssertFalse(app.staticTexts["Open directions in"].waitForExistence(timeout: 1))
        opened(app, 1, "appleMaps transit 37.795500,-122.393700")
    }

    /// The way is FROM's own (remembered per terminal): Drive chosen at San
    /// Francisco on the mode row opens Apple Maps driving there. After the
    /// swap Alameda Seaplane keeps the default Walk, which has no estimate
    /// across the water, so there is no button (directions/cases.json
    /// `hidden`); its Custom time brings one, by transit. Back at San
    /// Francisco it drives again.
    func testTheWayIsFromsOwn() throws {
        let app = launch(["-WBFixedLocation", Self.demoLocation, "-WBMapApps", "none"])
        let row = app.segmentedControls["getting-there"]
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        row.buttons["Drive"].tap()
        directions(app).tap()
        opened(app, 1, "appleMaps driving 37.795500,-122.393700")
        app.buttons["Switch direction"].tap()
        XCTAssertTrue(app.buttons["directions"].waitForNonExistence(timeout: 5), "no way to walk there from here")
        row.buttons["Custom time"].tap()
        app.buttons["20 min"].tap()
        let seaplane = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Directions to Alameda Seaplane'")).firstMatch
        XCTAssertTrue(seaplane.waitForExistence(timeout: 5), "Custom time keeps the button")
        seaplane.tap()
        opened(app, 2, "appleMaps transit 37.776400,-122.295900")
        app.buttons["Switch direction"].tap()
        let back = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Directions to San Francisco'")).firstMatch
        XCTAssertTrue(back.waitForExistence(timeout: 5), "back at San Francisco")
        back.tap()
        opened(app, 3, "appleMaps driving 37.795500,-122.393700")
    }

    /// The flip: the button follows the new FROM.
    func testFollowsTheSwap() throws {
        let app = launch(["-WBMapApps", "none"])
        _ = directions(app)
        app.buttons["Switch direction"].tap()
        let swapped = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Directions to Alameda'")).firstMatch
        XCTAssertTrue(swapped.waitForExistence(timeout: 5), "now from Alameda")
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

    // MARK: Helpers

    private func directions(_ app: XCUIApplication) -> XCUIElement {
        let b = app.buttons["directions"]
        if !b.waitForExistence(timeout: 10) {
            add(XCTAttachment(string: app.debugDescription))
            XCTFail("no directions button")
        }
        return b
    }

    /// `Open directions in` with exactly these apps (a sheet on iPhone, a popover on iPad).
    @discardableResult
    private func expectSheet(_ app: XCUIApplication, _ apps: [String]) -> XCUIElement {
        let title = app.staticTexts["Open directions in"]
        XCTAssertTrue(title.waitForExistence(timeout: 5), "the sheet")
        for name in ["Apple Maps", "Google Maps", "Waze"] {
            XCTAssertEqual(choice(app, name).exists, apps.contains(name), name)
        }
        return title
    }

    private func choice(_ app: XCUIApplication, _ name: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label == %@ AND identifier != 'directions'", name)).firstMatch
    }

    /// Cancel: the sheet's button on iPhone, a tap outside the popover on iPad.
    private func cancel(_ app: XCUIApplication, _ title: XCUIElement) {
        let cancel = app.buttons["Cancel"]
        if cancel.exists {
            cancel.tap()
        } else {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.95)).tap()
        }
        XCTAssertTrue(title.waitForNonExistence(timeout: 5), "the sheet went away")
    }

    /// `count` links opened so far, the last beginning `prefix` (`DirectionsOpenedMarker`).
    private func opened(_ app: XCUIApplication, _ count: Int, _ prefix: String) {
        let marker = app.descendants(matching: .any)["directions-opened"]
        let want = "\(count): \(prefix)"
        let done = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label BEGINSWITH %@", want), object: marker)
        if XCTWaiter.wait(for: [done], timeout: 5) != .completed { XCTFail("opened \(marker.label), not \(want)") }
    }

    private func expectText(_ app: XCUIApplication, _ text: String) {
        let el = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
        XCTAssertTrue(el.waitForExistence(timeout: 5), text)
    }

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
