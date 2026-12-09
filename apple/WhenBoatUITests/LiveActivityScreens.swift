import XCTest

/// The Live Activity (docs/domain/live-activity.md) on a simulator, in demo
/// mode. WoodstockUITests compiles this file too.
///
/// - `testOnMyWayStartsATrip` (WhenBoat) drives the app's own buttons;
///   `testShowOnLockScreenIsOffInWoodstock` checks Woodstock offers none yet.
/// - `testLiveActivityState` photographs one state on the Lock Screen and in
///   the Dynamic Island (compact, then expanded). It runs only on request,
///   with the app's launch arguments in `TEST_RUNNER_WB_LIVE_ARGS` and the
///   state's name in `TEST_RUNNER_WB_LIVE` (apple/scripts/live-activity-screenshots.sh):
///   `-WBDemoLive show|trip` starts it at launch, `-WBDemoTrip` scripts the
///   trip's band, `-WBDemoLiveAt` evaluates it at a later instant;
///   `TEST_RUNNER_WB_LIVE_SWITCH=dark|light` changes the appearance while it runs.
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

    /// The reminder sheet's `On my way` starts the trip on the Lock Screen; `Stop` ends it.
    func testOnMyWayStartsATrip() throws {
        try XCTSkipIf(woodstock, "Woodstock has no trips (decision 13b)")
        let app = launch(["-WBFixedNow", "2026-12-07T16:58:00-08:00", "-WBOpen", "reminder", "-WBDemoTrip", "onTrack"])
        let go = app.buttons["On my way"]
        if !go.waitForExistence(timeout: 10) { app.swipeUp() }
        XCTAssertTrue(go.waitForExistence(timeout: 5), "On my way offered for the 5:20")
        go.tap()
        let stop = app.buttons["Stop"]
        // A tap while the sheet still settles can be lost: one more.
        if !stop.waitForExistence(timeout: 5), go.exists { go.tap() }
        XCTAssertTrue(stop.waitForExistence(timeout: 8), "the trip runs")
        attach("on-my-way-sheet")
        stop.tap()
        XCTAssertTrue(app.buttons["On my way"].waitForExistence(timeout: 8), "Stop ended it")
    }

    /// Woodstock (decision 13a): the next shuttle's `Show on Lock Screen` is
    /// built but off until approved (docs/design/woodstock.md
    /// "Not in v1", `LiveFeatures.woodstockCountdown`): never offered.
    func testShowOnLockScreenIsOffInWoodstock() throws {
        try XCTSkipUnless(woodstock, "Woodstock only")
        let app = launch(["-WBFixedNow", "2026-12-08T17:10:00-08:00"])
        XCTAssertTrue(app.staticTexts["Leave in"].waitForExistence(timeout: 10) || app.otherElements.firstMatch.exists)
        sleep(2)
        XCTAssertFalse(app.buttons["Show on Lock Screen"].exists, "not offered while decision 13a waits")
        attach("woodstock-no-lock-screen-link")
    }

    func testLiveActivityState() throws {
        guard let name = env["WB_LIVE"], let args = env["WB_LIVE_ARGS"] else {
            throw XCTSkip("Screenshot run: set TEST_RUNNER_WB_LIVE and TEST_RUNNER_WB_LIVE_ARGS")
        }
        let app = launch(args.split(separator: " ").map(String.init))
        sleep(6)
        attach("\(name)-0-app")
        _ = app
        // `TEST_RUNNER_WB_LIVE_SWITCH=dark|light`: the appearance changes while the activity runs (as Automatic
        // does at sunset), after the app posted its content and before the Lock Screen draws it again.
        switch env["WB_LIVE_SWITCH"] {
        case "dark": XCUIDevice.shared.appearance = .dark
        case "light": XCUIDevice.shared.appearance = .light
        default: break
        }
        // The Lock Screen: iOS asks once whether to allow the app's Live Activities.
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
            break
        }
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

    private func attach(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
