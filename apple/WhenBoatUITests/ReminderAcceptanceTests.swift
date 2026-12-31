import XCTest

/// The "Catch this boat" acceptance test from the brief, driven through the real UI:
/// pick the 5:20 sailing although an earlier boat (4:35) is still catchable, keep
/// 15 min travel + 5 min margin, and expect exactly one 4:55 PM horn alert.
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

    /// The test's first launch. A countdown an earlier test left on the Lock Screen
    /// has iOS start the app in the background at the same moment, without these
    /// arguments, and `launch()` can end up on that copy. It shows the first-run
    /// setup, which demo mode never does: launch again.
    private func launchFirst() {
        app.launch()
        if app.buttons["setup-use-location"].waitForExistence(timeout: 2) { app.launch() }
    }

    func testArmThe520WithHornAtExactly455() throws {
        launchFirst()
        // The earlier boat is the current answer at 15:30 …
        expect(element(containing: "for the 4:35 PM ferry"), "for the 4:35 PM ferry")
        attach("main-1530")
        // … but the rider deliberately picks the 5:20 from the timetable.
        app.buttons["Full timetable"].tap()
        // Scope to the timetable list: the main screen's rows sit behind the sheet.
        let row = app.collectionViews.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "5:20 PM ferry")).firstMatch
        openReminder(from: expect(row, "5:20 row"))

        expect(element(containing: "Ferry, 5:20 PM · Mon Dec 7"), "the 5:20 sailing in the sheet")
        expect(element(containing: "Travel to the terminal: 15 min"), "Travel to the terminal: 15 min")
        expect(element(containing: "Boarding margin: 5 min"), "Boarding margin: 5 min")
        expect(element(containing: "15 min travel + 5 min margin · alert at 4:55 PM"), "15 min travel + 5 min margin · alert at 4:55 PM")
        attach("reminder-sheet-before")

        app.buttons["Set leave alert"].tap()
        answerPermissionAlert(allow: true)
        expect(element(containing: "Boat horn set for 4:55 PM"), "Boat horn set for 4:55 PM")
        attach("reminder-armed")

        // Duplicate tap: same key, still one request (verified via the dump).
        app.buttons["Update leave alert"].tap()
        expect(element(containing: "Boat horn set for 4:55 PM"), "Boat horn set for 4:55 PM")

        // Bell marker on the selected sailing back on the main screen.
        app.buttons["Close"].tap()
        if app.buttons["Done"].exists { app.buttons["Done"].tap() }
        let bellRow = element(containing: "Reminder set for 4:55 PM")
        expect(bellRow, "bell row")
        expect(element(containing: "Boat horn set for 4:55 PM"), "the confirmation under the panel")
        attach("main-with-bell")

        // A confirmation is shown only while its alert is set: removing the
        // reminder takes it away (and the bell). Then arm the 5:20 again.
        removeReminder(from: bellRow)
        expectGone(element(containing: "Boat horn set for 4:55 PM"), "confirmation after Remove reminder")
        expectGone(element(containing: "Reminder set for"), "bell after Remove reminder")
        armThe520(confirmation: "Boat horn set for 4:55 PM")
        expect(bellRow, "bell row")

        // Switching the viewed route keeps the armed reminder.
        app.buttons["Switch direction"].tap()
        expect(element(containing: "From Alameda Seaplane"), "From Alameda Seaplane")
        app.buttons["Switch direction"].tap()
        expect(bellRow, "bell row")

        // A fresh estimate of 5:17 moves the alert to 4:52, and the new
        // confirmation shows only once the OS accepted the moved request.
        app.terminate()
        app.launchArguments = base + ["-WBDemoEarlier", "SEA-sf--1720"]
        app.launch()
        expect(element(containing: "Boat horn set for 4:52 PM"), "moved-earlier confirmation")
        expect(element(containing: "alert at 4:52 PM"), "moved-earlier summary")
        let movedRow = expect(element(containing: "Reminder set for 4:52 PM"), "bell row at the new time")
        attach("moved-earlier")
        // The moved-earlier confirmation ends with its alert too.
        removeReminder(from: movedRow)
        expectGone(element(containing: "Boat horn set for 4:52 PM"), "moved-earlier confirmation after Remove reminder")
        expectGone(element(containing: "alert at 4:52 PM"), "moved-earlier summary after Remove reminder")
        attach("moved-earlier-removed")
        // Armed again (now at 4:52, from the same estimate) for the cancellation below.
        armThe520(confirmation: "Boat horn set for 4:52 PM")
        expect(element(containing: "Reminder set for 4:52 PM"), "bell row at 4:52")

        // Cancellation: a realtime update cancels the 5:20. On launch the app reconciles,
        // removes the OS request, explains why, and offers the next sailing explicitly.
        app.terminate()
        // Not fresh this time: the armed reminder must survive the relaunch.
        app.launchArguments = base + ["-WBDemoCancel", "SEA-sf--1720"]
        app.launch()
        expect(element(containing: "The 5:20 PM ferry was cancelled, so its reminder was removed."), "cancellation notice")
        XCTAssertFalse(element(containing: "Reminder set for").exists, "bell removed with the reminder")
        // The next sailings are offered as one-tap reminders, in the engine's
        // words (`Labels.alternative`); nothing re-arms by itself.
        let alternative = expect(app.buttons["Use the 6:05 PM ferry"], "first alternative offered")
        expect(app.buttons["Use the 7:00 PM ferry"], "second alternative offered")
        attach("cancelled-notice")
        // The notice waits for the rider, whatever ends the app meanwhile.
        app.terminate()
        app.launch()
        expect(element(containing: "The 5:20 PM ferry was cancelled, so its reminder was removed."), "the notice after a relaunch")
        expect(alternative, "its alternatives after a relaunch")
        alternative.tap()
        expect(element(containing: "Ferry, 6:05 PM · Mon Dec 7"), "the 6:05 sailing in the reminder sheet")
        attach("cancelled-alternative-sheet")
    }

    /// Arming the answer's own sailing from the panel: once the OS accepted
    /// it, the panel's action reads `Reminder set · 4:55 PM` (a filled bell)
    /// as soon as the sheet closes, and `Remind me to leave` again after
    /// Remove reminder. At 4:48 PM the answer is the 5:20 (leave by 5:00).
    /// Asks for permission on a fresh simulator; after the grant flow it
    /// doesn't need to.
    func testThePanelSaysReminderSetForItsOwnSailing() throws {
        app.launchArguments = [
            "-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T16:48:00-08:00",
            "-WBDumpNotifications", "YES", "-WBClock", "h12",
        ]
        launchFirst()
        expect(element(containing: "for the 5:20 PM ferry"), "the 5:20 is the answer at 4:48")
        expect(app.buttons["Remind me to leave"], "the panel's action").tap()
        expect(element(containing: "Ferry, 5:20 PM · Mon Dec 7"), "the answer's sailing in the sheet")
        expect(app.buttons["Set leave alert"], "Set leave alert").tap()
        allowIfAsked(until: element(containing: "Boat horn set for 4:55 PM"))
        expect(element(containing: "Boat horn set for 4:55 PM"), "Boat horn set for 4:55 PM")
        app.buttons["Close"].tap()
        let panel = expect(app.buttons["Reminder set · 4:55 PM"], "the panel's action once armed")
        XCTAssertFalse(app.buttons["Remind me to leave"].exists, "the panel still offered to remind")
        attach("panel-reminder-set")

        // Its row in Settings opens the same sheet.
        app.buttons["Settings"].firstMatch.tap()
        let row = app.buttons["settings-alert"]
        for _ in 0..<4 where !(row.waitForExistence(timeout: 2) && row.isHittable) { app.swipeUp() }
        row.tap()
        expect(element(containing: "Ferry, 5:20 PM · Mon Dec 7"), "the alert's boat in the sheet")
        expect(app.buttons["Update leave alert"], "the sheet edits the alert")
        attach("settings-alert-opens-the-sheet")
        // The Siri tip in Settings under the sheet has a Close too.
        app.navigationBars["Remind me to leave"].buttons["Close"].tap()
        app.buttons["Next boat"].firstMatch.tap()

        // A confirmation is about the minutes it was set with: one more takes it out of the sheet.
        panel.tap()
        expect(app.buttons["Update leave alert"], "Update leave alert").tap()
        let said = app.descendants(matching: .any)["reminder-outcome"]
        expect(said, "the confirmation in the sheet")
        app.steppers.firstMatch.buttons["Increment"].firstMatch.tap()
        expectGone(said, "the confirmation after the minutes changed")
        expect(app.buttons["Remove reminder"], "Remove reminder").tap()
        expectGone(app.buttons["Remove reminder"], "Remove reminder after tapping it")
        app.buttons["Close"].tap()
        expect(app.buttons["Remind me to leave"], "the panel's action after Remove reminder")
        XCTAssertFalse(app.buttons["Reminder set · 4:55 PM"].exists)
    }

    /// Taps Allow if the permission prompt comes before `done` shows (a fresh
    /// simulator); on one that already allows notifications there is none.
    private func allowIfAsked(until done: XCUIElement) {
        let alert = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.firstMatch
        let deadline = Date().addingTimeInterval(20)
        while Date() < deadline, !done.exists {
            if alert.exists {
                for label in ["Allow", "Allow Notifications"] where alert.buttons[label].exists {
                    alert.buttons[label].tap()
                    return
                }
            }
            RunLoop.current.run(until: Date().addingTimeInterval(0.5))
        }
    }

    /// A new timetable renames the 5:20's trip id: the reminder follows it
    /// silently (the same bell, no removal notice, and the OS request moves
    /// to the new key at the same 4:55 PM, read from the dump). Then the OS
    /// hands the alert over late (docs/domain/leave-time.md "Delivery"): at
    /// 5:12 the boat is still in port, so it shows; at 5:21 it has left, so
    /// nothing shows and the reminder ends. Runs after the grant flow, on a
    /// simulator that already allows notifications.
    func testRenamedTripThenLateDelivery() throws {
        launchFirst()
        armThe520(confirmation: "Boat horn set for 4:55 PM")
        expect(element(containing: "Reminder set for 4:55 PM"), "bell row")

        app.terminate()
        let renamed = base + ["-WBDemoRename", "SEA-sf--1720"]
        app.launchArguments = renamed
        app.launch()
        expect(element(containing: "Reminder set for 4:55 PM"), "the bell on the renamed 5:20")
        XCTAssertFalse(element(containing: "no longer in the timetable").exists, "a renamed trip is not a removal")
        XCTAssertFalse(element(containing: "was cancelled").exists, "a renamed trip is not a cancellation")
        attach("renamed-keeps-the-reminder")

        // Late, but the boat is still in port: the alert shows.
        app.terminate()
        app.launchArguments = renamed + ["-WBDemoDeliverAt", "2026-12-07T17:12:00-08:00"]
        app.launch()
        let alert = banner(containing: "Leave by 5:00 PM for the 5:20 PM ferry")
        expect(alert, "the late alert while the boat is in port", timeout: 12)
        attach("late-delivery-in-port")
        expect(element(containing: "Reminder set for 4:55 PM"), "the reminder after it sounded")
        expectGone(alert, "the late alert's banner", timeout: 20)

        // After the boat has left: nothing, and the reminder ends.
        app.terminate()
        app.launchArguments = renamed + ["-WBDemoDeliverAt", "2026-12-07T17:21:00-08:00"]
        app.launch()
        expectGone(element(containing: "Reminder set for"), "the bell after a late delivery for a gone boat", timeout: 12)
        XCTAssertFalse(alert.waitForExistence(timeout: 6), "no alert for a boat that has gone")
        attach("late-delivery-gone")
    }

    /// A new timetable renames two armed trips (docs/platforms/apple.md "Live
    /// Activity"). The rider had taken the 5:20 off the Lock Screen (as a
    /// swipe would): it stays off under its new key, never brought back by
    /// itself. The 6:05 was on the Lock Screen: it stays on, under its new key
    /// (its timer start, read from the dump, is unchanged). Runs after the
    /// grant flow, on a simulator that already allows notifications.
    func testRenamedTripKeepsTheLockScreenChoice() throws {
        // The sheet's own: the panel behind it has a button of the same name for a running countdown.
        let removeFromLockScreen = app.buttons["reminder-remove-lock-screen"]
        launchFirst()
        arm("5:20 PM ferry", confirmation: "Boat horn set for 4:55 PM")
        arm("6:05 PM ferry", confirmation: "Boat horn set for 5:40 PM")
        openFromTimetable("5:20 PM ferry")
        expect(removeFromLockScreen, "the 5:20 on the Lock Screen once armed").tap()
        expect(app.buttons["Show on Lock Screen"], "the 5:20 off the Lock Screen")
        closeSheets()

        app.terminate()
        app.launchArguments = base + ["-WBDemoRename", "SEA-sf--1720,SEA-sf--1805"]
        app.launch()
        expect(element(containing: "Reminder set for 4:55 PM"), "the bell on the renamed 5:20")
        openFromTimetable("5:20 PM ferry")
        expect(app.buttons["Show on Lock Screen"], "the renamed 5:20 still off the Lock Screen")
        XCTAssertFalse(removeFromLockScreen.exists, "a removed activity is never brought back by itself")
        app.swipeUp()  // the Lock Screen link sits below the alert summary
        attach("renamed-stays-off-the-lock-screen")
        closeSheets()
        openFromTimetable("6:05 PM ferry")
        expect(removeFromLockScreen, "the renamed 6:05 still on the Lock Screen")
        app.swipeUp()
        attach("renamed-stays-on-the-lock-screen")
        closeSheets()
    }

    /// `The 5:20 PM ferry was cancelled` names no day, so the next day it would be about that day's 5:20.
    /// Runs after the grant flow, on a simulator that already allows notifications.
    func testACancelledBoatsNoticeEndsWithItsDay() throws {
        launchFirst()
        armThe520(confirmation: "Boat horn set for 4:55 PM")
        app.terminate()
        app.launchArguments = base + ["-WBDemoCancel", "SEA-sf--1720"]
        app.launch()
        let notice = element(containing: "The 5:20 PM ferry was cancelled, so its reminder was removed.")
        expect(notice, "cancellation notice")

        app.terminate()
        app.launchArguments = ["-WBDemo", "YES", "-WBFixedNow", "2026-12-08T15:30:00-08:00", "-WBClock", "h12"]
        app.launch()
        expect(element(containing: "for the 4:35 PM ferry"), "the next day's answer")
        XCTAssertFalse(notice.exists, "Monday's notice on Tuesday")
        attach("cancelled-notice-the-next-day")
    }

    /// A cancelled boat's notification goes from Notification Center with its message on the main screen.
    /// The app posts that one only from the background, which a test can't time, so the boat's own alert,
    /// which has the same identifier, stands in for it. Runs after the grant flow, on a simulator that
    /// already allows notifications.
    func testACancelledBoatsNotificationGoesWithItsMessage() throws {
        launchFirst()
        armThe520(confirmation: "Boat horn set for 4:55 PM")
        app.terminate()
        app.launchArguments = base + ["-WBDemoDeliverAt", "2026-12-07T16:55:00-08:00", "-WBDemoDeliverAfter", "6"]
        app.launch()
        expect(element(containing: "Reminder set for 4:55 PM"), "the bell")
        XCUIDevice.shared.press(.home)
        expect(banner(containing: "5:20 PM ferry"), "the 5:20's notification")
        expectGone(banner(containing: "5:20 PM ferry"), "its banner", timeout: 15)

        app.launchArguments = base + ["-WBDemoCancel", "SEA-sf--1720"]
        app.launch()
        expect(element(containing: "The 5:20 PM ferry was cancelled, so its reminder was removed."), "cancellation notice")
        XCTAssertTrue(notificationCenter(shows: "5:20 PM ferry"), "in Notification Center while the message shows")

        app.terminate()
        app.launchArguments = ["-WBDemo", "YES", "-WBFixedNow", "2026-12-08T15:30:00-08:00", "-WBClock", "h12"]
        app.launch()
        expect(element(containing: "for the 4:35 PM ferry"), "the next day's answer")
        XCTAssertFalse(notificationCenter(shows: "5:20 PM ferry"), "Monday's notification on Tuesday")
    }

    /// Whether Notification Center has a notification with `text`. Comes back to the app.
    private func notificationCenter(shows text: String) -> Bool {
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let top = springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.1, dy: 0.005))
        top.press(forDuration: 0.1, thenDragTo: springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.1, dy: 0.8)))
        let found = banner(containing: text).waitForExistence(timeout: 5)
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = "notification-center-\(found)"
        shot.lifetime = .keepAlways
        add(shot)
        XCUIDevice.shared.press(.home)
        app.activate()
        return found
    }

    /// The alert's boat is on a date the timetable doesn't have (the demo's covers three weeks from
    /// its day, so a day in November has no December 7). The boat may still run: the sheet its row in
    /// Settings opens keeps the boat and its minutes, says what is missing and offers no other.
    /// Runs after the grant flow, on a simulator that already allows notifications.
    func testAnAlertOnADateWithNoTimetableKeepsItsBoat() throws {
        launchFirst()
        armThe520(confirmation: "Boat horn set for 4:55 PM")
        app.terminate()
        app.launchArguments = ["-WBDemo", "YES", "-WBFixedNow", "2026-11-10T15:30:00-08:00", "-WBClock", "h12"]
        app.launch()
        app.buttons["Settings"].firstMatch.tap()
        let row = app.buttons["settings-alert"]
        for _ in 0..<4 where !(row.waitForExistence(timeout: 2) && row.isHittable) { app.swipeUp() }
        row.tap()
        expect(element(containing: "Ferry, 5:20 PM · Mon Dec 7"), "the alert's boat in the sheet")
        expect(element(containing: "Travel to the terminal: 15 min"), "the alert's own minutes")
        expect(element(containing: "No verified timetable for Mon Dec 7 yet"), "what is missing")
        XCTAssertFalse(element(containing: "no longer in the timetable").exists, "missing data is not a removal")
        XCTAssertFalse(app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Use the")).firstMatch.exists, "no other boat")
        attach("alert-on-a-date-with-no-timetable")
        expect(app.buttons["Remove reminder"], "Remove reminder").tap()
        expectGone(app.buttons["Remove reminder"], "Remove reminder after tapping it")
        expect(element(containing: "Ferry, 5:20 PM · Mon Dec 7"), "the boat, after its alert is gone")
    }

    /// A notification banner on screen (SpringBoard draws it, even over the app).
    private func banner(containing text: String) -> XCUIElement {
        XCUIApplication(bundleIdentifier: "com.apple.springboard").descendants(matching: .any)
            .matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    /// Opens an armed sailing from its bell row, removes the reminder and
    /// closes the sheet.
    private func removeReminder(from row: XCUIElement) {
        openReminder(from: row)
        expect(app.buttons["Remove reminder"], "Remove reminder").tap()
        expectGone(app.buttons["Remove reminder"], "Remove reminder after tapping it")
        app.buttons["Close"].tap()
    }

    /// Arms the 5:20 from the timetable (permission already given) and goes
    /// back to the main screen.
    private func armThe520(confirmation: String) { arm("5:20 PM ferry", confirmation: confirmation) }

    /// Arms a sailing from the timetable (`5:20 PM ferry`, permission already
    /// given) and goes back to the main screen.
    private func arm(_ ferry: String, confirmation: String) {
        openFromTimetable(ferry)
        expect(app.buttons["Set leave alert"], "Set leave alert").tap()
        expect(element(containing: confirmation), confirmation)
        closeSheets()
    }

    /// Opens a sailing's reminder sheet from the full timetable.
    private func openFromTimetable(_ ferry: String) {
        app.buttons["Full timetable"].tap()
        let row = app.collectionViews.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", ferry)).firstMatch
        openReminder(from: expect(row, "\(ferry) row"))
    }

    /// A tap on a row shows its boat in the panel (and closes the timetable),
    /// also when the panel already shows it; the panel's action opens the sheet.
    private func openReminder(from row: XCUIElement) {
        row.tap()
        expect(app.buttons["remind-me"], "the panel's action for the tapped boat").tap()
    }

    /// Closes the reminder sheet and the timetable under it.
    private func closeSheets() {
        app.buttons["Close"].tap()
        if app.buttons["Done"].exists { app.buttons["Done"].tap() }
    }

    /// Waits for an element to go; on failure attaches a screenshot.
    private func expectGone(_ el: XCUIElement, _ what: String, timeout: TimeInterval = 5) {
        let gone = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: el)
        if XCTWaiter().wait(for: [gone], timeout: timeout) != .completed {
            attach("still-\(what)")
            XCTFail("still shown: \(what)")
        }
    }

    /// Run on a fresh install (see docs/testing.md): denying permission must never
    /// show an armed state.
    func testDeniedPermissionNeverClaimsArmed() throws {
        guard ProcessInfo.processInfo.environment["WB_DENY_TEST"] == "1" else {
            throw XCTSkip("Run alone after a fresh install with WB_DENY_TEST=1")
        }
        launchFirst()
        app.buttons["Full timetable"].tap()
        let row = app.collectionViews.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "5:20 PM ferry")).firstMatch
        openReminder(from: expect(row, "5:20 row"))
        expect(element(containing: "Ferry, 5:20 PM · Mon Dec 7"), "the 5:20 sailing in the sheet")
        expect(app.buttons["Set leave alert"], "Set leave alert").tap()
        answerPermissionAlert(allow: false)
        expect(element(containing: "Notifications are off for WhenBoat, so no alert was set."), "denied state")
        XCTAssertFalse(element(containing: "Boat horn set").exists)
        attach("denied")
        closeSheets()
        app.buttons["Settings"].firstMatch.tap()
        let turnOn = app.buttons["Turn on notifications"]
        for _ in 0..<4 where !(turnOn.waitForExistence(timeout: 2) && turnOn.isHittable) { app.swipeUp() }
        expect(element(containing: "Notifications are off for WhenBoat, so your leave alerts can't sound."), "Settings says so too")
        XCTAssertTrue(turnOn.isHittable)
        attach("denied-settings")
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

