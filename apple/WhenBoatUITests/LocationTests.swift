import XCTest

/// From where you are (docs/domain/travel-time.md, build order step 7) on
/// iPhone and iPad, run by apple/scripts/location-acceptance.sh on a fresh
/// simulator. Demo mode never calls an OS location API: its fixes are
/// injected (`-WBFixedLocation`, labelled `Demo location`) on the synthetic
/// table (`Demo travel times`). `testRealLocation` drives CoreLocation itself:
/// the first-run ask's When In Use prompt and the simulator's location
/// (`xcrun simctl location … set`). Since the commute model the switch is
/// `Use my location`, and a rider's typed time is one number per terminal
/// (the commute editor and its typed drive are gone, and with them the
/// `testDriverDefaultsReachATypedDrive` case that drove the editor).
@MainActor
final class LocationTests: XCTestCase {
    /// About 1.7 km from the demo San Francisco terminal (DemoTravel.bayLocation).
    static let demoLocation = "37780000,-122396000,10"
    /// 42 miles away: beyond the walk and bike tables.
    static let farAway = "37340000,-121890000,10"

    override func setUp() async throws { continueAfterFailure = false }

    private func launch(now: String, _ extra: [String]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", now, "-WBClock", "h12"] + extra
        app.launch()
        return app
    }

    /// 4:48 PM, the demo trip's typed 15 minutes, from 1.7 km away: the
    /// leave time moves to 5:21 for the 6:05, `Might make the 5:20`, and the
    /// footnote's walk, attribution and demo markers; the reminder sheet
    /// starts from the estimate, its alert 5 minutes before the leave time. The first look reads `Leave here by` and
    /// `39 minutes' walk from here`; once that look is in the trip memory the
    /// same 39 minutes read `Leave by` and `39 minutes to the terminal` (a
    /// look from today alone is not yet `Your usual`, commute-model.md
    /// "Without an estimate"), so only what both share is asserted.
    func testLocationOnLeavesFromHere() throws {
        let app = launch(now: "2026-12-07T16:48:00-08:00", ["-WBFixedLocation", Self.demoLocation])
        expect(app, "Leave here in 33 minutes. Leave")
        expect(app, "by 5:21 PM for the 6:05 PM ferry. Next option: leave at 6:16 PM. Might make the 5:20 PM ferry if you leave now")
        XCTAssertTrue(modes(app).waitForExistence(timeout: 5), "the way to change how you get there")
        attach(app, "location-on")
        app.swipeUp()
        expect(app, "39 minutes' walk")
        expect(app, "plus 5 minutes early")
        expect(app, "Demo timetable. Copyright OpenStreetMap contributors. Demo location. Demo travel times")
        attach(app, "location-on-footnote")
        app.swipeDown()
        app.buttons["Remind me to leave"].tap()
        expect(app, "Travel to the terminal: 39 min")
        expect(app, "alert at 5:16 PM")
        attach(app, "location-reminder-sheet")
    }

    /// Bike (travel-time.md "Bike"), from the same spot 1.7 km away: the ride
    /// from the demo table's bike layer, in the engine's words, never the
    /// walk's; the mode row shows Bike; and Settings lists Bike second in
    /// `Getting there`, with `Custom time` last.
    func testBikeFromHere() throws {
        let app = launch(now: "2026-12-07T16:48:00-08:00", ["-WBFixedLocation", Self.demoLocation, "-WBGettingThere", "bike"])
        expect(app, "Leave here by")
        XCTAssertTrue(modes(app).buttons["Bike"].isSelected, "the row shows the rider's Bike")
        attach(app, "bike-main")
        app.swipeUp()
        expect(app, "bike ride from here")
        XCTAssertFalse(element(app, "walk from here").exists, "never the walk's figure for a ride")
        attach(app, "bike-footnote")
        app.swipeDown()
        app.buttons["Settings"].firstMatch.tap()
        // The form's rows, not the mode row's segments behind the sheet.
        let list = app.collectionViews.firstMatch.descendants(matching: .any)
        let bike = scrollTo(app, list.matching(NSPredicate(format: "label == 'Bike'")).firstMatch)
        let walk = list.matching(NSPredicate(format: "label == 'Walk'")).firstMatch
        XCTAssertTrue(walk.exists, "Walk is listed")
        XCTAssertLessThan(walk.frame.minY, bike.frame.minY, "Bike comes second, after Walk")
        attach(app, "bike-settings")
        // The last choice, below the fold: `Custom time`, after Drive.
        let other = scrollTo(app, list.matching(NSPredicate(format: "label BEGINSWITH 'Custom time'")).firstMatch)
        let drive = list.matching(NSPredicate(format: "label == 'Drive'")).firstMatch
        XCTAssertTrue(drive.exists && drive.frame.minY < other.frame.minY, "Custom time comes last")
        XCTAssertFalse(element(app, "Bike, bus or another way").exists, "the old label is gone")
        attach(app, "bike-settings-last")
    }

