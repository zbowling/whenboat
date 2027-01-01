import XCTest

/// WhenBoat's accessibility audit: every screen in demo mode at the
/// screenshot instant (Mon 2026-12-07 4:48 PM unless a case says otherwise),
/// light and dark, at the default text size and at AX5, through
/// `performAccessibilityAudit` (every audit type) and the label checks in
/// AccessibilityAudit.swift. Known findings are expected failures under
/// their ids (`A11yFindings.known`); anything else fails.
///
/// The simulator's appearance and `TEST_RUNNER_WB_A11Y_APPEARANCE` pick light or dark (see `a11yVariants`).
/// Run by apple/scripts/accessibility-audit.sh on a fresh simulator.
@MainActor
final class AccessibilityAuditTests: XCTestCase {
    /// About 1.7 km from the demo San Francisco terminal (DemoTravel.bayLocation).
    static let nearby = "37780000,-122396000,10"
    /// On the demo San Francisco terminal (TravelBundle's demo coordinates).
    static let atTerminal = "37795500,-122393700,10"

    override func setUp() async throws { continueAfterFailure = true }

    private var variants: [A11yVariant] { a11yVariants }

    private func launch(_ v: A11yVariant, at time: String = "16:48:00", _ extra: [String] = []) -> XCUIApplication {
        a11yLaunch(
            ["-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T\(time)-08:00", "-WBClock", "h12", "-WBTrackStill", "YES"]
                + extra, v)
    }

    private func wait(_ el: XCUIElement, _ what: String, timeout: TimeInterval = 15) {
        if !el.waitForExistence(timeout: timeout) { XCTFail("never appeared: \(what)") }
    }

    private func panel(_ app: XCUIApplication, _ prefix: String) -> XCUIElement {
        let el = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", prefix)).firstMatch
        wait(el, "the answer `\(prefix)`")
        return el
    }

    /// Opens the parking line's details. A tap on a line still under the tab bar opens nothing: scroll on and tap again.
    @discardableResult
    private func openDetails(_ app: XCUIApplication, _ id: String) -> XCUIElement {
        let line = app.buttons[id]
        wait(line, id)
        for _ in 0..<12 {
            if line.isHittable { line.tap() }
            if line.value as? String == "Expanded" { return line }
            app.swipeUp(velocity: .slow)
        }
        XCTFail("\(id) never opened")
        return line
    }

    /// Drags until the element's top is within 12 pt of `top`. The hold ends each drag at rest.
    private func scroll(_ app: XCUIApplication, _ el: XCUIElement, toTop top: CGFloat) {
        let middle = app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        for _ in 0..<12 {
            let off = el.frame.minY - top
            if abs(off) <= 12 { return }
            middle.press(
                forDuration: 0.05, thenDragTo: middle.withOffset(CGVector(dx: 0, dy: -max(-300, min(300, off)))), withVelocity: .slow,
                thenHoldForDuration: 0.3)
        }
        XCTFail("never scrolled to \(top): \(el.frame)")
    }

    // MARK: Main screen

    /// 4:48 PM, location off: the panel is one element that reads the
    /// engine's spoken answer, the rows read `5:20 PM ferry, leave by 5:00 PM`,
    /// the track is no element and never a progress bar.
    func testMain() throws {
        for v in variants {
            let app = launch(v)
            let answer = panel(app, "Leave here in 12 minutes.")
            XCTAssertEqual(
                answer.label, "Leave here in 12 minutes. Leave by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM.",
                "the panel reads the engine's spoken answer, nothing more")
            XCTAssertEqual(app.progressIndicators.count, 0, "the track is never a progress bar")
            expectRows(app, ["5:20 PM ferry, leave by 5:00 PM", "6:05 PM ferry, leave by 5:45 PM"])
            expectRoute(app)
            expectIconButtons(app)
            audit(app, "main@\(v.rawValue)", pages: v.largest ? 4 : 1)
            app.terminate()
        }
    }

    /// A rider who drives, with an invented live count: the parking line under the answer, its details open.
    func testMainParking() throws {
        for v in variants {
            let app = launch(v, ["-WBGettingThere", "drive", "-WBDemoParking", "live"])
            let line = openDetails(app, "parking-line")
            XCTAssertTrue(line.label.hasPrefix("Parking: 32 spaces open"), line.label)
            audit(app, "main-parking@\(v.rawValue)", pages: v.largest ? 5 : 1)
            XCTAssertEqual(
                app.buttons["parking-line"].value as? String, "Expanded", "the audit changes the text size: the details stay open")
            app.terminate()
        }
    }

