import XCTest

/// Woodstock by WhenBoat's accessibility audit, with the shared
/// AccessibilityAudit.swift: on the real bundled timetable at Tue 2027-01-05
/// 5:04 PM with 8 minutes to each dock and a 2 minute margin (as
/// WoodstockFlowTests), light and dark, default text size and AX5.
///
/// The simulator's appearance and `TEST_RUNNER_WB_A11Y_APPEARANCE` pick light or dark (see `a11yVariants`).
@MainActor
final class WoodstockAccessibilityAuditTests: XCTestCase {
    override func setUp() async throws { continueAfterFailure = true }

    private var variants: [A11yVariant] { a11yVariants }

    private func launch(_ v: A11yVariant, now: String = "2027-01-05T17:04:00-08:00", _ extra: [String] = []) -> XCUIApplication {
        a11yLaunch(
            [
                "-WBFixedNow", now, "-WBDockMinutes", "8", "-WBMarginMinutes", "2", "-WBClock", "h12", "-WBSetup", "done",
                "-WBTrackStill", "YES",
            ] + extra, v)
    }

    private func wait(_ el: XCUIElement, _ what: String, timeout: TimeInterval = 15) {
        if !el.waitForExistence(timeout: timeout) { XCTFail("never appeared: \(what)") }
    }

    private func spoken(_ app: XCUIApplication, _ prefix: String) -> XCUIElement {
        let el = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", prefix)).firstMatch
        wait(el, "`\(prefix)`")
        return el
    }

    /// Towards Oakland, then Towards Alameda: the switch is one segmented
    /// control, the panel reads the engine's spoken answer, the rows theirs.
    func testMainBothWays() throws {
        for v in variants {
            for way in ["outbound", "inbound"] {
                let app = launch(v, ["-WBWay", way])
                let answer = spoken(app, "Leave here in")
                // One segmented control; at accessibility sizes its halves stack as two buttons.
                let half = way == "outbound" ? "Towards Oakland" : "Towards Alameda"
                XCTAssertTrue(
                    v.largest ? app.buttons[half].exists : app.segmentedControls["direction"].buttons[half].isSelected,
                    "the switch names the way shown")
                if way == "outbound" {
                    XCTAssertTrue(answer.label.hasPrefix("Leave here in 12 minutes. Leave by 5:16 PM for the 5:26 PM ferry."), answer.label)
                    XCTAssertTrue(app.buttons["5:26 PM ferry, leave by 5:16 PM"].exists, "the row reads the engine's spoken form")
                }
                XCTAssertEqual(app.progressIndicators.count, 0, "the track is never a progress bar")
                XCTAssertTrue(app.buttons["Settings"].exists, "Settings is named")
                audit(app, "ws-main-\(way)@\(v.rawValue)", pages: v.largest ? 5 : 1)
                app.terminate()
            }
        }
    }

    /// Monday: no boats, no rows, no remind action.
    func testMonday() throws {
        for v in variants {
            let app = launch(v, now: "2027-01-04T09:12:00-08:00", ["-WBWay", "outbound"])
            _ = spoken(app, "No boats today")
            audit(app, "ws-monday@\(v.rawValue)", pages: v.largest ? 4 : 0)
            app.terminate()
        }
    }

    /// Standing on the Alameda dock (demo, injected location).
    func testAtTheDock() throws {
        for v in variants {
            let app = a11yLaunch(
                [
                    "-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-08T17:04:00-08:00", "-WBClock", "h12",
                    "-WBTrackStill", "YES", "-WBFixedLocation", "37791500,-122288900,10",
                ], v)
            _ = spoken(app, "Depart")  // `Departing now` at 5:04, `Departs in …` later
            audit(app, "ws-at-dock@\(v.rawValue)", pages: v.largest ? 4 : 0)
            app.terminate()
        }
    }

    func testReminderSheet() throws {
        for v in variants {
            let app = launch(v, ["-WBWay", "outbound", "-WBOpen", "reminder"])
            wait(app.buttons["Close"], "the reminder sheet")
            audit(app, "ws-reminder@\(v.rawValue)", pages: v.largest ? 6 : 2)
            app.terminate()
        }
    }

    func testSettings() throws {
        for v in variants {
            let app = launch(v, ["-WBOpen", "settings"])
            wait(app.navigationBars["Settings"], "Settings")
            audit(app, "ws-settings@\(v.rawValue)", pages: v.largest ? 14 : 6)
            let link = app.buttons["timing-memory"]
            for _ in 0..<14 where !(link.exists && link.isHittable) { app.swipeUp() }
            if link.exists {
                link.tap()
                sleep(2)
                audit(app, "ws-settings-memory@\(v.rawValue)", pages: 2)
            }
            app.terminate()
        }
    }

    func testTimetable() throws {
        for v in variants {
            let app = launch(v, ["-WBWay", "outbound", "-WBOpen", "timetable"])
            wait(app.buttons["Done"], "the timetable")
            // At AX5 the row is below the fold, and the list loads it lazily.
            if !v.largest {
                XCTAssertTrue(
                    app.collectionViews.buttons["6:10 PM ferry, leave by 6:00 PM. For the 6:30 PM ferry to San Francisco"].exists,
                    "a row with its connection reads as one element")
            }
            expectTimetableTitleOnOneLine(app, v)
            audit(app, "ws-timetable@\(v.rawValue)", pages: v.largest ? 8 : 4)
            app.terminate()
        }
    }

    func testSetup() throws {
        for v in variants {
            let app = a11yLaunch(
                [
                    "-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-08T17:04:00-08:00", "-WBClock", "h12", "-WBSetup",
                    "ask",
                ], v)
            sleep(4)
            XCTAssertFalse(app.segmentedControls["direction"].exists, "the screen underneath is out of reach")
            XCTAssertFalse(app.buttons["Live boat"].exists, "and its tab bar")
            audit(app, "ws-setup@\(v.rawValue)", pages: v.largest ? 3 : 0)
            app.terminate()
        }
    }
}
