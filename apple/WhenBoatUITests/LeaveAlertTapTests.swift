import XCTest

/// A tap on a delivered leave alert (docs/domain/live-activity.md "Starting a
/// trip"): the alert itself opens the boat's timetable, `On my way` opens the
/// answer and starts the trip. Each with the app in front, in the background
/// and ended. Demo mode at 4:48 PM, the alert for the 5:20.
/// `-test-iterations 10` repeats each case.
@MainActor
final class LeaveAlertTapTests: XCTestCase {
    private enum Start { case front, background, ended }

    private let app = XCUIApplication()
    private let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    private let demo = [
        "-WBDemo", "YES", "-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBClock", "h12", "-WBTrackStill", "YES",
    ]

    /// The first launch after an install can come up without its arguments, as
    /// a rider's first run: that one is spent here, before any alert.
    override func setUp() async throws {
        continueAfterFailure = false
        app.launchArguments = demo
        app.launch()
    }

    /// The next launch without arguments is a rider's again, not the demo's.
    override func tearDown() async throws {
        app.terminate()
        app.launchArguments = demo + ["-WBDemoFresh", "YES", "-WBDemoKeep", "NO"]
        app.launch()
        app.terminate()
    }

    func testTheAlertOpensTheTimetableFromTheFront() throws { try openTheAlert(from: .front) }
    func testTheAlertOpensTheTimetableFromTheBackground() throws { try openTheAlert(from: .background) }
    func testTheAlertOpensTheTimetableWhenEnded() throws { try openTheAlert(from: .ended) }
    func testOnMyWayStartsTheTripFromTheFront() throws { try startTheTrip(from: .front) }
    func testOnMyWayStartsTheTripFromTheBackground() throws { try startTheTrip(from: .background) }
    func testOnMyWayStartsTheTripWhenEnded() throws { try startTheTrip(from: .ended) }

    /// `On my way` for the 5:20 while a trip on the 6:05 runs: that trip stays, named beside `Stop`.
    func testOnMyWayKeepsATripThatRuns() throws {
        armThe520()
        row("6:05 PM ferry").tap()
        XCTAssertTrue(app.buttons["back-to-next"].waitForExistence(timeout: 5), "the 6:05 in the panel")
        app.buttons["clock-on-my-way"].tap()
        XCTAssertTrue(stop.waitForExistence(timeout: 10), "the 6:05 trip started")
        let before = try deliver(from: .front)
        tapOnMyWay()
        try staysUp(before: before) {
            XCTAssertTrue(self.stop.waitForExistence(timeout: 10), "Stop on Next boat")
            XCTAssertTrue(self.tripBoat.waitForExistence(timeout: 5), "the trip's boat beside Stop")
            XCTAssertTrue(self.tripBoat.label.contains("6:05"), self.tripBoat.label)
        }
    }

    /// `On my way` while the reminder sheet is open: the sheet closes, and `Stop` can be tapped.
    func testOnMyWayClosesAnOpenSheet() throws {
        armThe520()
        let before = try deliver(from: .front) {
            self.app.buttons["Next boat"].firstMatch.tap()
            self.app.buttons["remind-me"].tap()
            XCTAssertTrue(self.app.buttons["Update leave alert"].waitForExistence(timeout: 5), "the reminder sheet")
        }
        tapOnMyWay()
        try staysUp(before: before) {
            XCTAssertTrue(self.stop.waitForExistence(timeout: 10), "Stop on Next boat")
            XCTAssertTrue(self.app.buttons["Update leave alert"].waitForNonExistence(timeout: 5), "the sheet is closed")
            XCTAssertTrue(self.stop.isHittable, "nothing over the answer")
        }
        stop.tap()
        XCTAssertTrue(stop.waitForNonExistence(timeout: 10), "Stop ends the trip")
    }

    /// The app in front when the alert arrives: its banner shows, once.
    func testTheAlertShowsOnceInFront() throws {
        armThe520()
        try deliver(from: .front)
        XCTAssertTrue(banner.waitForNonExistence(timeout: 20), "the banner goes by itself")
        XCTAssertFalse(banner.waitForExistence(timeout: 8), "a second banner")
        XCTAssertEqual(app.state, .runningForeground)
    }

    // MARK: The two taps

    private func openTheAlert(from start: Start) throws {
        armThe520()
        let before = try deliver(from: start)
        banner.tap()
        try staysUp(before: before) {
            XCTAssertTrue(self.app.collectionViews["timetable-list"].waitForExistence(timeout: 10), "the timetable")
            let boat = self.app.collectionViews.buttons.matching(NSPredicate(format: "label BEGINSWITH '5:20 PM ferry'")).firstMatch
            XCTAssertTrue(boat.waitForExistence(timeout: 5) && boat.isHittable, "the timetable at the 5:20")
        }
        app.buttons["Done"].tap()
        XCTAssertTrue(app.buttons["clock-on-my-way"].waitForExistence(timeout: 5), "Next boat under the timetable, no trip started")
        XCTAssertFalse(stop.exists, "a plain tap starts no trip")
    }

