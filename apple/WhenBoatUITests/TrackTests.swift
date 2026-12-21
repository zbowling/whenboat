import XCTest

/// Boat progress on the answer panel, the track continuum (the stable rail,
/// docs/design/track-continuum.md): the rail's key states in demo mode at
/// fixed instants, the ambient frozen at phase 0 and nothing entering
/// (`-WBTrackStill YES`, Debug, which also keeps a caption until it is
/// dismissed), as screenshots. The panel still speaks the engine's words
/// (`track.panelSpoken`); the rail is a group labelled with the engine's
/// `Today's boats on the timetable. Their places aren't tracked.`, one button
/// element per drawn glyph speaking its sentence, and never a progress bar.
/// A tap on a boat or the buoy shows its caption. Run by
/// apple/scripts/track-screenshots.sh on fresh simulators (light, then dark).
@MainActor
final class TrackTests: XCTestCase {
    /// About 1.7 km from the demo San Francisco terminal (as LocationTests): the mode row shows.
    static let demoLocation = "37780000,-122396000,10"
    static let groupLabel = "Today's boats on the timetable. Their places aren't tracked."

    override func setUp() async throws { continueAfterFailure = false }

    private func launch(_ time: String, _ extra: [String] = [], clock: String = "h12", still: Bool = true) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments =
            ["-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T\(time)-08:00", "-WBClock", clock]
            + (still ? ["-WBTrackStill", "YES"] : []) + extra
        app.launch()
        return app
    }

    /// 4:48 PM, `Leave here in 12 min`: the 5:20 solid, the later boats outlined
    /// behind it by time, the buoy at the leave-by and the pier. The panel
    /// speaks the answer as before; the rail's elements speak the engine's
    /// sentences, the buoy right after the boat it is for.
    func testLeaveSoon() throws {
        let app = launch("16:48:00")
        let panel = answer(app, "Leave here in 12 minutes. Leave by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM.")
        XCTAssertFalse(panel.label.contains("likely boarding"))
        expectTheTrackIsAGroup(app)
        XCTAssertTrue(boat(app, "5:20 PM ferry. Your boat. Leave by 5:00 PM.").exists)
        XCTAssertTrue(boat(app, "6:05 PM ferry. Next option. Leave at 5:45 PM.").exists)
        XCTAssertTrue(buoy(app).label.hasPrefix("Your leave-by, 5:00 PM, for the 5:20 PM ferry."), buoy(app).label)
        attach(app, "track-1-leave-soon")
    }

    /// 4:59:30 PM, `Leave now`: the 5:20's bow touches the buoy's float.
    func testLeaveNow() throws {
        let app = launch("16:59:30")
        _ = answer(app, "Leave now. Leave by 5:00 PM for the 5:20 PM ferry.")
        XCTAssertTrue(boat(app, "5:20 PM ferry. Your boat. Leave now.").exists)
        attach(app, "track-2-leave-now")
    }

    /// 5:00:01 PM, the leave-by passes: the 5:20 is dashed where the timetable
    /// puts it (under the buoy, which is drawn in front of it); the 6:05 is
    /// the one solid boat.
    func testTheSwitch() throws {
        let app = launch("17:00:01")
        let panel = answer(app, "Leave here in 44 minutes. Leave by 5:45 PM for the 6:05 PM ferry.")
        XCTAssertTrue(panel.label.contains("Past your usual leave time for the 5:20 PM ferry."))
        XCTAssertTrue(boat(app, "5:20 PM ferry.").label.contains("Past your leave time"), boat(app, "5:20 PM ferry.").label)
        XCTAssertTrue(boat(app, "6:05 PM ferry. Your boat.").exists)
        attach(app, "track-3-switch")
    }

    /// 5:12 PM: the dashed 5:20 waits at the pier with `Likely boarding` at the
    /// berth; the panel's label adds the engine's sentence; the berth boat's
    /// element says it too. The visible label is never its own element.
    func testLikelyBoarding() throws {
        let app = launch("17:12:00")
        let panel = answer(app, "Leave here in 33 minutes. Leave by 5:45 PM for the 6:05 PM ferry.")
        XCTAssertTrue(
            panel.label.contains("Past your usual leave time for the 5:20 PM ferry. The 5:20 PM ferry is likely boarding."), panel.label)
        XCTAssertTrue(boat(app, "5:20 PM ferry. Likely boarding.").exists)
        expectTheTrackIsAGroup(app)
        attach(app, "track-4-likely-boarding")
    }

    func testLikelyBoarding24Hour() throws {
        let app = launch("17:12:00", clock: "h24")
        let panel = answer(app, "Leave here in 33 minutes.")
        XCTAssertTrue(panel.label.contains("The 17:20 ferry is likely boarding."), panel.label)
        XCTAssertTrue(boat(app, "17:20 ferry. Likely boarding.").exists)
        attach(app, "track-4-likely-boarding-24h")
    }

    /// 5:21 PM, a minute after the 5:20 left: it has glided on past the
    /// berth, under the pier, at 32 %, and never sails back across the water.
    /// Its element says `Departed.`; the 6:05 is the boat the number is for.
    func testDepartedBoatUnderThePier() throws {
        let app = launch("17:21:00")
        let panel = answer(app, "Leave here in 24 minutes. Leave by 5:45 PM for the 6:05 PM ferry.")
        XCTAssertFalse(panel.label.contains("5:20"), panel.label)
        let gone = boat(app, "5:20 PM ferry. Departed.")
        XCTAssertTrue(gone.exists)
        XCTAssertGreaterThan(gone.frame.midX, buoy(app).frame.midX, "past the buoy, under the pier")
        attach(app, "track-9-departed-under-the-pier")
        // A tap shows its caption.
        gone.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        XCTAssertTrue(caption(app, "5:20 ferry · departed").waitForExistence(timeout: 5))
        attach(app, "track-9-departed-tap")
    }

    /// The tap caption (spec §5): a tap on a boat names it and says why it
    /// looks the way it does, tied to it in the lane under the wave; its row
    /// gets the wash; a second tap on it dismisses it; a tap on another
    /// replaces it; a tap on open water dismisses it. Nothing in the panel
    /// moves, and the button just above the wave still wins its own taps.
    func testTappingABoatShowsItsCaption() throws {
        let app = launch("16:48:00")
        let text = "Leave here in 12 minutes. Leave by 5:00 PM for the 5:20 PM ferry."
        let panel = answer(app, text)
        let remind = app.buttons["Remind me to leave"]
        XCTAssertTrue(remind.waitForExistence(timeout: 5))
        let rowBefore = row(app, "5:20 PM ferry").frame
        let primary = boat(app, "5:20 PM ferry. Your boat.")
        primary.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        XCTAssertTrue(caption(app, "5:20 ferry · your boat · leave by 5:00").waitForExistence(timeout: 5), "the caption")
        XCTAssertEqual(answer(app, text).label, panel.label, "the answer is unchanged")
        XCTAssertEqual(row(app, "5:20 PM ferry").frame.minY, rowBefore.minY, accuracy: 0.5, "the lane is reserved: nothing moves")
        attach(app, "track-10-tap-your-boat")
        // The buoy: the plan in the footnote's form.
        buoy(app).coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        XCTAssertTrue(caption(app, "Leave by 5:00 · ").waitForExistence(timeout: 5))
        attach(app, "track-10-tap-buoy")
        // The next option.
        boat(app, "6:05 PM ferry.").coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        XCTAssertTrue(caption(app, "6:05 ferry · next option, leave 5:45").waitForExistence(timeout: 5))
        attach(app, "track-10-tap-next")
        // A second tap on it dismisses it.
        boat(app, "6:05 PM ferry.").coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        XCTAssertTrue(waitGone(caption(app, "6:05 ferry")), "a second tap dismisses")
        XCTAssertTrue(remind.isHittable)
        remind.tap()
        XCTAssertTrue(app.buttons["Set leave alert"].waitForExistence(timeout: 10), "the reminder sheet")
    }

    /// A caption shows for 4 s (the ambient running, no `-WBTrackStill`), then fades.
    func testACaptionShowsForFourSeconds() throws {
        let app = launch("16:48:00", still: false)
        _ = answer(app, "Leave here in 12 minutes.")
        boat(app, "5:20 PM ferry. Your boat.").coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        XCTAssertTrue(caption(app, "5:20 ferry").waitForExistence(timeout: 3))
        XCTAssertTrue(waitGone(caption(app, "5:20 ferry"), timeout: 8), "gone after its 4 s")
    }

    /// A mode switch moves only the buoy (spec §4): from 1.7 km away, Walk
    /// then Drive. No boat's element moves along the rail; the buoy's does;
    /// the light hops (the 6:05 is your boat for the walk, the 5:20 for the
    /// drive). A caption follows its sailing and re-words.
    func testAModeSwitchMovesOnlyTheBuoy() throws {
        let app = launch("16:48:00", ["-WBFixedLocation", Self.demoLocation])
        let row = app.segmentedControls["getting-there"]
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        _ = answer(app, "Leave here in 33 minutes.")
        let walk = places(app)
        let buoyWalk = buoy(app).frame.midX
        XCTAssertTrue(boat(app, "6:05 PM ferry. Your boat.").exists, "walking, the 6:05")
        boat(app, "5:20 PM ferry.").coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        XCTAssertTrue(caption(app, "5:20 ferry · ").waitForExistence(timeout: 5))
        let walking = try XCTUnwrap(caption(app, "5:20 ferry · ").label as String?)
        attach(app, "track-11-mode-walk-tap")
        row.buttons["Drive"].tap()
        XCTAssertTrue(boat(app, "5:20 PM ferry. Your boat.").waitForExistence(timeout: 10), "driving, the 5:20 is lit")
        sleep(1)
        let drive = places(app)
        XCTAssertEqual(Set(walk.keys), Set(drive.keys), "no boat comes or goes")
        for (time, x) in walk { XCTAssertEqual(drive[time] ?? -1, x, accuracy: 0.5, "the \(time) doesn't move") }
        XCTAssertNotEqual(buoy(app).frame.midX, buoyWalk, accuracy: 0.5, "the buoy moved")
        let driving = caption(app, "5:20 ferry · ")
        XCTAssertTrue(driving.waitForExistence(timeout: 5))
        XCTAssertNotEqual(driving.label, walking, "the caption re-worded for its sailing")
        attach(app, "track-11-mode-drive")
    }

    /// The rider's language: the group, the elements and the caption are the engine's.
    func testTheCaptionSpeaksTheAppsLanguage() throws {
        let cases: [(lang: String, locale: String, group: String, title: String)] = [
            ("es", "es_US", "Los barcos de hoy según el horario. Su posición no se rastrea.", "Ferry de las 5:20"),
            ("zh-Hant", "zh_TW", "今天時刻表上的船班。船隻位置並非即時追蹤。", "5:20 的渡輪"),
        ]
        for c in cases {
            let app = launch("16:48:00", ["-AppleLanguages", "(\(c.lang))", "-AppleLocale", c.locale])
            let group = app.descendants(matching: .any)["track"]
            XCTAssertTrue(group.waitForExistence(timeout: 10))
            XCTAssertEqual(group.label, c.group, c.lang)
            let first = app.buttons.matching(identifier: "track-boat").firstMatch
            XCTAssertTrue(first.waitForExistence(timeout: 5))
            let lit = app.buttons.matching(identifier: "track-boat").allElementsBoundByIndex.first { $0.label.contains("5:20") }
            try XCTUnwrap(lit).coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
            XCTAssertTrue(caption(app, c.title).waitForExistence(timeout: 5), c.lang)
            attach(app, "track-12-caption-\(c.lang)")
            app.terminate()
        }
    }

    /// 8:05 PM browsing San Francisco → Alameda Seaplane: too late for the
    /// 8:10, still in port at the pier, so never `No more boats today`
    /// (docs/domain/leave-time.md "A boat still in port").
    func testLastBoatInPort() throws {
        let app = launch("20:05:00", ["-WBOpenURL", "whenboat://board?from=sf-ferry-building&to=alameda-seaplane"])
        let panel = answer(app, "Past your leave time. Next: tomorrow 7:10 AM ferry")
        XCTAssertTrue(panel.label.contains("Last boat today leaves at 8:10 PM."), panel.label)
        XCTAssertFalse(panel.label.contains("likely boarding"))
        attach(app, "track-5-last-boat-in-port")
    }

    /// 8:30 PM: only the pier and the wave; never tomorrow's boat.
    func testNoMoreBoatsToday() throws {
        let app = launch("20:30:00", ["-WBOpenURL", "whenboat://board?from=sf-ferry-building&to=alameda-seaplane"])
        _ = answer(app, "No more boats today.")
        attach(app, "track-6-no-more-boats")
    }

    /// The largest text size: the lane scales up to AX2 and is reserved for
    /// the widest caption; a caption or `Likely boarding` never moves the rows.
    func testLargestText() throws {
        let big = ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]
        let app = launch("17:12:00", big)
        _ = answer(app, "Leave here in 33 minutes.")
        attach(app, "track-7-largest-text")
        let with = row(app, "6:05 PM ferry").frame
        boat(app, "6:05 PM ferry. Your boat.").coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        XCTAssertTrue(caption(app, "6:05 ferry").waitForExistence(timeout: 5))
        XCTAssertEqual(row(app, "6:05 PM ferry").frame.minY, with.minY, accuracy: 0.5, "a caption moves nothing")
        attach(app, "track-7-largest-text-caption")
        app.terminate()
        let early = launch("17:09:00", big)
        _ = answer(early, "Leave here in 36 minutes.")
        XCTAssertEqual(row(early, "6:05 PM ferry").frame.minY, with.minY, accuracy: 0.5, "the lane is reserved: nothing below moves")
    }

    /// Settings → Display: `Wave motion`, on by default, and the one sentence
    /// that says what the boat is. Turned off, the answer stays the same.
    func testWaveMotionSetting() throws {
        let app = launch("16:48:00", ["-WBOpen", "settings"])
        XCTAssertTrue(app.navigationBars["Settings"].waitForExistence(timeout: 10), "the Settings tab")
        let toggle = app.switches["Wave motion"]
        for _ in 0..<8 where !(toggle.exists && toggle.isHittable) { app.swipeUp() }
        XCTAssertTrue(toggle.exists, "the Wave motion switch")
        XCTAssertEqual(toggle.value as? String, "1", "on by default")
        let footer = app.staticTexts[
            "The wave drifts and the boat bobs while the times are current. The boat moves with the timetable. Its place isn't tracked."]
        XCTAssertTrue(footer.exists, "the disclosure")
        attach(app, "track-8-wave-motion-setting")
        toggle.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap()
        XCTAssertEqual(toggle.value as? String, "0")
        app.buttons["Next boat"].firstMatch.tap()
        _ = answer(app, "Leave here in 12 minutes.")
        attach(app, "track-8-wave-motion-off")
    }

    // MARK: Helpers

    /// The rail: a group with the engine's label, its glyphs button elements, never a progress bar.
    private func expectTheTrackIsAGroup(_ app: XCUIApplication) {
        XCTAssertEqual(app.progressIndicators.count, 0, "never a progress bar")
        let group = app.descendants(matching: .any)["track"]
        XCTAssertTrue(group.waitForExistence(timeout: 5))
        XCTAssertEqual(group.label, Self.groupLabel)
        XCTAssertGreaterThanOrEqual(app.buttons.matching(identifier: "track-boat").count, 2)
        XCTAssertFalse(app.staticTexts["Likely boarding"].exists, "the visible label is never its own element")
    }

    /// A boat's element, by the start of its sentence.
    private func boat(_ app: XCUIApplication, _ prefix: String) -> XCUIElement {
        let el = app.buttons.matching(identifier: "track-boat").matching(NSPredicate(format: "label BEGINSWITH %@", prefix)).firstMatch
        if !el.waitForExistence(timeout: 10) { attach(app, "missing-boat") }
        return el
    }

    private func buoy(_ app: XCUIApplication) -> XCUIElement {
        let el = app.buttons.matching(identifier: "track-buoy").firstMatch
        XCTAssertTrue(el.waitForExistence(timeout: 10), "the buoy's element")
        return el
    }

    /// The caption in the lane (hidden from VoiceOver, which hears the element; XCUITest still lists it).
    private func caption(_ app: XCUIApplication, _ text: String) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: "track-caption").matching(NSPredicate(format: "label CONTAINS %@", text))
            .firstMatch
    }

    /// Each boat's x along the rail, by its departure's spoken time.
    private func places(_ app: XCUIApplication) -> [String: CGFloat] {
        var out: [String: CGFloat] = [:]
        for el in app.buttons.matching(identifier: "track-boat").allElementsBoundByIndex {
            let time = String(el.label.prefix { $0 != "." })
            out[time] = el.frame.midX
        }
        return out
    }

    private func waitGone(_ el: XCUIElement, timeout: TimeInterval = 5) -> Bool {
        let gone = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: el)
        return XCTWaiter.wait(for: [gone], timeout: timeout) == .completed
    }

    /// A row under the panel, by its spoken departure.
    private func row(_ app: XCUIApplication, _ text: String) -> XCUIElement {
        let el = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@ AND identifier != 'track-boat'", text)).firstMatch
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
