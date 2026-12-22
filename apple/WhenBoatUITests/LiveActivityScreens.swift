import XCTest

/// The Live Activity (docs/domain/live-activity.md) on a simulator, in demo
/// mode. WoodstockUITests compiles this file too.
///
/// - `testOnMyWayStartsATrip` (WhenBoat) drives the app's own buttons;
///   `testStopOnTheLockScreenKeepsTheAlertAndStaysStopped` the activity's;
///   `testShowOnLockScreenIsOffInWoodstock` checks Woodstock offers none.
/// - `testLiveActivityState` photographs one state on the Lock Screen and in
///   the Dynamic Island (compact, then expanded). It runs only on request,
///   with the app's launch arguments in `TEST_RUNNER_WB_LIVE_ARGS` and the
///   state's name in `TEST_RUNNER_WB_LIVE` (apple/scripts/live-activity-screenshots.sh):
///   `-WBDemoLive show|trip` starts it at launch, `-WBDemoTrip` scripts the
///   trip's band, `-WBDemoLiveAt` evaluates it at a later instant;
///   `TEST_RUNNER_WB_LIVE_SWITCH=dark|light` changes the appearance while it runs.
///   `TEST_RUNNER_WB_LIVE_EXPECT` (words separated by `|`) must all be on the
///   Lock Screen before it is photographed, and `TEST_RUNNER_WB_LIVE_REFUSE`
///   none of them: the test fails when the state shown isn't the one asked for.
@MainActor
final class LiveActivityScreens: XCTestCase {
    private let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    private var env: [String: String] { ProcessInfo.processInfo.environment }
    private var woodstock: Bool { Bundle(for: Self.self).bundleIdentifier?.contains("woodstock") == true }

    override func setUp() async throws {
        continueAfterFailure = false
    }

    private func launch(_ args: [String]) -> XCUIApplication {
        let app = XCUIApplication()
        // h12 unless the state asks for 24-hour time.
        app.launchArguments = ["-WBDemo", "YES"] + (args.contains("-WBClock") ? [] : ["-WBClock", "h12"]) + args
        app.launch()
        return app
    }

    func testOnMyWayFromTheAnswerPanel() throws {
        try XCTSkipIf(woodstock, "Woodstock has no trips")
        let app = launch(["-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBTrackStill", "YES"])
        let go = app.buttons["clock-on-my-way"]
        let reminder = app.buttons["remind-me"]
        XCTAssertTrue(go.waitForExistence(timeout: 15))
        XCTAssertTrue(reminder.isHittable)
        XCTAssertEqual(app.buttons["route-to"].label, "To Alameda Seaplane Lagoon Ferry Terminal")
        attach("on-my-way-panel")
        go.tap()
        let stop = app.buttons["clock-stop-trip"]
        XCTAssertTrue(stop.waitForExistence(timeout: 10))
        XCTAssertFalse(go.exists)
        XCTAssertEqual(reminder.label, "Remind me to leave")
        attach("on-my-way-stop")
        stop.tap()
        XCTAssertTrue(go.waitForExistence(timeout: 10))
    }

    func testNoPanelTripAtTheTerminalOrForTomorrow() throws {
        try XCTSkipIf(woodstock, "Woodstock has no trips")
        for (instant, extra, prefix) in [
            ("16:48:00", ["-WBFixedLocation", "37795500,-122393700,10"], "Departs in"),
            ("20:30:00", ["-WBOpenURL", "whenboat://board?from=sf-ferry-building&to=alameda-seaplane"], "No more boats today"),
        ] {
            let app = launch(["-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T\(instant)-08:00"] + extra)
            let panel = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", prefix)).firstMatch
            XCTAssertTrue(panel.waitForExistence(timeout: 15))
            XCTAssertFalse(app.buttons["clock-on-my-way"].exists)
            app.terminate()
        }
    }

    /// The reminder sheet's `On my way` starts the trip on the Lock Screen; `Stop` ends it.
    func testOnMyWayStartsATrip() throws {
        try XCTSkipIf(woodstock, "Woodstock has no trips (decision 13b)")
        let app = launch(["-WBFixedNow", "2026-12-07T16:58:00-08:00", "-WBOpen", "reminder", "-WBDemoTrip", "onTrack"])
        let go = app.buttons["reminder-on-my-way"]
        if !go.waitForExistence(timeout: 10) { app.swipeUp() }
        XCTAssertTrue(go.waitForExistence(timeout: 5), "On my way offered for the 5:20")
        go.tap()
        let stop = app.buttons["reminder-stop-trip"]
        // A tap while the sheet still settles can be lost: one more.
        if !stop.waitForExistence(timeout: 5), go.exists { go.tap() }
        XCTAssertTrue(stop.waitForExistence(timeout: 8), "the trip runs")
        attach("on-my-way-sheet")
        stop.tap()
        XCTAssertTrue(app.buttons["reminder-on-my-way"].waitForExistence(timeout: 8), "Stop ended it")
    }

