import XCTest

/// Woodstock's track, the track continuum (docs/design/track-continuum.md):
/// on the demo shuttle (every 22 minutes, 8 minutes to each dock + 2 margin)
/// at Tue 2026-12-08, one solid yellow boat (the one the number is for), the
/// later sailings as small later-sailing marks in their time places, a
/// sailing you're past leaving for as a dashed outline, and no boarding label
/// (the shuttle has no boarding phase until spec question 3 is answered). A tap shows
/// the engine's caption, which names the shuttle. The ambient is frozen at
/// phase 0 (`-WBTrackStill YES`). Run by apple/scripts/track-screenshots.sh.
@MainActor
final class WoodstockTrackTests: XCTestCase {
    override func setUp() async throws { continueAfterFailure = false }

    private func launch(_ time: String, _ extra: [String] = []) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments =
            ["-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-08T\(time)-08:00", "-WBClock", "h12", "-WBTrackStill", "YES"]
            + extra
        app.launch()
        return app
    }

    /// 5:04 PM, `Leave here in 12 min` for the 5:26: the yellow boat, the 5:48's
    /// later-sailing mark behind it, the buoy and the pier.
    func testLeaveSoon() throws {
        let app = launch("17:04:00")
        let panel = answer(app, "Leave here in 12 minutes. Leave by 5:16 PM for the 5:26 PM ferry.")
        XCTAssertFalse(panel.label.contains("boarding"))
        XCTAssertEqual(app.progressIndicators.count, 0, "never a progress bar")
        let group = app.descendants(matching: .any)["track"]
        XCTAssertTrue(group.waitForExistence(timeout: 5))
        XCTAssertEqual(group.label, "Today's boats on the timetable. Their places aren't tracked.")
        XCTAssertTrue(boat(app, "5:26 PM shuttle. Your boat. Leave by 5:16 PM.").exists)
        XCTAssertTrue(boat(app, "5:48 PM shuttle. Next option.").exists)
        attach(app, "woodstock-track-1-leave-soon")
    }

    /// A tap on the yellow boat names the shuttle (spec §5); a tap on open water dismisses it.
    func testTappingTheShuttleShowsItsCaption() throws {
        let app = launch("17:04:00")
        _ = answer(app, "Leave here in 12 minutes.")
        boat(app, "5:26 PM shuttle.").coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        let caption = app.descendants(matching: .any).matching(identifier: "track-caption")
            .matching(NSPredicate(format: "label CONTAINS %@", "5:26 shuttle · your boat · leave by 5:16")).firstMatch
        XCTAssertTrue(caption.waitForExistence(timeout: 5))
        attach(app, "woodstock-track-5-tap")
        let buoy = app.buttons.matching(identifier: "track-buoy").firstMatch
        buoy.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        XCTAssertTrue(
            app.descendants(matching: .any).matching(identifier: "track-caption")
                .matching(NSPredicate(format: "label CONTAINS %@", "8 min to the dock + 2 min margin")).firstMatch.waitForExistence(
                    timeout: 5))
        attach(app, "woodstock-track-5-tap-buoy")
    }

    /// 5:20 PM: past leaving for the 5:26 (dashed near the pier, where the
    /// timetable puts it), the 5:48 is the one yellow boat. The shuttle never
    /// says `likely boarding`.
    func testPastLeaveTime() throws {
        let app = launch("17:20:00")
        let panel = answer(app, "Leave here in 18 minutes. Leave by 5:38 PM for the 5:48 PM ferry.")
        XCTAssertFalse(panel.label.contains("boarding"), panel.label)
        XCTAssertTrue(boat(app, "5:26 PM shuttle. Past your leave time.").exists)
        attach(app, "woodstock-track-2-past-leave-time")
    }

    /// 5:27 PM, a minute after the 5:26 left: it has glided on under the pier
    /// (never the yellow boat, never back across the water) and says
    /// `Departed.`; the 5:48 is the one yellow boat.
    func testDepartedShuttleUnderThePier() throws {
        let app = launch("17:27:00")
        let panel = answer(app, "Leave here in 11 minutes. Leave by 5:38 PM for the 5:48 PM ferry.")
        XCTAssertFalse(panel.label.contains("5:26"), panel.label)
        XCTAssertFalse(panel.label.contains("boarding"), panel.label)
        XCTAssertEqual(app.progressIndicators.count, 0, "never a progress bar")
        XCTAssertTrue(boat(app, "5:26 PM shuttle. Departed.").exists)
        attach(app, "woodstock-track-4-departed-under-the-pier")
    }

    /// Settings → Display: `Wave motion` and its disclosure, as in WhenBoat.
    func testWaveMotionSetting() throws {
        let app = launch("17:04:00", ["-WBOpen", "settings"])
        XCTAssertTrue(app.navigationBars["Settings"].waitForExistence(timeout: 10), "the Settings tab")
        let toggle = app.switches["Wave motion"]
        for _ in 0..<8 where !(toggle.exists && toggle.isHittable) { app.swipeUp() }
        XCTAssertTrue(toggle.exists, "the Wave motion switch")
        XCTAssertEqual(toggle.value as? String, "1", "on by default")
        XCTAssertTrue(
            app.staticTexts[
                "The wave drifts and the boat bobs while the times are current. The boat moves with the timetable. Its place isn't tracked."
            ].exists, "the disclosure")
        attach(app, "woodstock-track-3-wave-motion-setting")
    }

    /// A boat's element on the rail, by the start of its sentence.
    private func boat(_ app: XCUIApplication, _ prefix: String) -> XCUIElement {
        let el = app.buttons.matching(identifier: "track-boat").matching(NSPredicate(format: "label BEGINSWITH %@", prefix)).firstMatch
        if !el.waitForExistence(timeout: 10) { attach(app, "missing-boat") }
        return el
    }

    private func answer(_ app: XCUIApplication, _ text: String) -> XCUIElement {
        let el = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", text)).firstMatch
        if !el.waitForExistence(timeout: 10) {
            attach(app, "missing")
            XCTFail("missing: \(text)")
        }
        return el
    }

    private func attach(_ app: XCUIApplication, _ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name + (ProcessInfo.processInfo.environment["WB_SHOT_SUFFIX"] ?? "")
        shot.lifetime = .keepAlways
        add(shot)
    }
}