    /// Invented passenger counts: how full the boat usually is, its past trips open.
    func testMainHowFull() throws {
        for v in variants {
            let app = launch(v, ["-WBDemoBusy", "YES", "-WBDemoBoats", "YES"])
            let section = openDetails(app, "how-full")
            XCTAssertTrue(section.label.hasPrefix("On past Mondays, Demo, Usually"), section.label)
            audit(app, "main-how-full@\(v.rawValue)", pages: v.largest ? 5 : 1)
            app.terminate()
        }
    }

    /// Boats known: the answer names its likely boat, a button of its own after the panel's sentence.
    func testMainLikelyBoat() throws {
        for v in variants {
            let app = launch(v, ["-WBDemoBoats", "YES"])
            let boat = app.buttons["panel-boat"]
            wait(boat, "the likely boat")
            XCTAssertTrue(boat.label.hasPrefix("Likely boat: "), boat.label)
            audit(app, "main-likely-boat@\(v.rawValue)", pages: v.largest ? 5 : 1)
            app.terminate()
        }
    }

    /// The usual levels: the bar and the hour chart in the details, and the lot's words on the timetable.
    func testParkingUsualLevels() throws {
        for v in variants {
            let usual = ["-WBGettingThere", "drive", "-WBDemoParking", "usual"]
            let main = launch(v, usual)
            let line = openDetails(main, "parking-line")
            audit(main, "main-parking-usual@\(v.rawValue)", pages: v.largest ? 5 : 1)
            XCTAssertEqual(
                main.buttons["parking-line"].value as? String, "Expanded", "the audit changes the text size: the details stay open")
            // The pages above stop short of the chart at the largest size.
            let chart = main.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "5:00 PM, full")).firstMatch
            wait(chart, "the hour chart")
            if v.largest {
                let top = main.windows.firstMatch.frame.height / 4
                for _ in 0..<12 where chart.frame.minY > top { main.swipeUp(velocity: .slow) }
            } else {
                // Just under the status bar, with the panel's buttons past the edge: only the wave is behind
                // the bar. A line of text cut off there can fail the audit without being named.
                scroll(main, line, toTop: 70)
                XCTAssertLessThan(chart.frame.maxY, main.tabBars.firstMatch.frame.minY, "the chart is on screen")
            }
            audit(main, "main-parking-chart@\(v.rawValue)")
            main.terminate()
            let timetable = launch(v, usual + ["-WBOpen", "timetable"])
            wait(timetable.descendants(matching: .any)["timetable-lot-full"].firstMatch, "the lot's heading")
            audit(timetable, "timetable-parking@\(v.rawValue)")
            timetable.terminate()
        }
    }

    /// 5:12 PM: `5:20 likely boarding` under the wave is part of the hidden
    /// track; only the panel says it, after the notes.
    func testMainBoarding() throws {
        for v in variants {
            let app = launch(v, at: "17:12:00")
            let answer = panel(app, "Leave here in 33 minutes.")
            XCTAssertTrue(answer.label.hasSuffix("The 5:20 PM ferry is likely boarding."), answer.label)
            XCTAssertFalse(app.staticTexts["5:20 likely boarding"].exists, "the visible caption is not its own element")
            audit(app, "main-boarding@\(v.rawValue)")
            app.terminate()
        }
    }

    /// Location on, 1.7 km away: `Leave here by`, and the mode row on screen.
    func testMainLocationOn() throws {
        for v in variants {
            let app = launch(v, ["-WBFixedLocation", Self.nearby])
            _ = panel(app, "Leave here in 33 minutes.")
            wait(app.segmentedControls["getting-there"], "the mode row")
            audit(app, "main-location@\(v.rawValue)", pages: v.largest ? 4 : 1)
            app.terminate()
        }
    }

    /// Location on, standing at the terminal: `Departs in …`.
    func testMainAtTerminal() throws {
        for v in variants {
            let app = launch(v, ["-WBFixedLocation", Self.atTerminal])
            _ = panel(app, "Departs in")
            audit(app, "main-at-terminal@\(v.rawValue)", pages: v.largest ? 4 : 1)
            app.terminate()
        }
    }

    /// While On my way runs: FROM and TO are plain text, with no flip button.
    func testMainWhileATripRuns() throws {
        for v in variants {
            let app = launch(v, at: "16:58:00", ["-WBDemoLive", "trip", "-WBDemoTrip", "onTrack"])
            _ = panel(app, "Leave")
            wait(app.buttons["clock-stop-trip"], "the running trip")
            XCTAssertTrue(app.staticTexts["route-from"].exists && app.staticTexts["route-to"].exists, "FROM and TO are text")
            XCTAssertFalse(app.buttons["Switch direction"].exists, "no flip button")
            audit(app, "main-trip-runs@\(v.rawValue)", pages: v.largest ? 4 : 1)
            app.buttons["clock-stop-trip"].tap()
            wait(app.buttons["Switch direction"], "the flip button after the trip")
            app.terminate()
        }
    }

    /// 8:30 PM, San Francisco → Alameda Seaplane: `No more boats today`.
    func testMainNoMoreBoats() throws {
        for v in variants {
            let app = launch(v, at: "20:30:00", ["-WBOpenURL", "whenboat://board?from=sf-ferry-building&to=alameda-seaplane"])
            _ = panel(app, "No more boats today.")
            audit(app, "main-no-more-boats@\(v.rawValue)", pages: v.largest ? 3 : 2)
            app.terminate()
        }
    }

    /// the WhenBoat advisory banner over the panel, and its list.
    func testMainAdvisory() throws {
        for v in variants {
            let app = launch(v, ["-WBDemoAdvisory", "YES"])
            wait(
                app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'WhenBoat advisory'")).firstMatch,
                "the advisory banner")
            audit(app, "main-advisory@\(v.rawValue)")
            app.terminate()
            let list = launch(v, ["-WBDemoAdvisory", "YES", "-WBOpen", "notices"])
            sleep(3)
            audit(list, "notices@\(v.rawValue)", pages: 2)
            list.terminate()
        }
    }

    // MARK: Trip picker and setup

    func testRoutePicker() throws {
        for v in variants {
            let from = launch(v, ["-WBOpen", "route"])
            wait(from.navigationBars["Change your trip"], "Change your trip")
            audit(from, "route-from@\(v.rawValue)", pages: 3, list: from.collectionViews["terminal-list"])
            from.terminate()
            let to = launch(v, ["-WBOpen", "route-to"])
            wait(to.navigationBars["Ferry to"], "Ferry to")
            audit(to, "route-to@\(v.rawValue)", pages: 2, list: to.collectionViews["terminal-list"])
            to.terminate()
        }
    }

    func testSetup() throws {
        for v in variants {
            let app = launch(v, ["-WBSetup", "ask", "-WBFixedLocation", "denied"])
            wait(app.buttons["setup-use-location"], "the ask")
            audit(app, "setup-ask@\(v.rawValue)", pages: v.largest ? 3 : 0)
            app.buttons["setup-use-location"].tap()
            wait(app.staticTexts["Where do you catch the boat?"], "the list")
            audit(app, "setup-list@\(v.rawValue)", pages: 3)
            app.terminate()
        }
    }

    func testWelcome() throws {
        for v in variants {
            for step in ["ferries", "clips", "news"] {
                let app = launch(v, ["-WBWelcome", step, "-WBDemoRouteAlerts", "YES"])
                wait(app.buttons[step == "clips" ? "welcome-done" : "welcome-not-now"], step)
                // The sheet scrolls only at the largest size: before that, a swipe moves the main screen behind it.
                audit(
                    app, "welcome-\(step)@\(v.rawValue)", pages: v.largest ? 3 : step == "news" ? 0 : 1,
                    sheet: step == "news" ? app.descendants(matching: .any)["welcome-news"].firstMatch : nil)
                app.terminate()
            }
        }
    }

    // MARK: Sheets

    func testSettings() throws {
        for v in variants {
            let app = launch(v, ["-WBOpen", "settings"])
            wait(app.navigationBars["Settings"], "Settings")
            audit(app, "settings@\(v.rawValue)", pages: v.largest ? 14 : 6)
            app.terminate()
        }
    }

    func testSettingsPages() throws {
        for v in variants {
            for (id, name) in [("timing-memory", "settings-memory"), ("settings-privacy", "settings-privacy")] {
                let app = launch(v, ["-WBOpen", "settings"])
                wait(app.navigationBars["Settings"], "Settings")
                let link = app.buttons[id]
                for _ in 0..<14 where !(link.exists && link.isHittable) { app.swipeUp() }
                link.tap()
                sleep(2)
                audit(app, "\(name)@\(v.rawValue)", pages: v.largest ? 6 : 2)
                app.terminate()
            }
        }
    }

    func testReminderSheet() throws {
        for v in variants {
            let app = launch(v, ["-WBOpen", "reminder"])
            wait(app.buttons["Close"], "the reminder sheet")
            audit(app, "reminder@\(v.rawValue)", pages: v.largest ? 6 : 2)
            app.terminate()
        }
    }

    /// The full timetable: rows read the engine's spoken form, section
    /// headers are headings (the trait audit), nothing clips at AX5.
    func testTimetable() throws {
        for v in variants {
            let app = launch(v, ["-WBOpen", "timetable"])
            wait(app.buttons["Done"], "the timetable")
            let row = app.collectionViews.buttons.matching(NSPredicate(format: "label BEGINSWITH '5:20 PM ferry'")).firstMatch
            wait(row, "the 5:20's row")
            XCTAssertTrue(row.label.hasPrefix("5:20 PM ferry, leave by 5:00 PM"), row.label)
            expectTimetableTitleOnOneLine(app, v)
            expectDemoMarkerPinned(app)
            audit(app, "timetable@\(v.rawValue)", pages: v.largest ? 8 : 4)
            // Still on screen once the list has scrolled (invariant 6): pinned above the list at every size.
            expectDemoMarkerPinned(app)
            app.terminate()
        }
    }

    // MARK: Outside the app

    /// The On my way Live Activity on the Lock Screen and in the expanded
    /// Dynamic Island, through SpringBoard: what VoiceOver reads there is
    /// printed (`WBA11Y-SURFACE`), and SpringBoard's audit is kept to the
    /// activity's own elements. Runs on request (`TEST_RUNNER_WB_A11Y_SURFACES=1`),
    /// light only: it locks the simulator.
    func testLiveActivity() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["WB_A11Y_SURFACES"] == "1", "set TEST_RUNNER_WB_A11Y_SURFACES=1")
        for v in variants where !v.dark {
            let app = launch(v, at: "16:58:00", ["-WBDemoLive", "trip", "-WBDemoTrip", "onTrack"])
            _ = panel(app, "Leave")
            sleep(4)
            let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
            XCUIDevice.shared.press(.home)
            sleep(2)
            XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton"))
            sleep(2)
            XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton"))
            sleep(3)
            for label in ["Always Allow", "Allow"] where springboard.buttons[label].waitForExistence(timeout: 2) {
                springboard.buttons[label].tap()
                sleep(2)
                break
            }
            auditSurface(springboard, "live-activity-lock@\(v.rawValue)")
            XCUIDevice.shared.press(.home)
            sleep(2)
            XCUIDevice.shared.press(.home)
            sleep(4)
            springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.028)).press(forDuration: 1.5)
            sleep(2)
            auditSurface(springboard, "live-activity-island@\(v.rawValue)")
            XCUIDevice.shared.press(.home)
            app.terminate()
        }
    }

    /// SpringBoard's elements that are WhenBoat's (their words are the engine's),
    /// and the audit's issues on them or inside their frames.
    private func auditSurface(_ springboard: XCUIApplication, _ screen: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = "a11y-\(screen)"
        shot.lifetime = .keepAlways
        add(shot)
        let ours = NSPredicate(
            format:
                "label CONTAINS 'ferry' OR label CONTAINS 'Leave' OR label CONTAINS 'WhenBoat' OR label CONTAINS 'minute' OR label CONTAINS 'Demo' OR label CONTAINS 'San Francisco' OR label CONTAINS 'Alameda'"
        )
        var frames: [CGRect] = []
        for el in springboard.descendants(matching: .any).matching(ours).allElementsBoundByIndex where el.exists {
            frames.append(el.frame)
            print("WBA11Y-SURFACE \(screen) type=\(el.elementType.rawValue) frame=\(Self.describe(el.frame)) label=\(el.label)")
        }
        XCTAssertFalse(frames.isEmpty, "\(screen): the activity is on screen")
        let area = frames.reduce(CGRect.null) { $0.union($1) }
        do {
            try springboard.performAccessibilityAudit(for: .all) { issue in
                guard let el = issue.element, area.insetBy(dx: -8, dy: -8).contains(el.frame) || el.label.contains("ferry") else {
                    return true
                }
                print(
                    "WBA11Y-SURFACE-ISSUE \(screen) [\(Self.name(issue.auditType))] \(el.label) \(Self.describe(el.frame)): \(issue.compactDescription)"
                )
                return true
            }
        } catch {
            print("WBA11Y-SURFACE-ISSUE \(screen) the audit failed: \(error)")
        }
    }

    // MARK: Shared expectations

    /// Each row is one button whose label starts with the engine's spoken row.
    private func expectRows(_ app: XCUIApplication, _ starts: [String]) {
        for start in starts {
            let row = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", start)).firstMatch
            XCTAssertTrue(row.exists, "a row reads `\(start)…`")
        }
    }

    /// The route is one element: `From …, to …`.
    private func expectRoute(_ app: XCUIApplication) {
        let from = app.buttons["route-from"]
        XCTAssertTrue(from.exists, "the From stop")
        XCTAssertTrue(from.label.contains("San Francisco Ferry Building"), from.label)
    }

    /// Icon-only buttons are named for what they do.
    private func expectIconButtons(_ app: XCUIApplication) {
        XCTAssertTrue(app.buttons["Settings"].exists, "Settings")
    }
}
