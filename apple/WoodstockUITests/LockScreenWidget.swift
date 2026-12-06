import XCTest

/// Adds Woodstock's rectangular accessory to the Lock Screen through
/// SpringBoard's editor and captures it. Drives SpringBoard, so it runs only
/// on request: `TEST_RUNNER_WB_SCREENSHOTS=1`. Run `SurfaceScreenshots/testAddWidget`
/// first (it opens the app once with `-WBWidgetDemo YES`).
@MainActor
final class LockScreenWidget: XCTestCase {
    private let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    override func setUp() async throws {
        continueAfterFailure = true
        guard ProcessInfo.processInfo.environment["WB_SCREENSHOTS"] == "1" else {
            throw XCTSkip("Screenshot run: set TEST_RUNNER_WB_SCREENSHOTS=1")
        }
    }

    func testAddRectangularAccessory() throws {
        // Wake to the Lock Screen.
        XCUIDevice.shared.press(.home)
        sleep(1)
        XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton"))
        sleep(2)
        XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton"))
        sleep(3)
        attach("lock-0")
        // Long-press to edit, then Customize → Lock Screen.
        springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 2)
        sleep(2)
        attach("lock-1-edit")
        tree("lock-1-tree")
        tap(["Customize"])
        sleep(2)
        attach("lock-2-customize")
        tree("lock-2-tree")
        tap(["Lock Screen"])
        sleep(2)
        attach("lock-3-editor")
        tree("lock-3-tree")
        tap(["Add Widgets", "Add Widget", "Widgets"])
        sleep(2)
        attach("lock-4-gallery")
        tree("lock-4-tree")
        // The apps are listed alphabetically: scroll to Woodstock.
        let cell = springboard.cells.matching(NSPredicate(format: "label ==[c] 'Woodstock'")).firstMatch
        for _ in 0..<6 where !(cell.exists && cell.isHittable) {
            springboard.swipeUp()
            sleep(1)
        }
        attach("lock-4b-scrolled")
        tree("lock-4b-tree")
        if cell.exists { cell.tap() }
        sleep(2)
        attach("lock-5-app")
        tree("lock-5-tree")
        // The rectangular accessory.
        let rectangular = springboard.buttons.matching(NSPredicate(format: "value CONTAINS[c] 'Rectangular'")).firstMatch
        if rectangular.waitForExistence(timeout: 3) { rectangular.tap() }
        sleep(2)
        attach("lock-6-added")
        tree("lock-6-tree")
        // Close the app's page, then the list (drag its grabber down), then Done.
        tap(["close"])
        sleep(1)
        let grabber = springboard.buttons["Sheet Grabber"]
        if grabber.waitForExistence(timeout: 2) {
            grabber.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
                .press(forDuration: 0.1, thenDragTo: springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.98)))
            sleep(2)
        }
        attach("lock-6b-closed")
        let done = springboard.buttons["editing-done"]
        if done.waitForExistence(timeout: 3) { done.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }
        sleep(3)
        attach("lock-7-done")
        XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton"))
        sleep(2)
        XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton"))
        sleep(4)
        attach("lock-8-lock-screen")
    }

    /// Taps the first element with one of `labels`, at its center (SpringBoard's
    /// editor reports some buttons as not hittable).
    private func tap(_ labels: [String]) {
        for label in labels {
            let e = springboard.descendants(matching: .any).matching(NSPredicate(format: "label ==[c] %@", label)).firstMatch
            if e.waitForExistence(timeout: 2) {
                e.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
                return
            }
        }
    }

    private func tree(_ name: String) {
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