    private func startTheTrip(from start: Start) throws {
        armThe520()
        XCTAssertFalse(stop.exists, "no trip yet")
        let before = try deliver(from: start)
        tapOnMyWay()
        try staysUp(before: before) {
            XCTAssertTrue(self.stop.waitForExistence(timeout: 10), "Stop on Next boat")
            XCTAssertTrue(self.stop.isHittable, "nothing over the answer")
            XCTAssertFalse(self.app.alerts.firstMatch.exists, "no alert")
            XCTAssertTrue(self.label("for the 5:20 PM ferry").exists, "the 5:20 in the panel")
            XCTAssertFalse(self.tripBoat.exists, "the trip is the panel's boat")
        }
        // With another boat in the panel, the trip's own is named.
        row("6:05 PM ferry").tap()
        XCTAssertTrue(tripBoat.waitForExistence(timeout: 5), "the trip's boat beside Stop")
        XCTAssertTrue(tripBoat.label.contains("5:20"), tripBoat.label)

        // The trip holds its terminals: nothing on the main screen changes them. `Stop` gives the controls back.
        XCTAssertFalse(flip.exists, "no flip button while the trip runs")
        for id in ["route-from", "route-to"] {
            XCTAssertTrue(app.staticTexts[id].exists, "\(id) is plain text")
            XCTAssertFalse(app.buttons[id].exists, "\(id) opens nothing")
        }
        XCTAssertFalse(app.buttons["Back to my trip"].exists, "this is the trip")
        stop.tap()
        XCTAssertTrue(flip.waitForExistence(timeout: 10), "the flip button is back")
        XCTAssertTrue(app.buttons["route-from"].exists && app.buttons["route-to"].exists, "and the pickers")
    }

    // MARK: Steps

    private func armThe520() {
        app.launchArguments = demo + ["-WBDemoFresh", "YES"]
        app.launch()
        let remind = app.buttons["remind-me"]
        XCTAssertTrue(remind.waitForExistence(timeout: 15), "the 5:20 in the panel")
        // A trip an earlier test left on the Lock Screen.
        if stop.waitForExistence(timeout: 1) {
            stop.tap()
            XCTAssertTrue(stop.waitForNonExistence(timeout: 10), "the earlier trip ends")
        }
        remind.tap()
        let set = app.buttons["Set leave alert"]
        XCTAssertTrue(set.waitForExistence(timeout: 8), "Set leave alert")
        set.tap()
        // iOS asks once per install.
        let ask = springboard.alerts.firstMatch
        if ask.waitForExistence(timeout: 3) { ask.buttons["Allow"].tap() }
        XCTAssertTrue(label("Boat horn set for 4:55 PM").waitForExistence(timeout: 8), "the alert is set")
        app.buttons["Close"].tap()
        XCTAssertTrue(app.buttons["Close"].waitForNonExistence(timeout: 5))
    }

    /// Relaunches on Settings, leaves the app as `start` says, and waits for
    /// the alert's banner. Returns the app's process id while it still runs.
    @discardableResult
    private func deliver(from start: Start, _ inFront: () -> Void = {}) throws -> Int? {
        app.terminate()
        app.launchArguments =
            demo + [
                "-WBDemoKeep", "YES", "-WBDemoDeliverAt", "2026-12-07T16:55:00-08:00",
                "-WBDemoDeliverAfter", "9",
            ]
        app.launch()
        app.buttons["Settings"].firstMatch.tap()
        XCTAssertTrue(label("Arrive early").waitForExistence(timeout: 5), "Settings")
        var process: Int? = try pid()
        switch start {
        case .front: inFront()
        case .background:
            XCUIDevice.shared.press(.home)
            XCTAssertTrue(app.wait(for: .runningBackground, timeout: 5) || app.state == .runningBackgroundSuspended, "in the background")
        case .ended:
            XCUIDevice.shared.press(.home)
            app.terminate()
            XCTAssertEqual(app.state, .notRunning)
            process = nil
        }
        XCTAssertTrue(banner.waitForExistence(timeout: 25), "the alert's banner")
        return process
    }

    private func tapOnMyWay() {
        banner.press(forDuration: 1.2)
        let action = springboard.buttons["On my way"].firstMatch
        XCTAssertTrue(action.waitForExistence(timeout: 6), "the alert's On my way")
        action.tap()
    }

    /// The app comes to the front with what `expected` checks, and 5 seconds
    /// later it is still there, in the same process: `before`, when it was running.
    private func staysUp(before: Int?, _ expected: () -> Void) throws {
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 15), "in front after the tap")
        let opened = try pid()
        if let before { XCTAssertEqual(opened, before, "the same process") }
        expected()
        Thread.sleep(forTimeInterval: 5)
        XCTAssertEqual(app.state, .runningForeground, "still in front")
        XCTAssertEqual(try pid(), opened, "still the same process")
        expected()
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = "after-the-tap"
        shot.lifetime = .keepAlways
        add(shot)
    }

    /// Read once the app answers: right after a launch by iOS it has no element tree yet.
    private func pid() throws -> Int {
        _ = app.buttons.firstMatch.waitForExistence(timeout: 15)
        let match = try XCTUnwrap(app.debugDescription.firstMatch(of: /pid: (\d+)/), "the app's process id")
        return try XCTUnwrap(Int(match.1))
    }

    private var stop: XCUIElement { app.buttons["clock-stop-trip"] }
    private var flip: XCUIElement { app.buttons["Switch direction"].firstMatch }
    private var tripBoat: XCUIElement { app.descendants(matching: .any)["clock-trip-boat"].firstMatch }

    /// SpringBoard draws the banner, also over the app.
    private var banner: XCUIElement {
        springboard.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Leave by 5:00 PM for the 5:20 PM ferry'"))
            .firstMatch
    }

    private func label(_ text: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    private func row(_ text: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@ AND identifier != 'track-boat'", text)).firstMatch
    }
}
