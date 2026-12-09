import XCTest

/// Woodstock's track (DRAFT spec, docs/design/studies/motion/spec-draft.md
/// §2.4 and §6): on the demo shuttle (every 22 minutes, 8 minutes to each
/// dock + 2 margin) at Tue 2026-12-08, one solid yellow boat (the one the
/// number is for), the next sailing as a small later-sailing mark, a sailing
/// you're past leaving for as an outline, and no boarding label (the shuttle
/// has no boarding phase until spec question 3 is answered). The ambient is frozen at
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

    /// 5:04 PM, `Leave in 12 min` for the 5:26: the yellow boat, the 5:48's
    /// later-sailing mark behind it, the buoy and the pier.
    func testLeaveSoon() throws {
        let app = launch("17:04:00")
        let panel = answer(app, "Leave in 12 minutes. Leave by 5:16 PM for the 5:26 PM ferry.")
        XCTAssertFalse(panel.label.contains("boarding"))
        XCTAssertEqual(app.progressIndicators.count, 0, "never a progress bar")
        attach(app, "woodstock-track-1-leave-soon")
    }

    /// 5:20 PM: past leaving for the 5:26 (an outline near the pier), the 5:48
    /// is the one yellow boat. The shuttle never says `likely boarding`.
    func testPastLeaveTime() throws {
        let app = launch("17:20:00")
        let panel = answer(app, "Leave in 18 minutes. Leave by 5:38 PM for the 5:48 PM ferry.")
        XCTAssertFalse(panel.label.contains("boarding"), panel.label)
        attach(app, "woodstock-track-2-past-leave-time")
    }

    /// 5:27 PM, a minute after the 5:26 left (motion spec §17.2): it lingers
    /// as a mirrored outline (never the yellow boat) heading out from the
    /// berth, with no label; the 5:48 is the one yellow boat.
    func testDepartedShuttleLingers() throws {
        let app = launch("17:27:00")
        let panel = answer(app, "Leave in 11 minutes. Leave by 5:38 PM for the 5:48 PM ferry.")
        XCTAssertFalse(panel.label.contains("5:26"), panel.label)
        XCTAssertFalse(panel.label.contains("boarding"), panel.label)
        XCTAssertEqual(app.progressIndicators.count, 0, "never a progress bar")
        attach(app, "woodstock-track-4-departed-lingers")
    }

    /// Settings → Display: `Wave motion` and its disclosure, as in WhenBoat.
    func testWaveMotionSetting() throws {
        let app = launch("17:04:00", ["-WBOpen", "settings"])
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 10), "the Settings sheet")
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
