import XCTest

/// Screenshots of the surfaces outside the app: the Live Activity (Lock Screen
/// and Dynamic Island) and the Home Screen widgets. They drive SpringBoard, so
/// they run only on request: `TEST_RUNNER_WB_SCREENSHOTS=1` (docs/platforms/apple.md).
/// WoodstockUITests compiles this file too: `testAddWidget` and
/// `testHomeScreen` then add and show Woodstock's widget (`WB_WIDGET_APP=Woodstock`).
/// Demo mode at the screenshot instant; the Live Activity's system timer runs
/// on the real clock from the 12 minutes left at 16:48.
@MainActor
final class SurfaceScreenshots: XCTestCase {
    private let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    override func setUp() async throws {
        continueAfterFailure = false
        guard ProcessInfo.processInfo.environment["WB_SCREENSHOTS"] == "1" else {
            throw XCTSkip("Screenshot run: set TEST_RUNNER_WB_SCREENSHOTS=1")
        }
    }

    private func launch(_ extra: [String] = []) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-WBDemo", "YES", "-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBClock", "h12"] + extra
        app.launch()
        return app
    }

    /// "Show on Lock Screen" from the reminder sheet, then the Dynamic Island
    /// (compact and expanded) and the Lock Screen.
    func testLiveActivity() throws {
        let app = launch(["-WBOpen", "reminder"])
        let show = app.buttons["Show on Lock Screen"]
        if !show.waitForExistence(timeout: 10) { app.swipeUp() }
        XCTAssertTrue(show.waitForExistence(timeout: 5), "Show on Lock Screen offered for the 5:20")
        show.tap()
        XCTAssertTrue(app.buttons["Remove from Lock Screen"].waitForExistence(timeout: 8), "activity started")
        attach("live-activity-0-sheet")

        // Lock Screen first: iOS asks once whether to allow WhenBoat's Live Activities.
        XCUIDevice.shared.press(.home)
        sleep(2)
        XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton"))
        sleep(2)
        XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton"))
        sleep(3)
        let allow = springboard.buttons["Allow"]
        if allow.waitForExistence(timeout: 3) {
            attach("live-activity-1-lock-screen-first-run")
            allow.tap()
            sleep(2)
        }
        attach("live-activity-2-lock-screen")

        // Unlock: the Dynamic Island, compact and then expanded.
        XCUIDevice.shared.press(.home)
        sleep(2)
        XCUIDevice.shared.press(.home)
        sleep(6)
        attach("live-activity-3-island-compact")
        springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.028)).press(forDuration: 1.5)
        sleep(2)
        attach("live-activity-4-island-expanded")
    }

    /// Adds the WhenBoat widget of the given gallery page (0 small, 1 medium,
    /// 2 large) to the Home Screen through the widget gallery.
    /// `WB_WIDGET_LAUNCH=demo-only` opens the app once in demo mode only (iOS
    /// lists a widget only after its app has run), so the real timetable store
    /// stays empty and the widget has to install the bundled timetable itself.
    func testAddWidget() throws {
        let page = Int(ProcessInfo.processInfo.environment["WB_WIDGET_PAGE"] ?? "1") ?? 1
        let demoOnly = ProcessInfo.processInfo.environment["WB_WIDGET_LAUNCH"] == "demo-only"
        let app = launch(demoOnly ? [] : ["-WBWidgetDemo", "YES"])
        sleep(2)
        app.terminate()
        XCUIDevice.shared.press(.home)
        sleep(1)
        // Edit mode: long-press an empty spot on the Home Screen.
        springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.72)).press(forDuration: 1.6)
        sleep(1)
        attach("widget-step-0-edit")
        let edit = springboard.buttons["Edit"]
        if edit.waitForExistence(timeout: 3) {
            edit.tap()
            let add = springboard.buttons["Add Widget"]
            if add.waitForExistence(timeout: 3) { add.tap() }
        } else if springboard.buttons["Add Widget"].exists {
            springboard.buttons["Add Widget"].tap()
        }
        sleep(2)
        attach("widget-step-1-gallery")
        let search = springboard.searchFields.firstMatch
        if search.waitForExistence(timeout: 4) {
            search.tap()
            search.typeText(appName)
            sleep(2)
        }
        attach("widget-step-2-search")
        let result = springboard.cells.containing(NSPredicate(format: "label CONTAINS[c] %@", appName)).firstMatch
        if result.waitForExistence(timeout: 4) {
            result.tap()
        } else {
            springboard.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] %@", appName)).firstMatch.tap()
        }
        sleep(2)
        for _ in 0..<page { springboard.swipeLeft(); sleep(1) }
        attach("widget-step-3-size")
        // The gallery's button is labelled " Add Widget" (with its icon).
        let addButton = springboard.buttons.matching(NSPredicate(format: "label CONTAINS 'Add Widget'")).firstMatch
        XCTAssertTrue(addButton.waitForExistence(timeout: 4), "Add Widget button")
        addButton.tap()
        sleep(2)
        let done = springboard.buttons["Done"]
        if done.waitForExistence(timeout: 3) { done.tap() }
        sleep(3)
        attach("widget-step-4-home")
    }

    /// The app whose widget the gallery search finds: `WhenBoat`, or `Woodstock`.
    private var appName: String { ProcessInfo.processInfo.environment["WB_WIDGET_APP"] ?? "WhenBoat" }

    /// The first Home Screen page as it is now (after `testAddWidget`).
    func testHomeScreen() throws {
        XCUIDevice.shared.press(.home)
        sleep(1)
        let pages = Int(ProcessInfo.processInfo.environment["WB_HOME_SWIPES"] ?? "1") ?? 1
        for _ in 0..<pages {
            springboard.swipeRight()
            sleep(1)
        }
        sleep(3)
        attach("home-screen")
    }

    /// Taps the medium widget's ↕︎ (an App Intent run by the widget extension)
    /// and captures the Home Screen before and after. Uses whatever data the
    /// widget shows (run the app once without `-WBWidgetDemo` for real data).
    func testFlipWidget() throws {
        XCUIDevice.shared.press(.home)
        sleep(2)
        let flip = springboard.buttons["Switch direction"]
        XCTAssertTrue(flip.waitForExistence(timeout: 5), "the widget's flip button")
        attach("flip-0-before")
        flip.tap()
        sleep(4)
        attach("flip-1-after")
        flip.tap()
        sleep(4)
        attach("flip-2-back")
    }

    /// Adds "Remind me for the next boat" to Control Center and taps it: the
    /// intent runs in the app's process, arms the leave alert from local data
    /// and, for a boat within 8 hours, starts the Live Activity.
    func testControl() throws {
        XCUIDevice.shared.press(.home)
        sleep(1)
        let top = springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.005))
        top.press(forDuration: 0.1, thenDragTo: springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.6)))
        sleep(2)
        attach("control-0-center")
        attachTree("control-0-tree")
        let step = ProcessInfo.processInfo.environment["WB_CONTROL_STEP"] ?? "explore"
        guard step != "explore" else { return }
        for label in (ProcessInfo.processInfo.environment["WB_CONTROL_TAPS"] ?? "").split(separator: "|") {
            let e = springboard.descendants(matching: .any).matching(NSPredicate(format: "label == %@", String(label))).firstMatch
            if e.waitForExistence(timeout: 4) {
                e.tap()
            } else if label.hasPrefix("type:") {
                springboard.typeText(String(label.dropFirst(5)))
            }
            sleep(2)
            attach("control-step-\(label)")
        }
        attachTree("control-1-tree")
    }

    /// Answers a SpringBoard alert left up by an earlier step (`WB_TAP`, e.g. "Allow").
    func testTapSystemButton() throws {
        let label = ProcessInfo.processInfo.environment["WB_TAP"] ?? "Allow"
        let button = springboard.buttons[label]
        XCTAssertTrue(button.waitForExistence(timeout: 5), label)
        button.tap()
        sleep(4)
        attach("tapped-\(label)")
    }

    private func attachTree(_ name: String) {
        let a = XCTAttachment(string: springboard.debugDescription)
        a.name = name
        a.lifetime = .keepAlways
        add(a)
    }

    private func attach(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