/// The WhenBoat advisory banner (docs/domain/advisories.md): one banner above
/// the answer panel, `1 other notice` opens `Notices for this route`, ✕ dismisses on
/// this device and the next notice takes its place. The answer is unchanged.
@MainActor
final class AdvisoryBannerTests: XCTestCase {
    func testBannerListAndDismissal() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = [
            "-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBClock", "h12",
            "-WBDemoAdvisory", "YES",
        ]
        app.launch()
        let first = "Demo: Seaplane boats are running every 45 minutes this evening."
        let second = "Demo: Gate E at the Ferry Building is closed. Board at Gate F."
        XCTAssertTrue(label(app, first).waitForExistence(timeout: 8), "the banner")
        XCTAssertTrue(label(app, "Leave here in 12 min").exists, "an advisory never changes the answer")
        XCTAssertFalse(label(app, second).exists, "one banner per view")
        app.buttons["1 other notice"].tap()
        XCTAssertTrue(label(app, "Notices for this route").waitForExistence(timeout: 4), "the list")
        XCTAssertTrue(label(app, second).exists, "every visible notice is listed")
        app.buttons["Done"].tap()
        app.buttons["Dismiss"].firstMatch.tap()
        XCTAssertTrue(label(app, second).waitForExistence(timeout: 4), "dismissing promotes the next notice")
        XCTAssertFalse(label(app, first).exists, "the dismissed notice is gone")
        XCTAssertFalse(app.buttons["1 other notice"].exists, "nothing more to list")
    }

    private func label(_ app: XCUIApplication, _ text: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }
}