    /// 5:12 PM from the same spot: the 5:20 is still in port, but a confident
    /// fix 10 minutes' run away can't make it.
    func testCantMakeIt() throws {
        let app = launch(now: "2026-12-07T17:12:00-08:00", ["-WBFixedLocation", Self.demoLocation])
        expect(app, "Can't walk to the 5:20 PM ferry in time")
        expect(app, "can't walk there in time")
        attach(app, "location-cant-make-it")
    }

    /// Off (a demo rider who never turned it on): the typed time's answer
    /// and footnote; Settings shows `Arrive early`, the typed `Time to the
    /// terminal` and the switch, off, with no pace. Turned on (demo: no
    /// prompt), the pace and the way of getting there show, and the main
    /// screen leaves from here.
    func testOffByDefaultThenOn() throws {
        let app = launch(now: "2026-12-07T16:48:00-08:00", [])
        expect(app, "Leave here in 12 minutes. Leave by 5:00 PM for the 5:20 PM ferry")
        expect(app, "15 minutes to the terminal, plus 5 minutes early")
        XCTAssertFalse(element(app, "from here").exists, "nothing from here while it's off")
        XCTAssertFalse(modes(app).exists, "no mode row while location is off")
        attach(app, "location-off")
        app.buttons["Settings"].firstMatch.tap()
        let toggle = scrollTo(app, app.switches["Use my location"])
        XCTAssertEqual(toggle.value as? String, "0", "off")
        // One adjustable, named for what it does, with its minutes as the value.
        let early = app.descendants(matching: .any)["timing-buffer"]
        XCTAssertTrue(early.exists)
        XCTAssertEqual(early.label, "Arrive early at the terminal")
        XCTAssertEqual(early.value as? String, "5 minutes")
        XCTAssertEqual(early.elementType, .stepper)
        expect(app, "Time to the terminal")
        // Location off: the typed time first, named for its terminal, then `Arrive early`, then the switch.
        let typed = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Time to San Francisco'")).firstMatch
        XCTAssertTrue(typed.exists, "the row is named `Time to <terminal>`")
        XCTAssertEqual(typed.value as? String, "15 minutes")
        XCTAssertLessThan(typed.frame.minY, early.frame.minY, "Time to the terminal comes before Arrive early")
        XCTAssertLessThan(early.frame.minY, toggle.frame.minY)
        XCTAssertFalse(element(app, "Your pace").exists, "no pace without an estimate to scale")
        XCTAssertFalse(element(app, "Getting there").exists)
        attach(app, "location-settings-off")
        toggle.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap()
        // The pace and the way of getting there arrive above the switch and push it down the form
        // (the form's own picker: the main screen's mode row, also `Getting there`, appears behind the sheet).
        XCTAssertTrue(app.collectionViews.firstMatch.descendants(matching: .any)["timing-getting-there"].waitForExistence(timeout: 10))
        XCTAssertEqual(scrollTo(app, app.switches["Use my location"]).value as? String, "1")
        XCTAssertFalse(element(app, "Location is off").exists, "granted: no status row")
        attach(app, "location-settings-on")
        app.buttons["Next boat"].firstMatch.tap()
        expect(app, "by 5:21 PM for the 6:05 PM ferry")
        XCTAssertTrue(modes(app).waitForExistence(timeout: 5), "the mode row arrives with location")
    }

