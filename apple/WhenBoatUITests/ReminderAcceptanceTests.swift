import XCTest

/// The "Catch this boat" acceptance test from the brief, driven through the real UI:
/// pick the 5:20 sailing although an earlier boat (4:35) is still catchable, keep
/// 15 min travel + 5 min margin, and expect exactly one 5:00 PM horn alert.
/// The OS-level request is verified separately from the app's debug dump
/// (Documents/pending-notifications.json, see docs/testing.md).
@MainActor
final class ReminderAcceptanceTests: XCTestCase {
    private var app: XCUIApplication!

    /// Demo mode at 15:30, with the OS queue dumped after every change.
    private let base = [
        "-WBDemo", "YES", "-WBFixedNow", "2026-12-07T15:30:00-08:00",
        "-WBDumpNotifications", "YES", "-WBClock", "h12",
    ]

    override func setUp() async throws {
        continueAfterFailure = false
        app = XCUIApplication()
        // A clean demo state: no reminder left armed by an earlier run on this simulator.
        app.launchArguments = base + ["-WBDemoFresh", "YES"]
    }

    func testArmThe520WithHornAtExactly500() throws {
        app.launch()
        // The earlier boat is the current answer at 15:30 …
        expect(element(containing: "for the 4:35 PM ferry"), "for the 4:35 PM ferry")
        attach("main-1530")
        // … but the rider deliberately picks the 5:20 from the timetable.
        app.buttons["Full timetable"].tap()
        // Scope to the timetable list: the main screen's rows sit behind the sheet.
        let row = app.collectionViews.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "5:20 PM ferry")).firstMatch
        expect(row, "5:20 row")
        row.tap()

        expect(element(containing: "Ferry, 5:20 PM · Mon Dec 7"), "the 5:20 sailing in the sheet")
        expect(element(containing: "Travel to the terminal: 15 min"), "Travel to the terminal: 15 min")
        expect(element(containing: "Boarding margin: 5 min"), "Boarding margin: 5 min")
        expect(element(containing: "15 min travel + 5 min margin · alert at 5:00 PM"), "15 min travel + 5 min margin · alert at 5:00 PM")
        attach("reminder-sheet-before")

        app.buttons["Set leave alert"].tap()
        answerPermissionAlert(allow: true)
        expect(element(containing: "Boat horn set for 5:00 PM"), "Boat horn set for 5:00 PM")
        attach("reminder-armed")

        // Duplicate tap: same key, still one request (verified via the dump).
        app.buttons["Update leave alert"].tap()
        expect(element(containing: "Boat horn set for 5:00 PM"), "Boat horn set for 5:00 PM")

        // Bell marker on the selected sailing back on the main screen.
        app.buttons["Close"].tap()
        if app.buttons["Done"].exists { app.buttons["Done"].tap() }
        let bellRow = element(containing: "Reminder set for 5:00 PM")
        expect(bellRow, "bell row")
        attach("main-with-bell")

        // Switching the viewed route keeps the armed reminder.
        app.buttons["Switch direction"].tap()
        expect(element(containing: "From Alameda Seaplane"), "From Alameda Seaplane")
        app.buttons["Switch direction"].tap()
        expect(bellRow, "bell row")

        // Cancellation: a realtime update cancels the 5:20. On launch the app reconciles,
        // removes the OS request, explains why, and offers the next sailing explicitly.
        app.terminate()
        // Not fresh this time: the armed reminder must survive the relaunch.
        app.launchArguments = base + ["-WBDemoCancel", "SEA-sf--1720"]
        app.launch()
        expect(element(containing: "The 5:20 PM ferry was cancelled, so its reminder was removed."), "cancellation notice")
        XCTAssertFalse(element(containing: "Reminder set for 5:00 PM").exists, "bell removed with the reminder")
        // The next sailings are offered as one-tap reminders; nothing re-arms by itself.
        let alternative = expect(app.buttons["Remind me for the 6:05 PM ferry"], "first alternative offered")
        expect(app.buttons["Remind me for the 7:00 PM ferry"], "second alternative offered")
        attach("cancelled-notice")
        alternative.tap()
        expect(element(containing: "Ferry, 6:05 PM · Mon Dec 7"), "the 6:05 sailing in the reminder sheet")
        attach("cancelled-alternative-sheet")
    }

    /// Run on a fresh install (see docs/testing.md): denying permission must never
    /// show an armed state.
    func testDeniedPermissionNeverClaimsArmed() throws {
        guard ProcessInfo.processInfo.environment["WB_DENY_TEST"] == "1" else {
            throw XCTSkip("Run alone after a fresh install with WB_DENY_TEST=1")
        }
        app.launch()
        app.buttons["Full timetable"].tap()
        let row = app.collectionViews.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "5:20 PM ferry")).firstMatch
        expect(row, "5:20 row").tap()
        expect(element(containing: "Ferry, 5:20 PM · Mon Dec 7"), "the 5:20 sailing in the sheet")
        expect(app.buttons["Set leave alert"], "Set leave alert").tap()
        answerPermissionAlert(allow: false)
        expect(element(containing: "Notifications are off for WhenBoat, so no alert was set."), "denied state")
        XCTAssertFalse(element(containing: "Boat horn set").exists)
        attach("denied")
    }

    /// The in-context notification permission prompt is a SpringBoard alert,
    /// and the test requires it: arming the first alert must ask in context.
    /// iOS asks once per install, and `xcodebuild test` installs over an
    /// existing app, so on a simulator that already answered there is no
    /// prompt (the cause of the earlier "no permission prompt" failures, not
    /// the app). The failure then names the fix: a fresh simulator
    /// (apple/scripts/reminder-acceptance.sh), or uninstall WhenBoat first.
    /// Only a run that says the decision was made on purpose
    /// (`TEST_RUNNER_WB_PERMISSION_DECIDED=1`) carries on without the prompt
    /// when notifications are already allowed; it then proves the rest of the
    /// flow, not the prompt.
    private func answerPermissionAlert(allow: Bool) {
        let alert = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.firstMatch
        // A simulator on its first boot can take several seconds to show it.
        if alert.waitForExistence(timeout: 15) {
            attach(allow ? "permission-prompt" : "permission-prompt-deny")
            let labels = allow ? ["Allow", "Allow Notifications"] : ["Don’t Allow", "Don't Allow"]
            for label in labels where alert.buttons[label].exists {
                alert.buttons[label].tap()
                return
            }
            return XCTFail("permission prompt had none of \(labels)")
        }
        attach("no-permission-prompt")
        let decided = ProcessInfo.processInfo.environment["WB_PERMISSION_DECIDED"] == "1"
        if allow, decided, element(containing: "Boat horn set for").waitForExistence(timeout: 2) {
            let note = XCTAttachment(string: "No prompt: notifications were already allowed for WhenBoat on this simulator.")
            note.name = "permission-already-allowed"
            note.lifetime = .keepAlways
            add(note)
            return
        }
        let state =
            element(containing: "Notifications are off for WhenBoat").exists
            ? "denied" : element(containing: "Boat horn set for").exists ? "allowed" : "decided"
        XCTFail(
            "No permission prompt: notifications were already \(state) for WhenBoat on this simulator (iOS asks once per "
                + "install, and xcodebuild test installs over the app). Use a fresh simulator "
                + "(apple/scripts/reminder-acceptance.sh), or run `xcrun simctl uninstall <device> com.whenboat.app` first. "
                + "To check the rest of the flow on a simulator that already allowed it, set TEST_RUNNER_WB_PERMISSION_DECIDED=1.")
    }

    /// Waits for an element; on failure attaches a screenshot and the UI tree.
    @discardableResult
    private func expect(_ el: XCUIElement, _ what: String, timeout: TimeInterval = 8) -> XCUIElement {
        if !el.waitForExistence(timeout: timeout) {
            attach("missing-\(what)")
            let tree = XCTAttachment(string: app.debugDescription)
            tree.name = "ui-tree-\(what)"
            tree.lifetime = .keepAlways
            add(tree)
            XCTFail("missing: \(what)")
        }
        return el
    }

    private func element(containing text: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    private func attach(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}

/// Commute setup blocks saving until `validateCommute` has nothing to say, and
/// shows its messages (pinned by service/fixtures/direction/cases.json).
@MainActor
final class CommuteSetupTests: XCTestCase {
    func testSavingIsBlockedUntilTheCommuteIsValid() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-WBDemo", "YES", "-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBClock", "h12", "-WBOpen", "setup"]
        app.launch()
        for day in ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"] {
            let toggle = app.switches[day].exists ? app.switches[day] : app.buttons[day]
            XCTAssertTrue(toggle.waitForExistence(timeout: 8), "\(day) toggle")
            toggle.tap()
        }
        let save = app.buttons["Save commute"]
        for _ in 0..<6 where !save.exists { app.swipeUp() }
        XCTAssertTrue(save.waitForExistence(timeout: 4), "save button")
        XCTAssertFalse(save.isEnabled, "saving is blocked")
        app.swipeUp()  // the messages sit under the button
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "setup-blocked"
        shot.lifetime = .keepAlways
        add(shot)
        let problem = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "Pick at least one day")).firstMatch
        XCTAssertTrue(problem.waitForExistence(timeout: 4), "the validation message is shown")
    }
}