/// The first run (commute-model.md "Setup"): one ask, nothing else on
/// screen to act on, and `Pick a terminal myself` leads to the list; a pick
/// is the trip, at the default 10 minutes.
@MainActor
final class TripSetupTests: XCTestCase {
    func testTheAskThenPickingATerminal() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = [
            "-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBClock", "h12", "-WBSetup", "ask",
        ]
        app.launch()
        XCTAssertTrue(app.staticTexts["Where are you leaving from?"].waitForExistence(timeout: 10), "the ask")
        XCTAssertTrue(app.buttons["setup-use-location"].exists)
        XCTAssertFalse(app.buttons["Remind me to leave"].exists, "the screen underneath is out of reach")
        XCTAssertFalse(app.buttons["Live boats"].exists, "and its tab bar")
        attach(app, "setup-ask")
        app.buttons["setup-pick-myself"].tap()
        XCTAssertTrue(app.staticTexts["Where do you catch the boat?"].waitForExistence(timeout: 5), "the list")
        attach(app, "setup-pick-a-terminal")
        app.buttons["setup-terminal-oakland"].tap()
        let from = app.buttons.matching(identifier: "route-from").matching(
            NSPredicate(format: "label CONTAINS %@", "Oakland Ferry Terminal"))
        XCTAssertTrue(from.firstMatch.waitForExistence(timeout: 10), "the pick is where the trip leaves from")
        XCTAssertFalse(app.buttons["setup-use-location"].exists, "setup is over")
        XCTAssertTrue(app.buttons["Live boats"].firstMatch.waitForExistence(timeout: 5), "the tab bar is back")
        let note = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "10 minutes to the terminal"))
            .firstMatch
        XCTAssertTrue(note.waitForExistence(timeout: 5), "the default time, as the engine's footnote")
        attach(app, "setup-picked")
    }

    /// The ask at the largest text size (frame 4a): only `Use my location`
    /// stays pinned; the headline, the reason, the promise and then `Pick a
    /// terminal myself` scroll in one column, with the wave dropped.
    func testTheAskAtTheLargestTextSize() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = [
            "-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBClock", "h12", "-WBSetup", "ask",
            "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL",
        ]
        app.launch()
        let use = app.buttons["setup-use-location"]
        XCTAssertTrue(use.waitForExistence(timeout: 10))
        XCTAssertTrue(use.isHittable, "pinned on screen")
        let promise = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Your location stays on this device'")).firstMatch
        let pick = app.buttons["setup-pick-myself"]
        for _ in 0..<6 where !(pick.exists && pick.isHittable) { app.swipeUp() }
        XCTAssertTrue(pick.isHittable, "the quiet button is reached by scrolling")
        XCTAssertTrue(promise.exists)
        XCTAssertLessThan(promise.frame.maxY, pick.frame.minY, "the promise comes before the quiet button")
        XCTAssertLessThan(pick.frame.maxY, use.frame.minY + 1, "the quiet button is in the column, above the pinned one")
        attach(app, "setup-ask-largest-text")
    }

    private func attach(_ app: XCUIApplication, _ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}

