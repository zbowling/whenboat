import XCTest

/// The Live boats tab's two maps on a running feed. Demo mode never asks for
/// positions, so this needs an API (`WB_API_BASE` at build time) and runs only
/// with `TEST_RUNNER_WB_LIVE=1`.
@MainActor final class LiveBoatsTests: XCTestCase {
    private func open(_ extra: [String] = [], live: Bool = true) throws -> XCUIApplication {
        guard ProcessInfo.processInfo.environment["WB_LIVE"] == "1" else { throw XCTSkip("needs a live feed") }
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-WBSetup", "done"] + (live ? ["-WBOpen", "live"] : []) + extra
        app.launch()
        if live { XCTAssertTrue(app.images["bay-3d"].waitForExistence(timeout: 20)) }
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

    /// The name of the first boat listed under way, else of the first listed.
    private func boat(_ app: XCUIApplication) -> String {
        let rows = app.scrollViews.buttons.matching(NSPredicate(format: "label CONTAINS ', '"))
        let moving = rows.matching(NSPredicate(format: "label ENDSWITH ' kn'")).firstMatch
        let row = moving.exists ? moving : rows.firstMatch
        return String(row.label.prefix { $0 != "," })
    }

    /// The answer's likely boat opens the tab on that boat, or says it isn't reporting. Skipped while no boat is likely.
    func testTheAnswersBoatIsFound() throws {
        let app = try open(live: false)
        let link = app.buttons["panel-boat"]
        guard link.waitForExistence(timeout: 20) else { throw XCTSkip("no likely boat for the next ferry now") }
        let name = String(link.label.dropFirst("Likely boat: ".count))
        keep("answer-boat")
        link.tap()
        let entry = row(app, name + ",")
        let missing = app.staticTexts["live-missing"]
        let settled = XCTNSPredicateExpectation(
            predicate: NSPredicate { _, _ in missing.exists || (entry.exists && entry.isSelected) }, object: nil)
        XCTAssertEqual(XCTWaiter.wait(for: [settled], timeout: 30), .completed)
        sleep(2)
        keep("answer-boat-found")
    }

    func testPickZoomAndSwitchMaps() throws {
        let app = try open()
        let name = boat(app)
        keep("bay-whole")
        XCTAssertTrue(app.buttons["3D"].isSelected)
        let entry = row(app, name + ",")
        entry.tap()
        XCTAssertTrue(entry.wait(for: \.isSelected, toEqual: true, timeout: 5))
        sleep(1)
        keep("bay-picked")
        let unselect = app.buttons["live-unselect"]
        XCTAssertTrue(unselect.exists)
        unselect.tap()
        XCTAssertTrue(unselect.waitForNonExistence(timeout: 3))
        keep("bay-unselected")
        row(app, name + ",").tap()
        XCTAssertTrue(unselect.waitForExistence(timeout: 3))
        row(app, name + ",").tap()
        XCTAssertTrue(unselect.waitForNonExistence(timeout: 3), "the row again unselects its boat")
        row(app, name + ",").tap()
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

    /// The 3D map draws straight down, and past it, where the tilt stops.
    func testTheMapTiltsStraightDown() throws {
        let app = try open()
        row(app, boat(app) + ",").tap()
        // With the view kept on the boat, one finger tilts the map.
        let pin = app.buttons["bay-keep"]
        XCTAssertTrue(pin.waitForExistence(timeout: 5))
        if !pin.isSelected { pin.tap() }
        let from = app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.75, dy: 0.2))
        for _ in 0..<3 { from.press(forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: 0, dy: 220))) }
        sleep(1)
        XCTAssertEqual(app.state, .runningForeground)
        XCTAssertTrue(app.images["bay-3d"].exists)
        keep("bay-straight-down")
    }

    /// On both maps a tap on a boat picks it, a tap on open water unselects
    /// it, and so does `Whole bay`.
    func testTapsOnTheMaps() throws {
        let app = try open()
        let name = boat(app)
        let unselect = app.buttons["live-unselect"]
        func at(_ p: CGPoint) -> XCUICoordinate {
            app.windows.firstMatch.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: p.x, dy: p.y))
        }

        // The 3D map centers a picked boat; its left edge, halfway down, is clear of it.
        row(app, name + ",").tap()
        XCTAssertTrue(unselect.waitForExistence(timeout: 3))
        sleep(1)
        let sheet = app.buttons["live-handle"].frame
        at(CGPoint(x: sheet.width * 0.12, y: sheet.minY * 0.75)).tap()
        XCTAssertTrue(unselect.waitForNonExistence(timeout: 3), "a tap on open water unselects")
        keep("bay-water-tapped")
        row(app, name + ",").tap()
        XCTAssertTrue(unselect.waitForExistence(timeout: 3))
        app.buttons["Whole bay"].tap()
        XCTAssertTrue(unselect.waitForNonExistence(timeout: 3), "Whole bay unselects")

        app.buttons["2D"].tap()
        sleep(3)
        // On the map a boat's label is its name alone.
        let names = Set(app.scrollViews.buttons.allElementsBoundByIndex.map { String($0.label.prefix { $0 != "," }) })
        let marks = app.descendants(matching: .any).matching(NSPredicate(format: "label IN %@", names)).allElementsBoundByIndex
            .map { ($0.label, $0.frame) }
        if marks.isEmpty { add(XCTAttachment(string: app.debugDescription)) }
        let area = CGRect(x: 30, y: 180, width: sheet.width - 60, height: sheet.minY - 220)
        let middle = { (f: CGRect) in CGPoint(x: f.midX, y: f.midY) }
        let mark = try XCTUnwrap(marks.first { $0.0 == name && area.contains(middle($0.1)) } ?? marks.first { area.contains(middle($0.1)) })
        at(middle(mark.1)).tap()
        XCTAssertTrue(unselect.waitForExistence(timeout: 3), "a tap on a boat picks it")
        sleep(2)
        XCTAssertTrue(unselect.exists, "and it stays picked")
        keep("map-2d-picked")
        let spots = stride(from: area.minY, to: area.maxY, by: 20).flatMap { y in
            stride(from: area.minX, to: area.maxX, by: 20).map { CGPoint(x: $0, y: y) }
        }
        let water = try XCTUnwrap(spots.first { p in marks.allSatisfy { hypot($0.1.midX - p.x, $0.1.midY - p.y) > 70 } })
        at(water).tap()
        XCTAssertTrue(unselect.waitForNonExistence(timeout: 3), "a tap on none unselects on the 2D map too")
        keep("map-2d-water-tapped")
    }

    /// The share sheet stays while new reports redraw the boat's row under it.
    func testTheShareSheetStaysThroughNewReports() throws {
        let app = try open()
        row(app, boat(app) + ",").tap()
        let share = app.buttons["live-share"]
        XCTAssertTrue(share.waitForExistence(timeout: 5))
        share.tap()
        let close = app.buttons["Close"]
        XCTAssertTrue(close.waitForExistence(timeout: 5))
        XCTAssertFalse(close.waitForNonExistence(timeout: 40), "it stays through two reports")
        keep("share-sheet-kept")
        close.tap()
        XCTAssertTrue(close.waitForNonExistence(timeout: 5))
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
            from.press(
                forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: 0, dy: dy)), withVelocity: .slow, thenHoldForDuration: 0.3)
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

    /// On an unfolded iPhone or an iPad the list is a sheet where a sidebar
    /// would hide the map, and a sidebar once the screen is wide enough.
    func testTheListFitsTheWidth() throws {
        let app = XCUIApplication()
        app.launchArguments = ["-WBDemo", "YES", "-WBOpen", "live"]
        app.launch()
        let window = app.windows.firstMatch
        XCTAssertTrue(window.waitForExistence(timeout: 10))
        try XCTSkipIf(min(window.frame.width, window.frame.height) < 600, "a phone always has the sheet")
        defer { XCUIDevice.shared.orientation = .portrait }
        for (turned, name) in [(UIDeviceOrientation.portrait, "upright"), (.landscapeLeft, "sideways"), (.portrait, "upright-again")] {
            XCUIDevice.shared.orientation = turned
            sleep(2)
            keep("live-boats-list-\(name)")
            XCTAssertEqual(app.buttons["live-handle"].exists, window.frame.width < 720, "\(name): \(window.frame.size)")
        }
    }

    /// Moving the map docks the sheet low, a picked boat docks it part open
    /// and browsing the list opens it, on both maps.
    func testTheSheetFollowsWhatTheRiderDoes() throws {
        let app = try open()
        let name = boat(app)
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
            row(app, name + ",").tap()
            XCTAssertEqual(top(), part, accuracy: 2, "a picked boat docks it part open")
            keep(flat ? "sheet-2d-picked" : "sheet-3d-picked")
            // The row again would unselect it, so each pass of the loop starts with no boat picked.
            app.buttons["live-unselect"].tap()
        }
        XCTAssertEqual(opened[0], opened[1], accuracy: 2, "the same height over both maps")
    }

    /// The maintenance yard's boats lie in their berths while the map turns,
    /// and the location button centers both maps on the rider.
    func testTheYardAndTheRidersPlace() throws {
        let app = try open(["-WBFixedLocation", "37785000,-122290000,10"])
        app.buttons["Settings"].firstMatch.tap()
        let use = app.switches["Use my location"]
        for _ in 0..<6 where !(use.exists && use.isHittable) { app.swipeUp() }
        if use.value as? String == "0" { use.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap() }
        app.buttons["Live boats"].firstMatch.tap()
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
