import XCTest

/// Woodstock on the real bundled timetable at Tue 2027-01-05 5:04 PM (and
/// Mon 2027-01-04 9:12 AM for a day with no boats), with 8 minutes to each
/// dock and a 2 minute margin (docs/design/woodstock.md). The direction
/// switch reads as a segmented control, switches the answer, and is
/// remembered on the device. `-WBSetup done`: a rider who has answered the
/// first-run ask (a fresh simulator would show it over everything).
@MainActor
final class WoodstockFlowTests: XCTestCase {
    override func setUp() async throws { continueAfterFailure = false }

    /// `docks`: the minutes to Alameda Landing, then to Jack London Square.
    private func launch(_ extra: [String] = [], docks: String = "8", now: String = "2027-01-05T17:04:00-08:00") -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments =
            ["-WBFixedNow", now, "-WBDockMinutes", docks, "-WBMarginMinutes", "2", "-WBClock", "h12", "-WBSetup", "done"] + extra
        app.launch()
        return app
    }

    func testSwitchChangesTheAnswerAndIsRemembered() throws {
        var app = launch(["-WBWay", "outbound"])
        let control = app.segmentedControls["direction"]
        XCTAssertTrue(control.waitForExistence(timeout: 10), "the switch is one segmented control for VoiceOver")
        XCTAssertTrue(control.buttons["Towards Oakland"].isSelected)
        XCTAssertFalse(control.buttons["Towards Alameda"].isSelected)
        XCTAssertTrue(
            app.otherElements[
                "From Alameda Landing, Alameda Bohol Circle Dock, to Jack London Square, Jack London Square Water Shuttle Dock"
            ].exists, "the route speaks the dock labels and the official names")
        XCTAssertTrue(answer(app, containing: "Leave here in 12 minutes. Leave by 5:16 PM for the 5:26 PM ferry").exists)
        XCTAssertEqual(rows(app).count, 3, "three rows on a day with boats")
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Remind'")).firstMatch.exists, "the remind action")
        XCTAssertTrue(app.staticTexts["Woodstock by WhenBoat"].exists, "the masthead is one heading")
        expectHalvesOnTheSwitch(app, control)
        attach("flow-0-towards-oakland")

        control.buttons["Towards Alameda"].tap()
        XCTAssertTrue(control.buttons["Towards Alameda"].waitForSelection(), "the other half is chosen at once")
        XCTAssertTrue(
            app.otherElements[
                "From Jack London Square, Jack London Square Water Shuttle Dock, to Alameda Landing, Alameda Bohol Circle Dock"
            ].waitForExistence(timeout: 5))
        XCTAssertTrue(answer(app, containing: "for the 5:15 PM ferry").exists)
        attach("flow-1-towards-alameda")

        // Tapping the chosen half does nothing.
        control.buttons["Towards Alameda"].tap()
        XCTAssertTrue(control.buttons["Towards Alameda"].isSelected)

        // Remembered: a new launch without -WBWay shows Towards Alameda.
        app.terminate()
        app = launch()
        let again = app.segmentedControls["direction"]
        XCTAssertTrue(again.waitForExistence(timeout: 10))
        XCTAssertTrue(again.buttons["Towards Alameda"].isSelected, "the last choice is remembered on the device")
        attach("flow-2-remembered")
        again.buttons["Towards Oakland"].tap()
        XCTAssertTrue(again.buttons["Towards Oakland"].waitForSelection())
    }

    /// Monday 9:12 AM (the shuttle doesn't run on Mondays), on the real
    /// bundled timetable: study D's quiet panel (docs/design/woodstock.md,
    /// States). The engine's `No boats today` and
    /// next boat, then no rows and no `Remind me to leave`, 30 pt between the
    /// words and the wave (`.quiet .wave`) and `Full timetable ›` 6 under the
    /// panel; the switch, the route and the footer stay.
    func testMondayShowsNoRowsAndNoRemindAction() throws {
        let app = launch(["-WBWay", "outbound"], now: "2027-01-04T09:12:00-08:00")
        let words = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'No boats today'")).firstMatch
        XCTAssertTrue(words.waitForExistence(timeout: 10), "the engine's answer for a day with no boats")
        XCTAssertTrue(answer(app, containing: "Next: tomorrow 7:20 AM ferry").exists)
        XCTAssertTrue(app.segmentedControls["direction"].buttons["Towards Oakland"].isSelected, "the switch stays")
        XCTAssertTrue(
            app.otherElements[
                "From Alameda Landing, Alameda Bohol Circle Dock, to Jack London Square, Jack London Square Water Shuttle Dock"
            ].exists, "the route stays")
        XCTAssertEqual(rows(app).count, 0, "no rows on a day with no boats")
        XCTAssertEqual(
            app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Remind' OR label BEGINSWITH 'Reminder set'")).count, 0,
            "no remind action")
        let link = app.buttons["Full timetable"]
        XCTAssertTrue(link.exists, "Full timetable stays")
        // The footer, as heard: the engine's spoken footnote.
        XCTAssertTrue(answer(app, containing: "8 minutes to the dock, plus 2 minutes early").exists, "the footer stays")
        // The words, 30 to the wave, the panel's foot (the track: the 34 pt wave box and the
        // caption lane under it, 28 + a 17 pt line + 5 = 50 pt at the default size), then 6 to the link.
        XCTAssertEqual(link.frame.minY - words.frame.maxY, 30 + 50 + 6, accuracy: 1, "words \(words.frame), link \(link.frame)")
        attach("monday-0-no-rows")

        link.tap()
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 5), "the timetable opens")
        XCTAssertTrue(
            app.collectionViews.buttons.matching(NSPredicate(format: "label BEGINSWITH '7:20 AM ferry'")).firstMatch.exists,
            "tomorrow's boats are in the timetable")
        app.buttons["Done"].tap()
    }

    /// Shuttle-to-ferry connections in the full timetable, towards Oakland only
    /// (docs/domain/connections.md), on the real bundled timetable at Tue 5:04
    /// PM: the engine's note once atop the list, and the 6:10's line heard
    /// inside its row's one element, after the leave-by. The main screen's
    /// rows never carry one; the 5:26 reads as before; Wednesday's 7:42 names
    /// both ferries; towards Alameda has none (off in v1) and no note.
    func testFullTimetableNamesTheFerryAShuttleIsFor() throws {
        let app = launch(["-WBWay", "outbound"])
        XCTAssertTrue(app.segmentedControls["direction"].waitForExistence(timeout: 10))
        XCTAssertEqual(rows(app).count, 3)
        XCTAssertFalse(answer(app, containing: "For the").exists, "no line on the main screen's rows")
        XCTAssertFalse(answer(app, containing: Self.note).exists, "no note on the main screen")
        app.buttons["Full timetable"].tap()
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 5))

        let note = app.staticTexts["timetable-connections-note"]
        XCTAssertTrue(note.exists, "the note at the top of the list")
        XCTAssertEqual(note.label, Self.note)
        let list = app.collectionViews.firstMatch
        let tenPast6 = list.buttons["6:10 PM ferry, leave by 6:00 PM. For the 6:30 PM ferry to San Francisco"]
        XCTAssertTrue(tenPast6.exists, "the line is part of the row's one element")
        XCTAssertTrue(list.buttons["5:26 PM ferry, leave by 5:16 PM"].exists, "a row without a connection reads as before")
        // Drawn inside the row's button, beside its time and leave-by (XCUITest
        // lists a button's texts; VoiceOver reads the button's label alone).
        let line = tenPast6.staticTexts["For the 6:30 ferry to San Francisco"]
        XCTAssertTrue(line.exists, "the visible line, verbatim, inside the row")
        XCTAssertGreaterThan(line.frame.minY, tenPast6.staticTexts["6:10"].frame.maxY, "under the time")
        let header = list.staticTexts.matching(NSPredicate(format: "label BEGINSWITH[c] 'today'")).firstMatch
        XCTAssertLessThanOrEqual(note.frame.maxY, header.frame.minY, "before the first section header")
        attach("connections-0-tuesday")

        let twoFerries = list.buttons[
            "7:42 AM ferry, leave by 7:32 AM. For the 8:00 AM ferry to San Francisco and the 8:05 AM to South San Francisco"]
        XCTAssertTrue(scroll(list, to: twoFerries), "Wednesday's 7:42 names both ferries")
        attach("connections-1-two-ferries")
        app.buttons["Done"].tap()

        let control = app.segmentedControls["direction"]
        control.buttons["Towards Alameda"].tap()
        XCTAssertTrue(control.buttons["Towards Alameda"].waitForSelection())
        app.buttons["Full timetable"].tap()
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.collectionViews.buttons.matching(NSPredicate(format: "label BEGINSWITH '5:37 PM ferry'")).firstMatch.exists)
        XCTAssertFalse(app.staticTexts["timetable-connections-note"].exists, "towards Alameda: no note")
        XCTAssertFalse(answer(app, containing: "For the").exists || answer(app, containing: "After the").exists, "and no line")
        attach("connections-2-towards-alameda")
        app.buttons["Done"].tap()
        control.buttons["Towards Oakland"].tap()
        XCTAssertTrue(control.buttons["Towards Oakland"].waitForSelection())
    }

    /// A rider who has just boarded the 6:10 opens the timetable to see which
    /// ferry it meets. A minute after it sails the row is first under today: `departed`, no arrival
    /// (Woodstock shows none), and the same line it had before. It is not a
    /// button (nothing to remind), and the main screen has no such row.
    func testTheBoatYouAreOnKeepsItsLineInTheFullTimetable() throws {
        let app = launch(["-WBWay", "outbound"], now: "2027-01-05T18:11:00-08:00")
        XCTAssertTrue(app.segmentedControls["direction"].waitForExistence(timeout: 10))
        XCTAssertFalse(answer(app, containing: "departed").exists, "no departed row on Woodstock's main screen")
        app.buttons["Full timetable"].tap()
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 5))
        let list = app.collectionViews.firstMatch
        let row = list.descendants(matching: .any).matching(identifier: "departed-row").firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 5), "the boat you're on is listed")
        XCTAssertEqual(row.label, "6:10 PM ferry, departed. For the 6:30 PM ferry to San Francisco")
        XCTAssertFalse(answer(app, containing: "arrives").exists, "Woodstock shows no arrivals")
        XCTAssertFalse(rows(app).matching(NSPredicate(format: "label BEGINSWITH '6:10 PM ferry'")).firstMatch.exists, "not a button")
        XCTAssertTrue(app.staticTexts["timetable-connections-note"].exists, "its line counts for the note")
        let next = rows(app).firstMatch
        XCTAssertLessThan(row.frame.minY, next.frame.minY, "first in today's section")
        attach("connections-3-the-boat-youre-on")
        app.buttons["Done"].tap()
    }

    /// Friday pairs Friday's own boats (connections.md, Friday): the shuttle
    /// runs its weekend table and the ferries their weekday one, so the 9:46,
    /// not the 9:24 the printed schedule marks, is the one for the 10:05.
    func testFridayFollowsFridaysFerries() throws {
        // Real data keeps its cache between runs, and a first launch installs
        // the bundle from the day before. Open on Tuesday first, so the cache
        // starts on Monday Jan 4 as the other tests here expect, then on Friday.
        launch(["-WBWay", "outbound"]).terminate()
        let app = launch(["-WBWay", "outbound", "-WBOpen", "timetable"], now: "2027-01-08T07:00:00-08:00")
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["timetable-connections-note"].exists)
        let list = app.collectionViews.firstMatch
        XCTAssertTrue(list.buttons["7:20 AM ferry, leave by 7:10 AM. For the 7:35 AM ferry to San Francisco"].exists)
        attach("connections-3-friday")
        XCTAssertTrue(scroll(list, to: list.buttons["9:46 AM ferry, leave by 9:36 AM. For the 10:05 AM ferry to San Francisco"]))
        XCTAssertTrue(list.buttons["9:24 AM ferry, leave by 9:14 AM"].exists, "the 9:24 has no line on Friday")
        attach("connections-4-friday-later")
        app.buttons["Done"].tap()
    }

    /// At the largest text size the note scrolls away with the list, and a
    /// row's line wraps under its stacked time and leave-by inside the row,
    /// left of the bell column, never truncated.
    func testFullTimetableAtTheLargestTextSize() throws {
        let app = launch([
            "-WBWay", "outbound", "-WBOpen", "timetable", "-UIPreferredContentSizeCategoryName",
            "UICTContentSizeCategoryAccessibilityXXXL",
        ])
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["timetable-connections-note"].exists, "the note, at the top of the list")
        let list = app.collectionViews.firstMatch
        let row = list.buttons["6:10 PM ferry, leave by 6:00 PM. For the 6:30 PM ferry to San Francisco"]
        XCTAssertTrue(scroll(list, to: row))
        let line = row.staticTexts["For the 6:30 ferry to San Francisco"]
        XCTAssertTrue(line.exists)
        XCTAssertGreaterThan(line.frame.minY, row.staticTexts["leave 6:00"].frame.maxY, "under the leave-by")
        XCTAssertLessThanOrEqual(line.frame.maxY, row.frame.maxY + 0.5, "inside the row")
        XCTAssertLessThanOrEqual(line.frame.maxX, row.frame.maxX - 24 - 28 + 0.5, "left of the bell column")
        XCTAssertGreaterThan(line.frame.height, 2 * 40, "wrapped, not truncated, at this size")
        attach("connections-5-largest-text")
    }

    static let note = "WhenBoat's connections, from the timetable. Not guaranteed."

    /// Swipes the list up until `row` is on screen (the list is lazy).
    private func scroll(_ list: XCUIElement, to row: XCUIElement) -> Bool {
        for _ in 0..<12 {
            if row.exists && row.isHittable { return true }
            list.swipeUp(velocity: .slow)
        }
        return row.exists && row.isHittable
    }

    /// At the largest text size the halves stack, Towards Oakland on top, and
    /// VoiceOver's elements are the drawn halves (a tab row): a segmented
    /// control's side-by-side segments would cross them.
    func testLargestTextStacksTheHalves() throws {
        let app = launch(["-WBWay", "outbound", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
        let control = app.descendants(matching: .any)["direction"]
        XCTAssertTrue(control.waitForExistence(timeout: 10))
        let oakland = control.buttons["Towards Oakland"]
        let alameda = control.buttons["Towards Alameda"]
        XCTAssertTrue(oakland.isSelected)
        XCTAssertFalse(alameda.isSelected)
        XCTAssertLessThanOrEqual(oakland.frame.maxY, alameda.frame.minY + 1, "Towards Oakland on top")
        XCTAssertEqual(oakland.frame.width, control.frame.width, accuracy: 1, "each half is full width")
        XCTAssertGreaterThanOrEqual(alameda.frame.height, 44)
        expectHalvesOnTheSwitch(app, control)
        attach("ax5-0-stacked")
        alameda.tap()
        XCTAssertTrue(alameda.waitForSelection())
        XCTAssertTrue(answer(app, containing: "for the 5:15 PM ferry").waitForExistence(timeout: 5))
        attach("ax5-1-towards-alameda")
    }

    /// The halves' accessibility frames lie on the drawn switch, clear of the
    /// route under it (VoiceOver's focus outlines and touch exploration).
    private func expectHalvesOnTheSwitch(_ app: XCUIApplication, _ control: XCUIElement) {
        let route = app.otherElements.matching(NSPredicate(format: "label BEGINSWITH 'From '")).firstMatch
        XCTAssertTrue(route.exists)
        for half in ["Towards Oakland", "Towards Alameda"] {
            let f = control.buttons[half].frame
            XCTAssertTrue(control.frame.insetBy(dx: -0.5, dy: -0.5).contains(f), "\(half) \(f) is on the switch \(control.frame)")
            XCTAssertFalse(f.intersects(route.frame), "\(half) \(f) is clear of the route \(route.frame)")
        }
    }

    /// A tapped alert for the other direction (the shared `openSailing`, here
    /// through `-WBOpenURL`) while Towards Oakland is remembered, with 8 min
    /// to Alameda Landing and 20 to Jack London Square: the answer uses the
    /// 20 minutes to its own FROM dock (leave by 5:15 for the 5:37, not by
    /// 5:05 for the 5:15), and tapping the remembered half goes back to it.
    func testAnAlertForTheOtherWayUsesItsDockAndTheSwitchGoesBack() throws {
        let app = launch(
            [
                "-WBWay", "outbound", "-WBOpenURL",
                "whenboat://sailing/x?from=jack-london-water-shuttle&to=alameda-bohol-circle",
            ], docks: "8,20")
        let done = app.buttons["Done"]
        XCTAssertTrue(done.waitForExistence(timeout: 10), "the alert opens the timetable")
        done.tap()
        let control = app.segmentedControls["direction"]
        XCTAssertTrue(control.waitForExistence(timeout: 5))
        XCTAssertTrue(control.buttons["Towards Alameda"].isSelected, "the switch shows the alert's direction")
        XCTAssertTrue(answer(app, containing: "Leave by 5:15 PM for the 5:37 PM ferry").waitForExistence(timeout: 5))
        XCTAssertTrue(answer(app, containing: "20 minutes to the dock, plus 2 minutes early").exists, "Jack London Square's minutes")
        // The spoken answer still names the 5:15, in its note (`Past your
        // usual leave time for the 5:15 PM ferry`), never as the boat to leave for.
        XCTAssertFalse(answer(app, containing: "Leave by 5:05 PM for the 5:15 PM ferry").exists, "never Alameda Landing's 8 minutes")
        attach("transient-0-alert")

        control.buttons["Towards Oakland"].tap()
        XCTAssertTrue(control.buttons["Towards Oakland"].waitForSelection(), "the remembered half goes back at once")
        XCTAssertTrue(answer(app, containing: "Leave by 5:16 PM for the 5:26 PM ferry").waitForExistence(timeout: 5))
        XCTAssertTrue(answer(app, containing: "8 minutes to the dock, plus 2 minutes early").exists)
        attach("transient-1-back")
    }

    /// A timetable without the shuttle's docks (a suspension retires them):
    /// the honest empty panel under the remembered direction, never the
    /// catalog's first route (the demo bay's San Francisco → Alameda
    /// Seaplane) worked out with Alameda Landing's minutes, and nothing to
    /// arm an alert for.
    func testATimetableWithoutTheShuttleShowsNoOtherRoute() throws {
        let app = launch(["-WBDemo", "YES", "-WBDemoNetwork", "bay", "-WBWay", "outbound"])
        let control = app.segmentedControls["direction"]
        XCTAssertTrue(control.waitForExistence(timeout: 10))
        XCTAssertTrue(control.buttons["Towards Oakland"].isSelected)
        XCTAssertTrue(app.staticTexts["Getting the timetable…"].waitForExistence(timeout: 5), "the empty panel")
        expectNoOtherRoute(app)
        attach("no-shuttle-0-towards-oakland")
        control.buttons["Towards Alameda"].tap()
        XCTAssertTrue(control.buttons["Towards Alameda"].waitForSelection())
        XCTAssertTrue(app.staticTexts["Getting the timetable…"].exists)
        expectNoOtherRoute(app)
        attach("no-shuttle-1-towards-alameda")
    }

    private func expectNoOtherRoute(_ app: XCUIApplication) {
        for text in ["San Francisco", "Alameda Seaplane", "Leave by", "min to the dock"] {
            XCTAssertFalse(answer(app, containing: text).exists, "\(text): another route's answer")
        }
        XCTAssertFalse(app.buttons["Remind me to leave"].exists, "no alert for another route's boat")
    }

    /// No telemetry in v1 (`Telemetry.available` is false): Settings has no route counts switch and says nothing about
    /// route counts, the Privacy footer and the Reset footer included. The
    /// form loads lazily, so each screenful is checked on the way down.
    func testSettingsSayNothingAboutRouteCounts() throws {
        let app = launch(["-WBOpen", "settings"])
        XCTAssertTrue(app.navigationBars["Settings"].waitForExistence(timeout: 10), "the Settings tab")
        let mentions = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS[c] %@", "route count"))
        let reset = app.buttons["Reset Woodstock"]
        for _ in 0..<12 {
            XCTAssertEqual(mentions.count, 0, "nothing about route counts")
            if reset.exists && reset.isHittable { break }
            app.swipeUp()
        }
        app.swipeUp()  // the Reset footer sits under the button
        XCTAssertTrue(reset.exists, "scrolled to Reset")
        XCTAssertTrue(answer(app, containing: "the trips Woodstock remembers").exists, "the footer says what Reset removes")
        XCTAssertEqual(mentions.count, 0, "nothing about route counts")
        XCTAssertFalse(app.switches["Share anonymous route counts"].exists, "no route counts switch")
        attach("settings-no-route-counts")
    }

    /// About says how far ahead the shuttle's timetable goes, on the bundled one.
    func testAboutSaysHowFarTheTimetableGoes() throws {
        let app = launch(["-WBOpen", "settings"])
        XCTAssertTrue(app.navigationBars["Settings"].waitForExistence(timeout: 10), "the Settings tab")
        let through = app.descendants(matching: .any).matching(
            NSPredicate(format: "label MATCHES %@", "Verified through, [A-Z][a-z]{2} [A-Z][a-z]{2} [0-9]{1,2}")
        ).firstMatch
        let update = app.buttons["Update now"]
        for _ in 0..<12 where !(update.exists && update.isHittable) { app.swipeUp() }
        XCTAssertTrue(through.exists, "Verified through")
        attach("settings-about")
    }

    /// Settings' `Notifications are off for Woodstock` row follows iOS
    /// Settings while the tab stays open: denied in context, turned on from
    /// the row's own button, then off and on again. Needs Woodstock undecided
    /// (a fresh simulator, apple/scripts/woodstock-acceptance.sh), so its name
    /// runs it before testLeaveAlertWithTheHorn, and it leaves them on.
    func testDeniedNotificationsRowFollowsIOSSettings() throws {
        let app = launch(["-WBWay", "outbound"])
        removeLeftoverAlert(app)
        let remind = app.buttons["Remind me to leave"]
        XCTAssertTrue(remind.waitForExistence(timeout: 10))
        remind.tap()
        let set = app.buttons["Set leave alert"]
        XCTAssertTrue(set.waitForExistence(timeout: 5))
        set.tap()
        let prompt = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.firstMatch
        if prompt.waitForExistence(timeout: 15) {
            for label in ["Don’t Allow", "Don't Allow"] where prompt.buttons[label].exists {
                prompt.buttons[label].tap()
                break
            }
        } else if !answer(app, containing: "so no alert was set").exists {
            removeLeftoverAlert(app)
            throw XCTSkip("Notifications were already allowed for Woodstock here: run on a fresh simulator (woodstock-acceptance.sh)")
        }
        XCTAssertTrue(answer(app, containing: "Notifications are off for Woodstock, so no alert was set.").waitForExistence(timeout: 10))
        app.buttons["Close"].tap()

        app.buttons["Settings"].firstMatch.tap()
        let row = answer(app, containing: "Notifications are off for Woodstock, so your leave alerts can't sound.")
        // Leave alerts sit below Your timing and the location rows, past the
        // first screen: the Form draws a row only once it is scrolled to.
        XCTAssertTrue(app.navigationBars["Settings"].waitForExistence(timeout: 5))
        for _ in 0..<6 where !(row.exists && app.buttons["Turn on notifications"].isHittable) { app.swipeUp() }
        XCTAssertTrue(row.waitForExistence(timeout: 5), "denied: the row says so")
        attach("permission-0-denied")
        app.buttons["Turn on notifications"].tap()

        let ios = XCUIApplication(bundleIdentifier: "com.apple.Preferences")
        XCTAssertTrue(ios.wait(for: .runningForeground, timeout: 10), "the row's button opens iOS Settings")
        let allow = allowNotifications(in: ios)
        setSwitch(allow, on: true)
        app.activate()
        XCTAssertTrue(app.navigationBars["Settings"].waitForExistence(timeout: 10), "back on the Settings tab")
        XCTAssertTrue(row.waitForNonExistence(timeout: 5), "turned on: the row goes without leaving Settings")
        XCTAssertFalse(app.buttons["Turn on notifications"].exists)
        attach("permission-1-turned-on")

        ios.activate()
        setSwitch(allow, on: false)
        app.activate()
        XCTAssertTrue(row.waitForExistence(timeout: 10), "turned off with Settings on screen: the row comes back")
        attach("permission-2-turned-off")

        // Leave them on, as the horn test expects.
        ios.activate()
        setSwitch(allow, on: true)
        app.activate()
        XCTAssertTrue(row.waitForNonExistence(timeout: 10))
    }

    /// Woodstock's `Allow Notifications` switch in iOS Settings. The row's
    /// button opens that page, but on a just-booted simulator Settings can
    /// open at its root instead (still `Optimizing Search and Siri`): then
    /// Apps › Woodstock › Notifications.
    private func allowNotifications(in ios: XCUIApplication) -> XCUIElement {
        let allow = ios.switches["Allow Notifications"]
        if allow.waitForExistence(timeout: 5) { return allow }
        attach("ios-settings-root")
        // In the page's list, never the status bar's `Woodstock` breadcrumb.
        let lists = ios.descendants(matching: .any).matching(
            NSPredicate(
                format: "elementType == %d OR elementType == %d", XCUIElement.ElementType.collectionView.rawValue,
                XCUIElement.ElementType.table.rawValue))
        for name in ["Apps", "Woodstock", "Notifications"] {
            let item = lists.descendants(matching: .any).matching(NSPredicate(format: "label == %@", name)).firstMatch
            var swipes = 0
            while !(item.exists && item.isHittable), swipes < 8 {
                ios.swipeUp()
                swipes += 1
            }
            XCTAssertTrue(item.isHittable, "iOS Settings: \(name)")
            item.tap()
        }
        XCTAssertTrue(allow.waitForExistence(timeout: 10), "on Woodstock's notification settings")
        return allow
    }

    /// Sets an iOS Settings switch, tapping its toggle at the trailing edge
    /// when a tap on the middle of the row doesn't change it.
    private func setSwitch(_ toggle: XCUIElement, on: Bool) {
        let wanted = on ? "1" : "0"
        guard toggle.value as? String != wanted else { return }
        toggle.tap()
        let changed = XCTNSPredicateExpectation(predicate: NSPredicate(format: "value == %@", wanted), object: toggle)
        if XCTWaiter().wait(for: [changed], timeout: 3) != .completed {
            toggle.coordinate(withNormalizedOffset: CGVector(dx: 0.95, dy: 0.5)).tap()
        }
        let done = XCTNSPredicateExpectation(predicate: NSPredicate(format: "value == %@", wanted), object: toggle)
        XCTAssertEqual(XCTWaiter().wait(for: [done], timeout: 5), .completed, "Allow Notifications \(wanted)")
    }

    /// A leave alert with the horn, through WhenBoat's shared reminder code:
    /// the 5:26 from Alameda Landing, 8 min to the dock + 2 min margin, alerts
    /// at 5:11 PM. The panel's action turns into `Reminder set · 5:11 PM` at
    /// once. The OS queue is written by `-WBDumpNotifications` and read from
    /// the app's container afterwards (docs/platforms/apple.md).
    func testLeaveAlertWithTheHorn() throws {
        let app = launch(["-WBWay", "outbound", "-WBDumpNotifications", "YES"])
        // Real data keeps reminders across runs: start and end with none armed.
        removeLeftoverAlert(app)
        addTeardownBlock { @MainActor in self.removeLeftoverAlert(app) }
        let remind = app.buttons["Remind me to leave"]
        XCTAssertTrue(remind.waitForExistence(timeout: 10))
        remind.tap()
        XCTAssertTrue(answer(app, containing: "Alameda Landing").waitForExistence(timeout: 5), "From uses the dock label")
        XCTAssertTrue(answer(app, containing: "Time to Alameda Landing: 8 min").exists)
        XCTAssertTrue(answer(app, containing: "alert at 5:11 PM").exists, "the planner's summary")
        // The card names the docks as the From and To rows do, never the data's names.
        XCTAssertTrue(answer(app, containing: "Alameda Landing → Jack London Square").exists, "the summary uses the dock labels")
        XCTAssertFalse(answer(app, containing: "Bohol Circle →").exists, "not the data's names")
        attach("alert-0-sheet")
        XCTAssertFalse(app.buttons["Show on Lock Screen"].exists, "no Live Activity in v1")
        app.buttons["Set leave alert"].tap()
        let alert = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.firstMatch
        if alert.waitForExistence(timeout: 15) {
            for label in ["Allow", "Allow Notifications"] where alert.buttons[label].exists {
                alert.buttons[label].tap()
                break
            }
        }
        XCTAssertTrue(
            answer(app, containing: "Boat horn set for 5:11 PM").waitForExistence(timeout: 10), "confirmed once the OS accepted it")
        attach("alert-1-armed")
        app.buttons["Close"].tap()
        let set = app.buttons["Reminder set · 5:11 PM"]
        XCTAssertTrue(set.waitForExistence(timeout: 5), "the panel's action says so at once (a filled bell)")
        XCTAssertFalse(app.buttons["Remind me to leave"].exists)
        XCTAssertTrue(answer(app, containing: "Reminder set for 5:11 PM").exists, "the row's bell")
        attach("alert-2-main")
        // Its row in Settings opens the same sheet.
        app.buttons["Settings"].firstMatch.tap()
        let row = app.buttons["settings-alert"]
        for _ in 0..<6 where !(row.exists && row.isHittable) { app.swipeUp() }
        XCTAssertTrue(row.label.contains("Alameda Landing"), row.label)
        row.tap()
        XCTAssertTrue(app.buttons["Update leave alert"].waitForExistence(timeout: 5), "the sheet edits the alert")
        XCTAssertTrue(answer(app, containing: "Time to Alameda Landing: 8 min").exists)
        attach("alert-3-from-settings")
        // The Siri tip in Settings under the sheet has a Close too.
        app.navigationBars["Remind me to leave"].buttons["Close"].tap()
        app.buttons["Next boat"].firstMatch.tap()
        XCTAssertTrue(set.waitForExistence(timeout: 5))
        set.tap()
        let remove = app.buttons["Remove reminder"]
        XCTAssertTrue(remove.waitForExistence(timeout: 5))
        remove.tap()
        app.buttons["Close"].tap()
        XCTAssertTrue(app.buttons["Remind me to leave"].waitForExistence(timeout: 5), "and back after Remove reminder")
        XCTAssertFalse(answer(app, containing: "Reminder set").exists)
    }

    /// Removes the panel sailing's alert if one is armed (a run that stopped
    /// part way), from wherever the app is.
    private func removeLeftoverAlert(_ app: XCUIApplication) {
        for close in ["Close", "Done"] where app.buttons[close].exists { app.buttons[close].tap() }
        // `Remind me to leave`, or `Reminder set · 5:11 PM` when one is armed.
        let action = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Remind'")).firstMatch
        guard action.waitForExistence(timeout: 10), action.label.hasPrefix("Reminder set") else { return }
        action.tap()
        let remove = app.buttons["Remove reminder"]
        if remove.waitForExistence(timeout: 5) { remove.tap() }
        if app.buttons["Close"].waitForExistence(timeout: 2) { app.buttons["Close"].tap() }
    }

    /// The main screen's rows: buttons spoken `5:26 PM ferry, leave by 5:16 PM`.
    private func rows(_ app: XCUIApplication) -> XCUIElementQuery {
        app.buttons.matching(NSPredicate(format: "label CONTAINS ' ferry'"))
    }

    private func answer(_ app: XCUIApplication, containing text: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    private func attach(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}

extension XCUIElement {
    /// Waits up to 5 seconds for the element to be selected.
    fileprivate func waitForSelection() -> Bool {
        let selected = NSPredicate(format: "isSelected == true")
        return XCTWaiter().wait(for: [XCTNSPredicateExpectation(predicate: selected, object: self)], timeout: 5) == .completed
    }
}
