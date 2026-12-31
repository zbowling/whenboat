import XCTest

/// The parking line under the answer (docs/flows/parking.md), in demo mode at
/// 4:48 PM on Mon 2026-12-07 with an invented lot at San Francisco
/// (`-WBDemoParking rules|live|usual`). The simulator's own appearance and text size apply.
@MainActor
final class ParkingTests: XCTestCase, UITestSupport {
    override func setUp() async throws { continueAfterFailure = false }

    private func launch(_ parking: String?, way: String = "drive", _ more: [String] = []) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments =
            [
                "-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBClock", "h12",
                "-WBTrackStill", "YES", "-WBGettingThere", way,
            ] + (parking.map { ["-WBDemoParking", $0] } ?? []) + more
        app.launch()
        return app
    }

    private func line(_ app: XCUIApplication) -> XCUIElement {
        let line = app.buttons["parking-line"]
        XCTAssertTrue(line.waitForExistence(timeout: 15))
        scroll(app, to: line)
        return line
    }

    func testATapOpensTheDetailsUnderTheAnswer() {
        let app = launch("rules")
        let line = line(app)
        XCTAssertTrue(line.label.hasPrefix("Parking: $3 a day today"), line.label)
        XCTAssertFalse(line.label.contains("Demo"), line.label)
        XCTAssertEqual(line.value as? String, "Collapsed")
        XCTAssertGreaterThanOrEqual(line.frame.height, 43.5)
        XCTAssertFalse(element(app, "How to pay").exists)
        attach(app, "parking-closed")
        line.tap()
        XCTAssertEqual(line.value as? String, "Expanded")
        for words in ["Price", "How to pay", "Text PARK to 00000, zone ID DEMO", "Spaces", "How full", "No current parking data"] {
            XCTAssertTrue(element(app, words).waitForExistence(timeout: 5), words)
        }
        let source = app.descendants(matching: .any)["parking-source"].firstMatch
        XCTAssertTrue(source.exists)
        XCTAssertGreaterThanOrEqual(source.frame.height, 43.5)
        attach(app, "parking-open")
        scroll(app, to: source)
        attach(app, "parking-open-end")
        for _ in 0..<12 where !line.isHittable { app.swipeDown(velocity: .slow) }
        line.tap()
        XCTAssertFalse(element(app, "How to pay").exists)
    }

    func testAnInventedCountIsMarkedDemo() {
        let app = launch("live")
        let line = line(app)
        XCTAssertTrue(line.label.hasPrefix("Parking: 32 spaces open"), line.label)
        XCTAssertTrue(line.label.hasSuffix(", Demo"), line.label)
        attach(app, "parking-live-closed")
        line.tap()
        XCTAssertTrue(element(app, "How full").waitForExistence(timeout: 5))
        attach(app, "parking-live-open")
    }

    /// The bar is beside the words, and the hour chart is heard as the engine's words.
    func testTheUsualLevelIsABarAndADayByTheHour() {
        let app = launch("usual")
        let line = line(app)
        XCTAssertTrue(line.label.hasPrefix("Parking: usually almost full, Usually full from 5:40 PM"), line.label)
        XCTAssertTrue(line.label.hasSuffix(", Demo"), line.label)
        attach(app, "parking-usual-closed")
        line.tap()
        for words in ["You get there about", "Counted on 8 days", "4:00 PM, almost full. 5:00 PM, full"] {
            XCTAssertTrue(element(app, words).waitForExistence(timeout: 5), words)
        }
        attach(app, "parking-usual-open-top")
        scroll(app, to: app.descendants(matching: .any)["parking-source"].firstMatch)
        attach(app, "parking-usual-open")
    }

    /// Each boat of the counted day says how full the lot usually is, under the first full one's heading.
    func testTheTimetableSaysWhenTheLotFillsUp() {
        let app = launch("usual", ["-WBOpen", "timetable"])
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 15))
        let row = { (words: String) in
            app.buttons.matching(NSPredicate(format: "label CONTAINS '5:20 PM ferry' AND label CONTAINS %@", words)).firstMatch
        }
        XCTAssertTrue(row("Parking: usually almost full").waitForExistence(timeout: 5))
        let full = app.descendants(matching: .any)["timetable-lot-full"].firstMatch
        XCTAssertTrue(full.waitForExistence(timeout: 5))
        XCTAssertEqual(full.label, "Lot usually full from 5:40 PM")
        XCTAssertTrue(app.descendants(matching: .any)["timetable-parking-demo"].firstMatch.exists)
        attach(app, "parking-usual-timetable")
    }

    /// The answer and its rows are there, and no line, for a rider who walks or a service without parking.
    func testNoLineWithoutADriveOrAList() {
        for (parking, way) in [("rules", "walk"), (nil, "drive")] as [(String?, String)] {
            let app = launch(parking, way: way)
            XCTAssertTrue(app.buttons["remind-me"].waitForExistence(timeout: 15))
            XCTAssertFalse(app.buttons["parking-line"].exists, way)
            app.terminate()
        }
    }
}