/// Synthetic data always shows a visible Demo marker (AGENTS.md invariant 6):
/// the timetable says `Demo timetable` under its subtitle, as Android's does,
/// from the footnote's source of truth (`schedule.synthetic`). The real
/// bundled timetable has none.
@MainActor
final class TimetableDemoMarkerTests: XCTestCase {
    override func setUp() async throws { continueAfterFailure = false }

    private func openTimetable(_ extra: [String]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = extra + ["-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBClock", "h12", "-WBOpen", "timetable"]
        app.launch()
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 10), "the timetable sheet")
        return app
    }

    func testTheDemoTimetableSaysSo() throws {
        let app = openTimetable(["-WBDemo", "YES", "-WBDemoFresh", "YES"])
        let subtitle = app.staticTexts["San Francisco → Alameda Seaplane"]
        XCTAssertTrue(subtitle.waitForExistence(timeout: 5), "the subtitle")
        let marker = app.staticTexts["timetable-demo-marker"]
        XCTAssertTrue(marker.exists, "the Demo marker in the timetable")
        XCTAssertEqual(marker.label, "Demo timetable")
        XCTAssertGreaterThanOrEqual(marker.frame.minY, subtitle.frame.maxY, "under the subtitle")
        XCTAssertLessThan(marker.frame.minY - subtitle.frame.maxY, 12, "right under it")
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "timetable-demo"
        shot.lifetime = .keepAlways
        add(shot)
    }

    func testTheRealTimetableHasNoMarker() throws {
        let app = openTimetable([])
        XCTAssertTrue(app.staticTexts["Timetable"].exists)
        XCTAssertFalse(app.staticTexts["timetable-demo-marker"].exists, "real data: no Demo marker")
    }
}

