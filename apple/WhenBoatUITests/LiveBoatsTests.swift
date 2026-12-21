import XCTest

/// The Live boats tab's two maps on a running feed. Demo mode never asks for
/// positions, so this needs an API (`WB_API_BASE` at build time) and runs only
/// with `TEST_RUNNER_WB_LIVE=1`.
@MainActor final class LiveBoatsTests: XCTestCase {
    private func open(_ extra: [String] = []) throws -> XCUIApplication {
        guard ProcessInfo.processInfo.environment["WB_LIVE"] == "1" else { throw XCTSkip("needs a live feed") }
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-WBSetup", "done", "-WBOpen", "live"] + extra
        app.launch()
        XCTAssertTrue(app.images["bay-3d"].waitForExistence(timeout: 20))
        return app
    }

    private func keep(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }

    private func row(_ app: XCUIApplication, _ name: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", name)).firstMatch
    }

    func testPickZoomAndSwitchMaps() throws {
        let app = try open()
        keep("bay-whole")
        XCTAssertTrue(app.buttons["3D"].isSelected)
        row(app, "Woodstock").tap()
        sleep(1)
        keep("bay-picked")
        let bay = app.images["bay-3d"]
        app.buttons["Zoom in"].tap()
        keep("bay-closer")
        bay.pinch(withScale: 0.5, velocity: -1)
        bay.rotate(0.6, withVelocity: 1)
        keep("bay-turned")
        bay.swipeLeft()
        keep("bay-panned")
        app.buttons["Whole bay"].tap()
        sleep(1)
        keep("bay-reset")
        app.buttons["2D"].tap()
        XCTAssertTrue(bay.waitForNonExistence(timeout: 5))
        XCTAssertTrue(app.buttons["2D"].isSelected)
        sleep(2)
        keep("map-2d")
        app.buttons["3D"].tap()
        XCTAssertTrue(bay.waitForExistence(timeout: 5))
    }
}