    /// The mode row (docs/design/mode-picker.md): between the journey line
    /// and FROM, four segments named with the engine's labels in
    /// order, Walk chosen. Drive changes the answer at once (the footnote's
    /// walk becomes a drive), and Settings shows the same choice. `Not
    /// walking?` is gone.
    func testGettingThereRow() throws {
        let app = launch(now: "2026-12-07T16:48:00-08:00", ["-WBFixedLocation", Self.demoLocation])
        let row = modes(app)
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        XCTAssertEqual(row.buttons.allElementsBoundByIndex.map(\.label), ["Walk", "Bike", "Drive", "Custom time"])
        XCTAssertTrue(row.buttons["Walk"].isSelected, "Walk by default")
        XCTAssertGreaterThanOrEqual(row.frame.height, 44, "a whole tap target tall")
        let from = app.buttons["route-from"].frame
        XCTAssertLessThanOrEqual(row.frame.maxY, from.minY + 0.5, "above FROM")
        // FROM's frame has its press wash, 8 pt past the names; the capsule is 2 pt inside its segment.
        XCTAssertEqual(row.frame.minX + 2, from.minX + 8, accuracy: 1, "right of the dots, on the names' edge")
        XCTAssertLessThanOrEqual(row.frame.width, 256.5, "four segments of 64 at most")
        for b in row.buttons.allElementsBoundByIndex {
            XCTAssertTrue(row.frame.insetBy(dx: -1, dy: -1).contains(b.frame), "\(b.label) is spoken where it is drawn: \(b.frame)")
        }
        XCTAssertTrue(app.buttons["leaving-from"].label.contains("Where you are now"))
        // Directions end the You line.
        let directions = app.buttons["directions"].frame
        XCTAssertGreaterThanOrEqual(directions.height, 43.5)
        XCTAssertLessThanOrEqual(directions.maxY, row.frame.minY + 4.5, "never over a capsule")
        XCTAssertFalse(directions.intersects(app.buttons["clear-leaving-from"].frame), "never over the ×")
        XCTAssertFalse(element(app, "Not walking").exists, "the row replaced `Not walking?`")
        attach(app, "getting-there")
        row.buttons["Drive"].tap()
        XCTAssertTrue(selected(row.buttons["Drive"]), "the choice moves at once")
        XCTAssertFalse(row.buttons["Walk"].isSelected)
        app.swipeUp()
        expect(app, "drive from here")
        XCTAssertFalse(element(app, "walk from here").exists, "the walk is gone from the footnote")
        attach(app, "getting-there-drive")
        app.swipeDown()
        // Tapping the chosen one changes nothing.
        row.buttons["Drive"].tap()
        XCTAssertTrue(row.buttons["Drive"].isSelected)
        app.buttons["Settings"].firstMatch.tap()
        let form = app.collectionViews.firstMatch.descendants(matching: .any)
        let drive = scrollTo(app, form.matching(NSPredicate(format: "label == 'Drive'")).firstMatch)
        XCTAssertTrue(drive.isSelected, "Settings shows the row's choice")
        // Remembered per terminal: Settings names the terminal the choice is for.
        let whose = scrollTo(app, app.descendants(matching: .any)["timing-getting-there-from"])
        XCTAssertEqual(whose.label, "From San Francisco Ferry Building", "the choice is FROM's")
        attach(app, "getting-there-settings")
    }

    /// The way of getting there is remembered per terminal: Drive at San Francisco leaves Alameda Seaplane on the
    /// default Walk, and the way back keeps each terminal's own.
    func testGettingThereRowIsPerTerminal() throws {
        let app = launch(now: "2026-12-07T16:48:00-08:00", ["-WBFixedLocation", Self.demoLocation])
        let row = modes(app)
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        row.buttons["Drive"].tap()
        XCTAssertTrue(selected(row.buttons["Drive"]), "Drive at San Francisco")
        app.buttons["Switch direction"].tap()
        expect(app, "From Alameda Seaplane")
        XCTAssertTrue(selected(row.buttons["Walk"]), "Seaplane keeps the default Walk")
        app.buttons["Switch direction"].tap()
        expect(app, "From San Francisco Ferry Building")
        XCTAssertTrue(selected(row.buttons["Drive"]), "San Francisco's own Drive is remembered")
    }