    /// A countdown without a trip: the main screen and the sheet both remove it.
    func testACountdownIsRemovedFromTheMainScreenAndTheSheet() throws {
        try XCTSkipIf(woodstock, "Woodstock has no countdown (decision 13a)")
        let app = launch(["-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBOpen", "reminder"])
        let show = app.buttons["reminder-show-lock-screen"]
        let removeInSheet = app.buttons["reminder-remove-lock-screen"]
        func showIt() {
            if !show.waitForExistence(timeout: 10) { app.swipeUp() }
            XCTAssertTrue(show.waitForExistence(timeout: 5))
            show.tap()
            XCTAssertTrue(removeInSheet.waitForExistence(timeout: 8), "the countdown runs")
        }
        showIt()
        removeInSheet.tap()
        XCTAssertTrue(show.waitForExistence(timeout: 8), "removed from the sheet")
        showIt()
        app.buttons["Close"].firstMatch.tap()
        let remove = app.buttons["clock-remove-lock-screen"]
        XCTAssertTrue(remove.waitForExistence(timeout: 8))
        XCTAssertTrue(app.staticTexts["The 5:20 PM ferry"].exists || app.staticTexts["5:20 PM ferry"].exists, "names its boat")
        attach("countdown-panel")
        remove.tap()
        XCTAssertTrue(remove.waitForNonExistence(timeout: 8), "removed from the main screen")
    }

    /// `Stop` (the ✕) on the Lock Screen ends the countdown, and opening the
    /// app again doesn't bring it back while its leave alert is still set.
    func testStopOnTheLockScreenKeepsTheAlertAndStaysStopped() throws {
        try XCTSkipIf(woodstock, "Woodstock has no countdown (decision 13a)")
        let at = ["-WBFixedNow", "2026-12-07T16:48:00-08:00"]
        let app = launch(["-WBDemoFresh", "YES", "-WBOpen", "reminder"] + at)
        let set = app.buttons["Set leave alert"]
        if !set.waitForExistence(timeout: 10) { app.swipeUp() }
        XCTAssertTrue(set.waitForExistence(timeout: 5))
        set.tap()
        let allow = springboard.alerts.buttons["Allow"]
        if allow.waitForExistence(timeout: 8) { allow.tap() }
        let runs = app.buttons["reminder-remove-lock-screen"]
        // On a just-booted simulator the notification daemon can refuse the first alert: one more.
        if !runs.waitForExistence(timeout: 10), set.exists { set.tap() }
        XCTAssertTrue(runs.waitForExistence(timeout: 10), "the alert's countdown runs")

        _ = lockScreen()
        let stop = springboard.buttons["Stop"].firstMatch
        XCTAssertTrue(stop.waitForExistence(timeout: 8), "the countdown has a Stop")
        attach("stop-1-before")
        stop.tap()
        XCTAssertTrue(stop.waitForNonExistence(timeout: 8), "Stop ends the countdown")
        attach("stop-2-after")

        app.terminate()
        let again = launch(at)
        XCTAssertTrue(again.buttons["Reminder set · 4:55 PM"].waitForExistence(timeout: 15), "the leave alert is still set")
        sleep(3)
        XCTAssertFalse(again.buttons["clock-remove-lock-screen"].exists, "no countdown came back")
        attach("stop-3-app-again")
        _ = lockScreen()
        XCTAssertFalse(stop.waitForExistence(timeout: 4), "nor on the Lock Screen")
        attach("stop-4-lock-screen-again")
    }

    /// Woodstock (decision 13a): the next shuttle's `Show on Lock Screen` is
    /// built but off (docs/design/woodstock.md
    /// "Not in v1", `LiveFeatures.woodstockCountdown`): never offered.
    func testShowOnLockScreenIsOffInWoodstock() throws {
        try XCTSkipUnless(woodstock, "Woodstock only")
        let app = launch(["-WBFixedNow", "2026-12-08T17:10:00-08:00"])
        XCTAssertTrue(app.staticTexts["Leave here in"].waitForExistence(timeout: 10) || app.otherElements.firstMatch.exists)
        sleep(2)
        XCTAssertFalse(app.buttons["Show on Lock Screen"].exists, "not offered while decision 13a waits")
        XCTAssertFalse(app.buttons["clock-on-my-way"].exists)
        attach("woodstock-no-lock-screen-link")
    }

