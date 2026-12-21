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
        let boat = row(app, "Woodstock")
        boat.tap()
        XCTAssertTrue(boat.wait(for: \.isSelected, toEqual: true, timeout: 5))
        sleep(1)
        keep("bay-picked")
        let unselect = app.buttons["live-unselect"]
        XCTAssertTrue(unselect.exists)
        unselect.tap()
        XCTAssertTrue(unselect.waitForNonExistence(timeout: 3))
        keep("bay-unselected")
        row(app, "Woodstock").tap()
        XCTAssertTrue(unselect.waitForExistence(timeout: 3))
        row(app, "Woodstock").tap()
        XCTAssertTrue(unselect.waitForNonExistence(timeout: 3), "the row again unselects its boat")
        row(app, "Woodstock").tap()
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

    /// The Live boats sheet follows a drag on its top and rests at a stop;
    /// a tap on the handle opens it, then takes it back to part open.
    func testLiveBoatsSheetDrags() throws {
        let app = XCUIApplication()
        app.launchArguments = ["-WBDemo", "YES", "-WBOpen", "live"]
        app.launch()
        let handle = app.buttons["live-handle"]
        XCTAssertTrue(handle.waitForExistence(timeout: 10))
        let part = handle.frame.midY
        func drag(_ dy: CGFloat) {
            let from = handle.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
            from.press(forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: 0, dy: dy)), withVelocity: .slow, thenHoldForDuration: 0.3)
            _ = app.wait(for: .unknown, timeout: 1)
        }
        drag(150)
        keep("live-boats-sheet-low")
        XCTAssertGreaterThan(handle.frame.midY, part + 80)
        drag(-450)
        keep("live-boats-sheet-open")
        XCTAssertLessThan(handle.frame.midY, part - 150)
        handle.tap()
        _ = app.wait(for: .unknown, timeout: 1)
        XCTAssertEqual(handle.frame.midY, part, accuracy: 2)
        keep("live-boats-sheet-part")
    }

    /// Moving the map docks the sheet low, a picked boat docks it part open
    /// and browsing the list opens it, on both maps.
    func testTheSheetFollowsWhatTheRiderDoes() throws {
        let app = try open()
        let handle = app.buttons["live-handle"]
        func top() -> CGFloat {
            sleep(1)
            return handle.frame.midY
        }
        let part = top()
        let map = { app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.4, dy: 0.35)) }
        var opened: [CGFloat] = []
        for flat in [false, true] {
            if flat {
                app.buttons["2D"].tap()
                sleep(2)
            }
            let from = map()
            from.press(forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: 60, dy: 30)))
            XCTAssertGreaterThan(top(), part + 80, "moving the map docks the sheet low")
            keep(flat ? "sheet-2d-panned" : "sheet-3d-panned")
            handle.tap()
            XCTAssertEqual(top(), part, accuracy: 2)
            let list = handle.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).withOffset(CGVector(dx: 0, dy: 220))
            list.press(forDuration: 0.05, thenDragTo: list.withOffset(CGVector(dx: 0, dy: -120)))
            XCTAssertLessThan(top(), part - 150, "browsing the list opens it")
            opened.append(handle.frame.midY)
            keep(flat ? "sheet-2d-browsed" : "sheet-3d-browsed")
            row(app, "Woodstock").tap()
            XCTAssertEqual(top(), part, accuracy: 2, "a picked boat docks it part open")
            keep(flat ? "sheet-2d-picked" : "sheet-3d-picked")
        }
        XCTAssertEqual(opened[0], opened[1], accuracy: 2, "the same height over both maps")
    }

    /// The maintenance yard's boats lie in their berths while the map turns,
    /// and the location button centers both maps on the rider.
    func testTheYardAndTheRidersPlace() throws {
        let app = try open(["-WBFixedLocation", "37785000,-122290000,10"])
        app.buttons["Settings"].tap()
        let use = app.switches["Use my location"]
        for _ in 0..<6 where !(use.exists && use.isHittable) { app.swipeUp() }
        if use.value as? String == "0" { use.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap() }
        app.buttons["Live boats"].tap()
        sleep(2)
        keep("yard-whole-bay")
        let bay = app.images["bay-3d"]
        let boat = app.buttons.matching(NSPredicate(format: "label CONTAINS 'WETA maintenance'")).firstMatch
        for _ in 0..<8 where !(boat.exists && boat.isHittable) {
            let list = app.buttons["live-handle"].coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
                .withOffset(CGVector(dx: 0, dy: 260))
            list.press(forDuration: 0.05, thenDragTo: list.withOffset(CGVector(dx: 0, dy: -170)))
        }
        boat.tap()
        sleep(1)
        keep("yard-picked")
        bay.rotate(1.2, withVelocity: 1.5)
        sleep(1)
        keep("yard-turned")
        let locate = app.buttons["bay-locate"]
        XCTAssertTrue(locate.waitForExistence(timeout: 5), "the button is there while location is on")
        locate.tap()
        sleep(2)
        keep("yard-located")
        app.buttons["2D"].tap()
        XCTAssertTrue(locate.waitForExistence(timeout: 5), "on the 2D map too")
        locate.tap()
        sleep(3)
        keep("yard-located-2d")
        app.buttons["Whole bay"].tap()
        sleep(1)
        keep("yard-2d-whole-bay")
    }
}