    /// `Custom time` has no estimate, so the first tap asks `Time to
    /// …`: at a terminal with the rider's own minutes (the demo's 15 to San
    /// Francisco) with 15 marked, and again on the next tap; at one without
    /// (Oakland, opened as a link) with the default marked, and `20 min` is
    /// the answer's time.
    func testGettingThereRowBusAsksTheTime() throws {
        let app = launch(now: "2026-12-07T16:48:00-08:00", ["-WBFixedLocation", Self.demoLocation])
        let row = modes(app)
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        row.buttons["Custom time"].tap()
        expect(app, "Time to San Francisco Ferry Building")
        XCTAssertTrue(app.buttons["15 min"].isSelected, "the first tap asks, the rider's own minutes marked")
        app.buttons["15 min"].tap()
        XCTAssertTrue(selected(row.buttons["Custom time"]))
        expect(app, "15 minutes to the terminal")
        row.buttons["Custom time"].tap()
        expect(app, "Time to San Francisco Ferry Building")
        XCTAssertTrue(app.buttons["15 min"].isSelected, "the rider's own minutes are marked")
        XCTAssertFalse(app.buttons["20 min"].isSelected)
        attach(app, "getting-there-bus-again")
        app.buttons["20 min"].tap()
        expect(app, "20 minutes to the terminal")
        app.terminate()

        let oakland = launch(
            now: "2026-12-07T16:48:00-08:00",
            ["-WBFixedLocation", Self.demoLocation, "-WBOpenURL", "whenboat://board?from=oakland&to=sf-ferry-building"])
        let there = modes(oakland)
        XCTAssertTrue(there.waitForExistence(timeout: 10))
        expect(oakland, "Oakland")
        there.buttons["Custom time"].tap()
        expect(oakland, "Time to Oakland")
        XCTAssertTrue(oakland.buttons["10 min"].isSelected, "no time of its own: the default, marked")
        attach(oakland, "getting-there-bus-time")
        oakland.buttons["20 min"].tap()
        XCTAssertTrue(there.buttons["Custom time"].isSelected)
        expect(oakland, "20 minutes to the terminal")
        attach(oakland, "getting-there-bus-20")
    }

    /// A terminal the rider reaches their own way (a migrated bike or bus
    /// leg, `-WBOwnTime`): the row shows `Custom time`, as the journey
    /// line does, and Walk asks for the estimate there (it clears the own time).
    func testGettingThereRowAtAnOwnTimeTerminal() throws {
        let app = launch(
            now: "2026-12-07T16:48:00-08:00", ["-WBFixedLocation", Self.demoLocation, "-WBOwnTime", "sf-ferry-building"])
        let row = modes(app)
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        XCTAssertTrue(row.buttons["Custom time"].isSelected, "the engine's other way there")
        expect(app, "15 minutes to the terminal")
        row.buttons["Walk"].tap()
        XCTAssertTrue(selected(row.buttons["Walk"]))
        expect(app, "39 minutes' walk")
    }

    /// The row speaks the app's language, as Settings beside it does: the
    /// group's name from the app's catalog, the segments the engine's labels
    /// in that language, and the `Time to {FROM}` choice translated, asked
    /// from the Bus segment (docs/localization.md).
    func testGettingThereRowSpeaksTheAppsLanguage() throws {
        let cases: [(lang: String, locale: String, labels: [String], timeTo: String, minutes: String)] = [
            ("es", "es_US", ["A pie", "En bici", "En auto", "Tiempo personalizado"], "Tiempo hasta", "20 min"),
            ("zh-Hant", "zh_TW", ["步行", "騎車", "開車", "自訂時間"], "到 San Francisco Ferry Building", "20 分鐘"),
        ]
        for c in cases {
            let app = XCUIApplication()
            app.launchArguments = [
                "-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBClock", "h12",
                "-WBFixedLocation", Self.demoLocation, "-AppleLanguages", "(\(c.lang))", "-AppleLocale", c.locale,
            ]
            app.launch()
            let row = modes(app)
            XCTAssertTrue(row.waitForExistence(timeout: 10))
            XCTAssertEqual(row.buttons.allElementsBoundByIndex.map(\.label), c.labels, c.lang)
            attach(app, "getting-there-\(c.lang)")
            let bus = row.buttons[c.labels[3]]
            bus.tap()
            expect(app, c.timeTo)
            attach(app, "getting-there-bus-\(c.lang)")
            app.buttons[c.minutes].tap()
            XCTAssertFalse(app.buttons[c.minutes].waitForExistence(timeout: 2), "the choice closes")
            XCTAssertTrue(selected(bus), c.lang)
            app.terminate()
        }
    }