/// WhenBoat's timetable when the pair is the water shuttle towards Oakland
/// (docs/domain/connections.md, Where it shows), on the real bundled
/// timetable at Tue 2027-01-05 5:04 PM: the engine's note once at the top
/// of the list, and the 6:10's line heard inside its row after the leave-by. Every
/// other pair has neither. Opened as a tapped alert would (`-WBOpenURL`), so
/// nothing is persisted.
@MainActor
final class TimetableConnectionTests: XCTestCase {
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

    private func attach(_ app: XCUIApplication, _ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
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

/// Reset puts every choice back to its default and stores that at once, and
/// Settings says nothing about route counts: no telemetry in v1
/// (`Telemetry.available` is false), so no switch, no footer, no Reset
/// sentence and no line in the privacy summary. `Arrive early` goes from its
/// default 5 min to 6, then Reset: 5 again, and still 5 on the next launch.
/// About has the app's version, the timetable's and `Update now`. Real data, on
/// whatever the simulator holds: a Reset first gives the known defaults.
@MainActor
final class SettingsResetTests: XCTestCase {
    override func setUp() async throws { continueAfterFailure = false }

    private func openSettings() -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBSetup", "done", "-WBOpen", "settings"]
        app.launch()
        return app
    }

    func testResetPutsEveryChoiceBackAndThereAreNoRouteCounts() throws {
        var app = openSettings()
        XCTAssertTrue(app.navigationBars["Settings"].waitForExistence(timeout: 10), "the Settings tab")
        expectNoRouteCounts(app)
        app = resetEverything(app)

        var margin = marginStepper(app, minutes: 5)
        scroll(app, to: margin, up: false)
        margin.buttons.matching(NSPredicate(format: "label ENDSWITH %@", "Increment")).firstMatch.tap()
        XCTAssertTrue(marginStepper(app, minutes: 6).waitForExistence(timeout: 5), "arrive 6 min early")

        app = resetEverything(app)
        margin = marginStepper(app, minutes: 5)
        scroll(app, to: margin, up: false)
        XCTAssertTrue(margin.exists, "back to the default 5 min after Reset")

        app.terminate()
        app = openSettings()
        XCTAssertTrue(app.navigationBars["Settings"].waitForExistence(timeout: 10))
        XCTAssertTrue(marginStepper(app, minutes: 5).waitForExistence(timeout: 5), "the next launch finds the default")
        expectNoRouteCounts(app)

        // From the bottom up: About, then Privacy.
        let version = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", "Timetable version")).firstMatch
        scroll(app, to: app.buttons["Update now"], up: false)
        scroll(app, to: version, up: false)
        let ours = app.descendants(matching: .any).matching(NSPredicate(format: "label MATCHES %@", "WhenBoat, [0-9.]+")).firstMatch
        scroll(app, to: ours, up: false)
        attach(app, "settings-about")

        // The privacy summary: what is stored, and what is sent.
        let summary = app.buttons["What stays on this device"]
        scroll(app, to: summary, up: false)
        summary.tap()
        let sent = app.staticTexts["Requests for the public timetable (no personal data in them)."]
        XCTAssertTrue(sent.waitForExistence(timeout: 5), "what is sent: the timetable requests")
        for part in [
            "the places you save", "With More exact times on, recent points where you were, rounded to about 50 m",
            "To time the way to a place you save, its location, rounded to about 50 m.",
        ] {
            XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", part)).firstMatch.exists, part)
        }
        XCTAssertEqual(routeCountMentions(app).count, 0, "the privacy summary says nothing about route counts")
        attach(app, "settings-privacy-summary")
    }

    private func attach(_ app: XCUIApplication, _ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }

    private func marginStepper(_ app: XCUIApplication, minutes: Int) -> XCUIElement {
        // One adjustable named for what it does; its value says the minutes (`None` at 0).
        let value = minutes == 0 ? "None" : minutes == 1 ? "1 minute" : "\(minutes) minutes"
        return app.steppers.matching(NSPredicate(format: "label == %@ AND value == %@", "Arrive early at the terminal", value)).firstMatch
    }

    private func routeCountMentions(_ app: XCUIApplication) -> XCUIElementQuery {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS[c] %@", "route count"))
    }

    /// Nothing about route counts anywhere in the form, which loads lazily:
    /// each screenful is checked from the top down to the Reset footer.
    private func expectNoRouteCounts(_ app: XCUIApplication) {
        let reset = app.buttons["Reset WhenBoat"]
        for _ in 0..<12 {
            XCTAssertEqual(routeCountMentions(app).count, 0, "nothing about route counts")
            if reset.exists && reset.isHittable { break }
            app.swipeUp()
        }
        app.swipeUp()  // the Reset footer sits under the button
        XCTAssertTrue(reset.exists, "scrolled to Reset")
        XCTAssertEqual(routeCountMentions(app).count, 0, "nothing about route counts")
        XCTAssertFalse(app.switches["Share anonymous route counts"].exists, "no route counts switch")
    }

    /// Reset goes back to the first run, over the tabs: Settings again on the next launch.
    private func resetEverything(_ app: XCUIApplication) -> XCUIApplication {
        let reset = app.buttons["Reset WhenBoat"]
        scroll(app, to: reset, up: true)
        reset.tap()
        let confirm = app.buttons["Reset"]
        XCTAssertTrue(confirm.waitForExistence(timeout: 5), "the confirmation")
        confirm.tap()
        XCTAssertTrue(confirm.waitForNonExistence(timeout: 5))
        app.terminate()
        return openSettings()
    }

    /// Swipes the Settings form (lazily loaded) until `element` is on screen.
    private func scroll(_ app: XCUIApplication, to element: XCUIElement, up: Bool) {
        for _ in 0..<10 where !(element.exists && element.isHittable) { up ? app.swipeUp() : app.swipeDown() }
        XCTAssertTrue(element.exists && element.isHittable, "\(element) on screen")
    }
}
