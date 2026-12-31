import XCTest

/// WhenBoat's timetable when the pair is the water shuttle towards Oakland
/// (docs/domain/connections.md, Where it shows), on the real bundled
/// timetable at Tue 2027-01-05 5:04 PM: the engine's note once at the top
/// of the list, and the 6:10's line heard inside its row after the leave-by. Every
/// other pair has neither. Opened as a tapped alert would (`-WBOpenURL`), so
/// nothing is persisted.
@MainActor
final class TimetableConnectionTests: XCTestCase, UITestSupport {
    override func setUp() async throws { continueAfterFailure = false }

    /// `near`: a rider with location on, on foot at this place, so the rows have a leave-by.
    private func openTimetable(from: String, to: String, near: String? = nil) -> XCUIApplication {
        let app = XCUIApplication()
        var pinned = ["-WBFixedNow", "2027-01-05T17:04:00-08:00", "-WBClock", "h12"]
        if let near {
            pinned += ["-WBFixedLocation", near, "-WBGettingThere", "walk"]
            app.launchArguments = pinned + ["-WBSetup", "ask"]
            app.launch()
            let ask = app.buttons["setup-use-location"]
            XCTAssertTrue(ask.waitForExistence(timeout: 15), "the first-run ask")
            ask.tap()
            XCTAssertTrue(app.buttons["route-from"].waitForExistence(timeout: 30), "the main screen once the terminal is found")
            app.terminate()
        }
        app.launchArguments = pinned + ["-WBOpenURL", "whenboat://sailing/x?from=\(from)&to=\(to)"]
        app.launch()
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 10), "the timetable sheet")
        return app
    }

    func testTheShuttleTowardsOaklandNamesTheFerry() throws {
        let app = openTimetable(from: "alameda-bohol-circle", to: "jack-london-water-shuttle", near: "37788000,-122278500,10")
        XCTAssertTrue(app.staticTexts["Alameda Bohol Circle → Jack London Water Shuttle"].exists, "the shuttle pair")
        let note = app.staticTexts["timetable-connections-note"].firstMatch  // twice on iPad: the sheet and the column
        XCTAssertTrue(note.exists, "the note at the top of the list")
        XCTAssertEqual(note.label, "WhenBoat's connections, from the timetable. Not guaranteed.")
        let row = app.collectionViews.buttons.matching(
            NSPredicate(format: "label BEGINSWITH '6:10 PM ferry, leave by ' AND label ENDSWITH '. For the 6:30 PM ferry to San Francisco'")
        ).firstMatch
        XCTAssertTrue(row.exists, "the line is part of the row's one element")
        attach(app, "timetable-shuttle-connections")

        // Behind the sheet: on iPhone the main screen's rows never carry a
        // line; on iPad the right-hand column is this same timetable.
        app.buttons["Done"].tap()
        XCTAssertTrue(app.buttons["Done"].waitForNonExistence(timeout: 5))
        let lines = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'For the '"))
        if UIDevice.current.userInterfaceIdiom == .phone {
            XCTAssertEqual(lines.count, 0, "no line on the main screen")
        } else {
            XCTAssertGreaterThan(lines.count, 0, "the right-hand column's timetable")
        }
        attach(app, "timetable-shuttle-connections-behind")
    }

    func testOtherPairsHaveNoConnections() throws {
        for (from, to) in [("jack-london-water-shuttle", "alameda-bohol-circle"), ("oakland", "sf-ferry-building")] {
            let app = openTimetable(from: from, to: to)
            XCTAssertTrue(app.collectionViews.buttons.firstMatch.waitForExistence(timeout: 5), "\(from) → \(to) has rows")
            XCTAssertFalse(app.staticTexts["timetable-connections-note"].exists, "\(from) → \(to): no note")
            let line = NSPredicate(format: "label CONTAINS 'For the ' OR label CONTAINS 'After the '")
            // In the list only: the answer behind the sheet can say `For the 5:15 PM ferry` too.
            XCTAssertEqual(app.collectionViews.descendants(matching: .any).matching(line).count, 0, "\(from) → \(to): no line")
            app.terminate()
        }
    }
}