    /// At the largest text the row moves with the route below the answer panel,
    /// whole: four segments inside the screen, none clipped; its time choice
    /// scrolls to every minute.
    func testGettingThereRowAtTheLargestText() throws {
        let app = launch(
            now: "2026-12-07T16:48:00-08:00",
            ["-WBFixedLocation", Self.demoLocation, "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
        let row = modes(app)
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        let panel = expect(app, "Leave here in 33 minutes")
        // Scroll the answer's column until the row is whole: a segment partly past the edge is
        // already hittable, and on iPad the timetable's column scrolls by itself.
        let window = app.windows.firstMatch
        // Clear of the floating tab bar too, which covers what is under it.
        for _ in 0..<8 where !(window.frame.contains(row.frame) && row.frame.maxY < window.frame.maxY - 100) {
            window.coordinate(withNormalizedOffset: CGVector(dx: 0.25, dy: 0.7))
                .press(forDuration: 0.05, thenDragTo: window.coordinate(withNormalizedOffset: CGVector(dx: 0.25, dy: 0.4)))
        }
        XCTAssertLessThan(row.frame.minY, app.buttons["route-from"].frame.minY, "above FROM")
        XCTAssertGreaterThan(row.frame.minY, panel.frame.minY, "the answer first")
        let screen = app.windows.firstMatch.frame
        for b in row.buttons.allElementsBoundByIndex {
            XCTAssertTrue(b.isHittable, "\(b.label) can be tapped")
            XCTAssertTrue(screen.contains(b.frame), "\(b.label) is whole on screen")
        }
        attach(app, "getting-there-ax5")
        // The time choice at this size: the title and every minute reachable.
        let bus = row.buttons["Custom time"]
        bus.tap()
        expect(app, "Time to San Francisco Ferry Building")
        attach(app, "getting-there-bus-ax5")
        // Where the choice doesn't fit, it scrolls (iPhone); where it fits, there is no scroll view (iPad).
        let list = app.scrollViews.containing(NSPredicate(format: "label == '60 min'")).firstMatch
        for minutes in [5, 10, 15, 20, 30, 45, 60] {
            let choice = app.buttons["\(minutes) min"]
            XCTAssertTrue(choice.waitForExistence(timeout: 5), "\(minutes) min is offered")
            // A drag, as a finger does it: `swipeUp` finds no visible frame for a popover's scroll view.
            for _ in 0..<8 where list.exists && !(choice.isHittable && list.frame.contains(choice.frame)) {
                let up = choice.frame.midY > list.frame.midY
                list.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: up ? 0.8 : 0.3))
                    .press(forDuration: 0.05, thenDragTo: list.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: up ? 0.3 : 0.8)))
            }
            XCTAssertTrue(choice.isHittable, "\(minutes) min can be tapped")
            XCTAssertTrue((list.exists ? list.frame : screen).contains(choice.frame), "\(minutes) min is whole on screen")
        }
        app.buttons["60 min"].tap()
        expect(app, "60 minutes to the terminal")
    }

    /// The journey line (commute-model.md "The journey line"): drawn above
    /// FROM and hidden from VoiceOver, which hears it on FROM as the engine's
    /// `spokenFrom`, from the fix the leave time used. Far away: the
    /// distance with no leg. (XCUITest's tree still lists the hidden drawn
    /// line, so only FROM's label is checked.)
    func testJourneyLineIsHeardOnFrom() throws {
        let app = launch(now: "2026-12-07T16:48:00-08:00", ["-WBFixedLocation", Self.demoLocation])
        let from = app.buttons["route-from"]
        XCTAssertTrue(from.waitForExistence(timeout: 10))
        expect(app, "From San Francisco Ferry Building, 1.1 miles away in a straight line, 39 minutes' walk")
        attach(app, "journey-line")
        app.terminate()
        let far = launch(now: "2026-12-07T16:48:00-08:00", ["-WBFixedLocation", Self.farAway])
        XCTAssertTrue(far.buttons["route-from"].waitForExistence(timeout: 10))
        expect(far, "From San Francisco Ferry Building, 42 miles away in a straight line")
        XCTAssertTrue(far.buttons["route-from"].label.hasSuffix("42 miles away in a straight line"), "no leg far away")
        attach(far, "journey-far-away")
    }

    /// At the largest text the route follows the answer panel: the line and
    /// the dots after TO, scrolled into view.
    func testJourneyLineAtTheLargestText() throws {
        let app = launch(
            now: "2026-12-07T16:48:00-08:00",
            ["-WBFixedLocation", Self.demoLocation, "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
        let from = app.buttons["route-from"]
        XCTAssertTrue(from.waitForExistence(timeout: 10))
        for _ in 0..<6 where !app.buttons["route-to"].isHittable { app.swipeUp() }
        expect(app, "1.1 miles away in a straight line, 39 minutes' walk")
        attach(app, "journey-largest")
    }

    /// iOS denied location: the switch reads off (it shows the wish and the
    /// grant together) and Settings says why, with `Open Settings`; the main
    /// screen keeps the typed time's answer.
    func testDeniedShowsTheStatusRowOnly() throws {
        let app = launch(now: "2026-12-07T16:48:00-08:00", ["-WBFixedLocation", "denied"])
        expect(app, "Leave here in 12 minutes. Leave by 5:00 PM for the 5:20 PM ferry")
        XCTAssertFalse(element(app, "from here").exists, "no nag, no estimate")
        XCTAssertFalse(element(app, "Location").exists)
        app.buttons["Settings"].firstMatch.tap()
        let toggle = scrollTo(app, app.switches["Use my location"])
        XCTAssertEqual(toggle.value as? String, "0", "nothing is estimated while iOS refuses")
        expect(app, "Location is off for WhenBoat")
        XCTAssertTrue(app.buttons["Open Settings"].exists)
        attach(app, "location-denied")
        // The picker's `Closest to me` opens the same place as `Open Settings`: iOS won't ask again.
        app.buttons["Next boat"].firstMatch.tap()
        // On the name: the directions button sits near the row's middle.
        app.buttons["route-from"].coordinate(withNormalizedOffset: CGVector(dx: 0.1, dy: 0.6)).tap()
        let closest = app.buttons["pick-closest"]
        XCTAssertTrue(closest.waitForExistence(timeout: 5))
        closest.tap()
        let settings = XCUIApplication(bundleIdentifier: "com.apple.Preferences")
        XCTAssertTrue(settings.wait(for: .runningForeground, timeout: 10), "the Settings app opens")
        app.activate()
    }

    /// Location refused and no time set (docs/design/mode-picker.md "With
    /// location off"): the answer counts to the boat, `Where you are now` and
    /// On my way say what they need, `Open Settings` opens the Settings app,
    /// and the rider's own minutes bring the leave time back.
    func testLocationOffInvitesAndKeepsCustomTime() throws {
        let app = launch(now: "2026-12-07T16:48:00-08:00", ["-WBFixedLocation", "denied", "-WBNoTypedTime", "YES"])
        expect(app, "Departs in 32 minutes")
        XCTAssertFalse(element(app, "Leave here").exists, "no leave time without a time to the terminal")
        attach(app, "location-off")

        app.buttons["set-leaving-from"].tap()
        let here = app.buttons["ends-here"]
        XCTAssertTrue(here.waitForExistence(timeout: 5))
        XCTAssertTrue(here.label.contains("Turns on location"))
        here.tap()
        let title = app.staticTexts["location-sheet-title"]
        XCTAssertTrue(title.waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["location-open-settings"].exists)
        attach(app, "location-sheet")
        app.buttons["Not now"].tap()
        XCTAssertTrue(title.waitForNonExistence(timeout: 5))

        let onMyWay = app.buttons["clock-on-my-way"]
        XCTAssertTrue(onMyWay.waitForExistence(timeout: 5), "On my way stays in view")
        XCTAssertEqual(onMyWay.value as? String, "Needs your location")
        onMyWay.tap()
        XCTAssertTrue(title.waitForExistence(timeout: 5))
        attach(app, "location-sheet-on-my-way")
        app.buttons["location-custom-time"].tap()
        let ownTime = app.segmentedControls["ends-way"].buttons["Custom time"]
        XCTAssertTrue(ownTime.waitForExistence(timeout: 5), "the sheet's Set a custom time opens Leaving from")
        ownTime.tap()
        let twenty = app.buttons["minutes-20"]
        XCTAssertTrue(twenty.waitForExistence(timeout: 5), "Custom time asks for the minutes")
        attach(app, "location-custom-time")
        twenty.tap()
        app.buttons["Done"].tap()
        expect(app, "Leave here in 7 minutes")
        XCTAssertTrue(app.buttons["leaving-from"].label.contains("Your own time"))
        attach(app, "location-off-custom-time")

        onMyWay.tap()
        XCTAssertTrue(title.waitForExistence(timeout: 5))
        app.buttons["location-open-settings"].tap()
        let settings = XCUIApplication(bundleIdentifier: "com.apple.Preferences")
        XCTAssertTrue(settings.wait(for: .runningForeground, timeout: 10), "the Settings app opens")
        app.activate()
    }

    /// CoreLocation for real (not demo mode), on the bundled timetable at
    /// Mon 4:30 PM, a first launch: the first-run ask's `Use my location`
    /// raises When In Use, Allow While Using App, then a fix from the
    /// simulator's location. The answer leaves from here on the travel table
    /// the app ships, or on the one in `WB_TRAVEL_TABLE` (a folder with
    /// `sfbay-travel.deflate` and its sidecar, `-WBTravelTable`).
    /// Written for the first-run ask, the way in since the commute model.
    /// Not run since that rewrite (docs/testing.md).
    func testRealLocation() throws {
        let env = ProcessInfo.processInfo.environment
        guard env["WB_REAL_LOCATION"] == "1" else { throw XCTSkip("location-acceptance.sh sets WB_REAL_LOCATION=1") }
        let app = XCUIApplication()
        app.launchArguments = ["-WBFixedNow", "2026-12-07T16:30:00-08:00", "-WBClock", "h12"]
        if let table = env["WB_TRAVEL_TABLE"], !table.isEmpty { app.launchArguments += ["-WBTravelTable", table] }
        app.launch()
        let ask = app.buttons["setup-use-location"]
        XCTAssertTrue(ask.waitForExistence(timeout: 15), "the first-run ask")
        attach(app, "location-real-ask")
        ask.tap()
        let prompt = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.firstMatch
        XCTAssertTrue(prompt.waitForExistence(timeout: 15), "the ask raises When In Use")
        attach(XCUIApplication(bundleIdentifier: "com.apple.springboard"), "location-real-prompt")
        let allow = ["Allow While Using App", "Allow While Using the App"].map { prompt.buttons[$0] }.first { $0.exists }
        XCTAssertNotNil(allow, "When In Use only: \(prompt.buttons.allElementsBoundByIndex.map(\.label))")
        XCTAssertFalse(prompt.buttons["Allow Always"].exists, "never Always")
        allow?.tap()
        XCTAssertTrue(app.buttons["Remind me to leave"].waitForExistence(timeout: 60), "the main screen after the fix")
        attach(app, "location-real-main")
        app.swipeUp()
        expect(app, "from here", timeout: 20)
        attach(app, "location-real-footnote")
    }

    // MARK: Helpers

    @discardableResult
    private func expect(_ app: XCUIApplication, _ text: String, timeout: TimeInterval = 10) -> XCUIElement {
        let el = element(app, text)
        if !el.waitForExistence(timeout: timeout) {
            attach(app, "missing")
            let tree = XCTAttachment(string: app.debugDescription)
            tree.lifetime = .keepAlways
            add(tree)
            XCTFail("missing: \(text)")
        }
        return el
    }

    /// The mode row, heard as one segmented `Getting there` control.
    private func modes(_ app: XCUIApplication) -> XCUIElement { app.segmentedControls["getting-there"] }

    /// Waits for a segment to read as chosen.
    private func selected(_ el: XCUIElement) -> Bool {
        let done = XCTNSPredicateExpectation(predicate: NSPredicate(format: "isSelected == true"), object: el)
        return XCTWaiter.wait(for: [done], timeout: 5) == .completed
    }

    private func element(_ app: XCUIApplication, _ text: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    /// Scrolls the Settings form until `el` can be tapped.
    @discardableResult
    private func scrollTo(_ app: XCUIApplication, _ el: XCUIElement) -> XCUIElement {
        for _ in 0..<10 where !(el.exists && el.isHittable) { app.swipeUp() }
        XCTAssertTrue(el.exists && el.isHittable, "scrolled to \(el)")
        return el
    }

    private func attach(_ app: XCUIApplication, _ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
