import XCTest

/// Boat progress on the answer panel (DRAFT spec,
/// docs/design/studies/motion/spec-draft.md): the track's key states in demo
/// mode at fixed instants, the ambient frozen at phase 0 and nothing entering
/// (`-WBTrackStill YES`, Debug), as screenshots. The panel stays one element
/// that speaks the engine's words (`track.panelSpoken`: the answer, plus `The
/// 5:20 PM ferry is likely boarding` while the timetable says so); the track
/// itself is never an element and never a progress bar. Run by
/// apple/scripts/track-screenshots.sh on fresh simulators (light, then dark).
@MainActor
final class TrackTests: XCTestCase {
    override func setUp() async throws { continueAfterFailure = false }

    private func launch(_ time: String, _ extra: [String] = [], clock: String = "h12", still: Bool = true) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments =
            ["-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T\(time)-08:00", "-WBClock", clock]
            + (still ? ["-WBTrackStill", "YES"] : []) + extra
        app.launch()
        return app
    }

    /// 4:48 PM, `Leave in 12 min`: the 5:20 twelve steps before the buoy, the
    /// pier ahead of the berth. The panel speaks the answer as before.
    func testLeaveSoon() throws {
        let app = launch("16:48:00")
        let panel = answer(app, "Leave in 12 minutes. Leave by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM.")
        XCTAssertFalse(panel.label.contains("likely boarding"))
        expectTheTrackIsDecorative(app)
        attach(app, "track-1-leave-soon")
    }

    /// 4:59:30 PM, `Leave now`: the boat on the buoy.
    func testLeaveNow() throws {
        let app = launch("16:59:30")
        _ = answer(app, "Leave now. Leave by 5:00 PM for the 5:20 PM ferry.")
        attach(app, "track-2-leave-now")
    }

    /// 5:00:01 PM, the switch: the 5:20 is an outline just past the buoy,
    /// carrying on to the pier; the 6:05 is the one solid boat, where the
    /// timetable puts it. It isn't boarding yet, so nothing more is spoken.
    func testTheSwitch() throws {
        let app = launch("17:00:01")
        let panel = answer(app, "Leave in 44 minutes. Leave by 5:45 PM for the 6:05 PM ferry.")
        XCTAssertTrue(panel.label.contains("Past your usual leave time for the 5:20 PM ferry."))
        XCTAssertFalse(panel.label.contains("likely boarding"))
        attach(app, "track-3-switch")
    }

    /// 5:12 PM: the outlined 5:20 waits at the pier with the warning glyph and
    /// `Likely boarding` (no time) at the berth; the panel's label adds the
    /// engine's sentence, which names the sailing, after the notes. The
    /// visible label is part of the hidden track, never its own element.
    func testLikelyBoarding() throws {
        let app = launch("17:12:00")
        let panel = answer(app, "Leave in 33 minutes. Leave by 5:45 PM for the 6:05 PM ferry.")
        XCTAssertTrue(
            panel.label.contains("Past your usual leave time for the 5:20 PM ferry. The 5:20 PM ferry is likely boarding."), panel.label)
        expectTheTrackIsDecorative(app)
        attach(app, "track-4-likely-boarding")
    }

    func testLikelyBoarding24Hour() throws {
        let app = launch("17:12:00", clock: "h24")
        let panel = answer(app, "Leave in 33 minutes.")
        XCTAssertTrue(panel.label.contains("The 17:20 ferry is likely boarding."), panel.label)
        attach(app, "track-4-likely-boarding-24h")
    }

    /// 5:21 PM, a minute after the 5:20 left (motion spec §17.2): it lingers
    /// as a dimmed, mirrored outline clear of the pier, with no label and
    /// nothing spoken; the 6:05 is the boat the number is for, as it has been
    /// since 5:20:00. The rows already say the 5:20 departed.
    func testDepartedBoatLingers() throws {
        let app = launch("17:21:00")
        let panel = answer(app, "Leave in 24 minutes. Leave by 5:45 PM for the 6:05 PM ferry.")
        XCTAssertFalse(panel.label.contains("5:20"), panel.label)
        XCTAssertFalse(panel.label.contains("boarding"), panel.label)
        expectTheTrackIsDecorative(app)
        attach(app, "track-9-departed-lingers")
    }

    /// 5:21:45 PM: the same boat with 15 s left, a quarter of its 55 %.
    func testDepartedBoatFades() throws {
        let app = launch("17:21:45")
        _ = answer(app, "Leave in 23 minutes. Leave by 5:45 PM for the 6:05 PM ferry.")
        attach(app, "track-9-departed-fading")
    }

    /// Taps on the boat and the buoy (motion spec §17.1) are an easter egg and
    /// nothing else: the track moving for real (no `-WBTrackStill`), a sweep
    /// of taps along the wave changes no word, opens nothing and adds no
    /// element; the button just above the wave still wins its own taps.
    func testTappingTheBoatAndBuoyChangesNothing() throws {
        let app = launch("16:59:30", still: false)
        let text = "Leave now. Leave by 5:00 PM for the 5:20 PM ferry."
        let panel = answer(app, text)
        let remind = app.buttons["Remind me to leave"]
        XCTAssertTrue(remind.waitForExistence(timeout: 5))
        let before = (label: panel.label, elements: app.descendants(matching: .any).count)
        // The wave box starts 16 pt under the button; the boat and the buoy ride its top edge.
        let y = remind.frame.maxY + 20
        let width = app.windows.firstMatch.frame.width
        for i in 1..<16 {
            app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: width * CGFloat(i) / 16, dy: y)).tap()
        }
        XCTAssertEqual(answer(app, text).label, before.label)
        XCTAssertEqual(app.descendants(matching: .any).count, before.elements, "no element comes or goes")
        XCTAssertFalse(app.buttons["Close"].exists || app.buttons["Done"].exists, "no sheet")
        expectTheTrackIsDecorative(app)
        attach(app, "track-10-after-taps")
        XCTAssertTrue(remind.isHittable)
        remind.tap()
        XCTAssertTrue(app.buttons["Set leave alert"].waitForExistence(timeout: 10), "the reminder sheet")
    }

    /// 8:05 PM browsing San Francisco → Alameda Seaplane: `No more boats
    /// today`, the last boat still in port at the pier. No reach class, so no
    /// label and nothing more spoken.
    func testLastBoatInPort() throws {
        let app = launch("20:05:00", ["-WBOpenURL", "whenboat://board?from=sf-ferry-building&to=alameda-seaplane"])
        let panel = answer(app, "No more boats today.")
        XCTAssertFalse(panel.label.contains("likely boarding"))
        attach(app, "track-5-last-boat-in-port")
    }

    /// 8:30 PM: only the pier and the wave; never tomorrow's boat.
    func testNoMoreBoatsToday() throws {
        let app = launch("20:30:00", ["-WBOpenURL", "whenboat://board?from=sf-ferry-building&to=alameda-seaplane"])
        _ = answer(app, "No more boats today.")
        attach(app, "track-6-no-more-boats")
    }

    /// The largest text size: the label scales with Caption 1 up to AX2 and
    /// its lane is reserved for it; nothing in the panel moves when it comes.
    func testLargestText() throws {
        let app = launch("17:12:00", ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
        _ = answer(app, "Leave in 33 minutes.")
        attach(app, "track-7-largest-text")
        let with = row(app, "5:20 PM ferry").frame
        app.terminate()
        // A minute before boarding starts there's no label, and the rows under the panel are where they were.
        let early = launch("17:09:00", ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
        _ = answer(early, "Leave in 36 minutes.")
        let without = row(early, "5:20 PM ferry").frame
        XCTAssertEqual(with.minY, without.minY, accuracy: 0.5, "the lane is reserved: nothing below moves")
        attach(early, "track-7-largest-text-no-label")
    }

    /// Settings → Display: `Wave motion`, on by default, and the one sentence
    /// that says what the boat is. Turned off, the answer stays the same.
    func testWaveMotionSetting() throws {
        let app = launch("16:48:00", ["-WBOpen", "settings"])
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 10), "the Settings sheet")
        let toggle = app.switches["Wave motion"]
        for _ in 0..<8 where !(toggle.exists && toggle.isHittable) { app.swipeUp() }
        XCTAssertTrue(toggle.exists, "the Wave motion switch")
        XCTAssertEqual(toggle.value as? String, "1", "on by default")
        let footer = app.staticTexts[
            "The wave drifts and the boat bobs while the times are current. The boat moves with the timetable. Its place isn't tracked."]
        XCTAssertTrue(footer.exists, "the disclosure")
        attach(app, "track-8-wave-motion-setting")
        // The switch at the row's trailing end (a tap on the label may not toggle it).
        toggle.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap()
        XCTAssertEqual(toggle.value as? String, "0")
        app.buttons["Done"].tap()
        _ = answer(app, "Leave in 12 minutes.")
        attach(app, "track-8-wave-motion-off")
    }

    /// No element on the track: no label text, no image, no progress bar.
    private func expectTheTrackIsDecorative(_ app: XCUIApplication) {
        XCTAssertEqual(app.progressIndicators.count, 0, "never a progress bar")
        XCTAssertFalse(app.staticTexts["Likely boarding"].exists, "the visible label is part of the hidden track")
        let boarding = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'likely boarding'"))
        XCTAssertLessThanOrEqual(boarding.count, 1, "only the panel says it")
    }

    /// A row under the panel, by its spoken departure.
    private func row(_ app: XCUIApplication, _ text: String) -> XCUIElement {
        let el = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", text)).firstMatch
        XCTAssertTrue(el.waitForExistence(timeout: 10), "row \(text)")
        return el
    }

    /// The answer panel: one element whose label starts with `text`.
    private func answer(_ app: XCUIApplication, _ text: String) -> XCUIElement {
        let el = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", text)).firstMatch
        if !el.waitForExistence(timeout: 10) {
            attach(app, "missing")
            XCTFail("missing: \(text)")
        }
        return el
    }

    /// `TEST_RUNNER_WB_SHOT_SUFFIX` (e.g. `-dark`) names a second run's screenshots.
    private func attach(_ app: XCUIApplication, _ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name + (ProcessInfo.processInfo.environment["WB_SHOT_SUFFIX"] ?? "")
        shot.lifetime = .keepAlways
        add(shot)
    }
}