    func testLiveActivityState() throws {
        guard let name = env["WB_LIVE"], let args = env["WB_LIVE_ARGS"] else {
            throw XCTSkip("Screenshot run: set TEST_RUNNER_WB_LIVE and TEST_RUNNER_WB_LIVE_ARGS")
        }
        let launchArgs = args.split(separator: " ").map(String.init)
        let appearance = XCUIDevice.shared.appearance
        // While iOS's question whether to allow the app's Live Activities (`Allow`, or later `Always Allow`) waits
        // on the Lock Screen, it shows the activity as the app started it and drops the app's updates to it: a
        // trip, or a later instant (`-WBDemoLiveAt`), never shows. Once it's answered, the state starts again.
        if showOnLockScreen(launchArgs, app: "\(name)-0-app") {
            XCUIDevice.shared.appearance = appearance
            _ = showOnLockScreen(launchArgs, app: "\(name)-0-app-after-allow")
        }
        // Photographed once its words are there: after the appearance switches, the Lock Screen can be
        // bare for a moment while it draws the activity again.
        expectState(name)
        sleep(1)
        attach("\(name)-1-lock-screen")
        // Unlock: the Dynamic Island, compact and then expanded.
        XCUIDevice.shared.press(.home)
        sleep(2)
        XCUIDevice.shared.press(.home)
        sleep(4)
        attach("\(name)-2-island-compact")
        springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.028)).press(forDuration: 1.5)
        sleep(2)
        attach("\(name)-3-island-expanded")
        XCUIDevice.shared.press(.home)
    }

    /// Launches the app with the state's arguments (it starts the activity),
    /// photographs it (`shot`) and goes to the Lock Screen. True when iOS asked
    /// there to allow Live Activities, which this answers.
    private func showOnLockScreen(_ args: [String], app shot: String) -> Bool {
        _ = launch(args)
        sleep(6)
        attach(shot)
        // `TEST_RUNNER_WB_LIVE_SWITCH=dark|light`: the appearance changes while the activity runs (as Automatic
        // does at sunset), after the app posted its content and before the Lock Screen draws it again.
        switch env["WB_LIVE_SWITCH"] {
        case "dark": XCUIDevice.shared.appearance = .dark
        case "light": XCUIDevice.shared.appearance = .light
        default: break
        }
        return lockScreen()
    }

    /// Goes to the Lock Screen. True when iOS asked there to allow Live Activities, which this answers.
    private func lockScreen() -> Bool {
        XCUIDevice.shared.press(.home)
        sleep(2)
        XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton"))
        sleep(2)
        XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton"))
        sleep(3)
        // The first run asks `Allow`; a later one may ask to continue (`Always Allow`).
        for label in ["Always Allow", "Allow"] where springboard.buttons[label].waitForExistence(timeout: 2) {
            springboard.buttons[label].tap()
            sleep(2)
            return true
        }
        return false
    }

    /// The state on the Lock Screen is the one asked for: every `WB_LIVE_EXPECT`
    /// word is there and no `WB_LIVE_REFUSE` word is (a trip that didn't start
    /// shows the plain countdown's `On my way`). The Lock Screen's tree and a
    /// photograph of it are attached when it isn't.
    private func expectState(_ name: String) {
        func words(_ key: String) -> [String] { (env[key] ?? "").split(separator: "|").map(String.init) }
        func shown(_ word: String) -> XCUIElement {
            springboard.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", word)).firstMatch
        }
        let missing = words("WB_LIVE_EXPECT").filter { !shown($0).waitForExistence(timeout: 5) }
        let refused = words("WB_LIVE_REFUSE").filter { shown($0).exists }
        guard missing.isEmpty, refused.isEmpty else {
            let tree = XCTAttachment(string: springboard.debugDescription)
            tree.name = "\(name)-lock-screen-tree"
            tree.lifetime = .keepAlways
            add(tree)
            attach("\(name)-1-lock-screen")
            // continueAfterFailure is off: the test stops here, before the island.
            XCTFail("\(name): not the state asked for (missing \(missing), present \(refused))")
            return
        }
    }

    private func attach(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
