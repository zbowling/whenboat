import Foundation
import SwiftUI
import Testing

@testable import WhenBoatKit
@testable import WhenBoatUI

/// Woodstock by WhenBoat (docs/design/woodstock.md): the fixed pair kept in
/// the shared settings, the synthetic water shuttle, and the palette roles,
/// which leave WhenBoat exactly as it was.
@Suite("Woodstock")
struct WoodstockTests {
    let pair = FixedPair.waterShuttle

    // MARK: Fixed pair

    @Test func startsTowardsOaklandWithDefaultMinutes() {
        // A fresh install, and Reset: WhenBoat's defaults browse San Francisco.
        let s = pair.shape(UserSettings())
        #expect(s.browsing)
        #expect(s.browseRoute == .init(from: "alameda-bohol-circle", to: "jack-london-water-shuttle"))
        #expect(pair.way(in: s) == .outbound)
        #expect(s.browseAccessMinutes == UserSettings().browseAccessMinutes)
        #expect(pair.shape(s) == s, "idempotent")
    }

    @Test func choosingAWayUsesTheTimeToItsFromDock() {
        var s = pair.setting(minutes: 8, to: pair.a, in: UserSettings())
        s = pair.setting(minutes: 6, to: pair.b, in: s)
        #expect(s.browseAccessMinutes == 8, "Towards Oakland leaves from Alameda Landing")
        let back = pair.choosing(.inbound, in: s)
        #expect(back.browseRoute == .init(from: "jack-london-water-shuttle", to: "alameda-bohol-circle"))
        #expect(back.browseAccessMinutes == 6, "Towards Alameda leaves from Jack London Square")
        #expect(pair.minutes(to: pair.a, in: back) == 8, "the other dock keeps its time")
        #expect(pair.choosing(.outbound, in: back).browseAccessMinutes == 8)
    }

    /// A tapped alert shows Towards Alameda while Towards Oakland is
    /// remembered: the answer uses the 20 minutes to Jack London Square, never
    /// the 8 to Alameda Landing (the 5:37, leave by 5:15; not the 5:15, leave
    /// by 5:05).
    @Test func showingTheOtherWayForAMomentUsesItsOwnDock() throws {
        var s = UserSettings()
        s.terminals = [pair.a: TerminalTime(typedMinutes: 8), pair.b: TerminalTime(typedMinutes: 20)]
        s.bufferMinutes = 2
        s.clock = .h12
        s = pair.choosing(.outbound, in: s)
        let store = SnapshotStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-ws-\(UUID().uuidString)"))
        let now = DemoData.waterShuttleInstant
        DemoData.install(into: store, now: now, network: .waterShuttle)
        for (way, minutes) in [(FixedPair.Way.outbound, 8), (.inbound, 20)] {
            // As the app's main screen (`AppModel.tripState`): the shown way's FROM dock and the usual time to it.
            let route = pair.route(way)
            let usual = s.usualTime(terminal: route.from, locationOn: false, catalog: store.terminals)
            let state = try #require(
                ClockState.make(
                    settings: s, store: store, now: now, deviceTimeZone: DemoData.zone,
                    leg: TripLeg(at: now, from: route.from, to: route.to, minutes: usual.minutes, mode: usual.mode), usual: usual,
                    accessTo: .dock))
            #expect(state.from.id == route.from)
            #expect(state.plan.accessMinutes == minutes)
            let p = try #require(state.answer.primary)
            #expect(p.leaveBy == p.departure.addingTimeInterval(-Double(minutes + 2) * 60), "the time to its own dock + 2 min")
        }
        #expect(pair.way(in: s) == .outbound, "the saved settings keep the remembered way")
    }

    /// The reminder's words name the docks as the sheet's From and To rows do
    /// (`Alameda Landing → Jack London Square`, never `Alameda Bohol Circle →
    /// Jack London Water Shuttle`). Planned on the board `named` with the dock labels, the card
    /// and the notification say the labels; ids and official names stay the
    /// data's, and no labels (WhenBoat) leave the board as built.
    @Test func theReminderWordsNameTheDocks() throws {
        let store = SnapshotStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-ws-\(UUID().uuidString)"))
        let now = DemoData.waterShuttleInstant
        DemoData.install(into: store, now: now, network: .waterShuttle)
        let today = WBTime.localDate(now, DemoData.zone)
        let board = try #require(store.board(from: pair.a, to: pair.b, windowStart: today, days: 1, now: now))
        let labels = [pair.a: "Alameda Landing", pair.b: "Jack London Square"]
        let named = board.named(labels)
        #expect(named.from.id == board.from.id && named.to.id == board.to.id)
        #expect(named.from.name == board.from.name && named.to.name == board.to.name, "the official names stay")
        #expect(board.named([:]) == board)
        let sailing = try #require(board.sailings.first { WBTime.parse($0.scheduledDeparture)! > now.addingTimeInterval(15 * 60) })
        let plan = ReminderPlanner.plan(
            board: named, sailingId: sailing.id, now: now, accessMinutes: 8, marginMinutes: 2, sound: .horn, style: .h12)
        #expect(plan.text.summary?.hasPrefix("Alameda Landing → Jack London Square · ") == true, "\(plan.text.summary ?? "")")
        #expect(plan.text.body?.hasSuffix(" from Alameda Landing to Jack London Square.") == true, "\(plan.text.body ?? "")")
        #expect(
            plan.key
                == ReminderPlanner.plan(
                    board: board, sailingId: sailing.id, now: now, accessMinutes: 8, marginMinutes: 2, sound: .horn, style: .h12
                ).key)
    }

    /// An alert the OS hands to the app is judged with the dock labels
    /// (`ReminderPlanner.deliver(_:following:named:…)`), as the app's
    /// `ReminderScheduler.deliver` calls it: the body names the docks as the
    /// armed alert did. Without the pair's board there is no body, and the alert
    /// keeps the words it was armed with. The saved reminder keeps the data's names, a
    /// rekey never carries a label, and no labels (WhenBoat) give the data's
    /// names as before.
    @Test func aDeliveredAlertNamesTheDocksWithOrWithoutABoard() throws {
        let store = SnapshotStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-ws-\(UUID().uuidString)"))
        let now = DemoData.waterShuttleInstant
        DemoData.install(into: store, now: now, network: .waterShuttle)
        let today = WBTime.localDate(now, DemoData.zone)
        let board = try #require(store.board(from: pair.a, to: pair.b, windowStart: today, days: 1, now: now))
        let labels = [pair.a: "Alameda Landing", pair.b: "Jack London Square"]
        let sailing = try #require(board.sailings.first { WBTime.parse($0.scheduledDeparture)! > now.addingTimeInterval(15 * 60) })
        let plan = ReminderPlanner.plan(
            board: board.named(labels), sailingId: sailing.id, now: now, accessMinutes: 8, marginMinutes: 2, sound: .horn, style: .h12)
        let fireAt = try #require(plan.fireAt)
        // Saved as `ReminderScheduler.arm` keeps it: the board as built, the planned words.
        let saved = ArmedReminder(
            key: plan.key, region: board.region, sailingId: sailing.id, serviceDate: sailing.serviceDate, tripId: sailing.tripId,
            from: board.from, to: board.to, scheduledDeparture: try #require(WBTime.parse(sailing.scheduledDeparture)), fireAt: fireAt,
            accessMinutes: 8, marginMinutes: 2, sound: .horn, timeZone: board.timeZone, title: plan.text.title, body: plan.text.body,
            leadMinutes: plan.leadMinutes)
        #expect(saved.named(labels).from.id == saved.from.id && saved.named(labels).key == saved.key)
        #expect(saved.named([:]) == saved)
        #expect(plan.text.body?.hasSuffix(" from Alameda Landing to Jack London Square.") == true, "\(plan.text.body ?? "")")
        for (when, b) in [("with the board", Optional(board)), ("without a board", nil)] {
            let out = ReminderPlanner.deliver(saved, following: store.terminals, named: labels, now: fireAt, style: .h12) { _, _ in b }
            #expect(out.action == .show, "\(when)")
            #expect(out.text.title == plan.text.title, "\(when): as when it was armed")
            #expect(out.text.body == (b == nil ? nil : plan.text.body), "\(when)")
            #expect(out.rekey == nil)
        }
        let plain = ReminderPlanner.deliver(saved, following: store.terminals, now: fireAt, style: .h12) { _, _ in board }
        #expect(plain.text.body?.contains("Alameda Landing") == false, "no labels, the data's names")
        // Reconcile's own words (an alert sounded now) name the docks too.
        let late = fireAt.addingTimeInterval(60)
        let early = ArmedReminder(
            key: saved.key, region: saved.region, sailingId: saved.sailingId, serviceDate: saved.serviceDate, tripId: saved.tripId,
            from: saved.from, to: saved.to, scheduledDeparture: saved.scheduledDeparture, fireAt: late.addingTimeInterval(60),
            accessMinutes: 8, marginMinutes: 2, sound: .horn, timeZone: saved.timeZone, leadMinutes: plan.leadMinutes)
        let now2 = ReminderPlanner.reconcile(early, following: store.terminals, named: labels, now: late, style: .h12) { _, _ in board }
        #expect(now2.action == .fireNow)
        #expect(now2.text.body?.hasSuffix(" from Alameda Landing to Jack London Square.") == true, "\(now2.text.body ?? "")")
    }

    /// Every place the apps plan, reconcile or deliver a reminder plans its
    /// words on the board `named` as the app shows it (or passes the labels,
    /// `named:`), and Woodstock's names are its dock labels
    /// (`AppConfig.terminalLabels`).
    @Test func everyReminderIsPlannedOnTheNamedBoard() throws {
        let files = ["Shared", "WhenBoat", "Woodstock"].flatMap { HereSourceChecks.swiftFiles(under: $0) }
        var calls = 0
        for rel in files {
            let text = HereSourceChecks.code(try HereSourceChecks.read(rel))
            for call in ["ReminderPlanner.plan(", "ReminderPlanner.reconcile(", "ReminderPlanner.deliver("] {
                var rest = text[...]
                while let r = rest.range(of: call) {
                    let window = rest[r.lowerBound...].prefix(420)
                    let naming = call == "ReminderPlanner.plan(" ? ".named(" : "named: labels"
                    #expect(window.contains(naming), "\(rel): \(call) plans on the board as named on screen")
                    calls += 1
                    rest = rest[r.upperBound...]
                }
            }
        }
        #expect(calls >= 5, "the sheet, arming, the intent, reconcile and delivery")
        let config = try HereSourceChecks.read("Shared/App/AppConfig.swift")
        #expect(config.contains("#if WOODSTOCK\n        Woodstock.dockLabels\n        #else\n        [:]"))
    }

    /// About's `Verified through`: the last date of the operator that runs the
    /// docks, never another's or the whole timetable's. A timetable that names
    /// no operators has one date for all.
    @Test func aboutGivesTheShuttlesOwnLastDate() {
        let dock = { (id: String) in
            Terminal(
                id: id, name: id, shortName: id, operator: "shuttle", operators: nil, url: nil, wheelchairBoarding: nil, destinations: [])
        }
        let docks = TerminalCatalog(
            apiVersion: 1, region: "sfbay", scheduleVersion: "v", terminals: [dock(pair.a), dock(pair.b)], retired: [])
        let runs = { (id: String, end: String) in
            ScheduleOperator(id: id, name: id, coverage: Coverage(start: "2026-12-01", end: end), carriedForwardFrom: nil, realtime: false)
        }
        var schedule = Manifest.Schedule(
            version: "v", synthetic: false, coverage: Coverage(start: "2026-12-01", end: "2027-03-01"), publishedAt: nil,
            source: .init(id: "s", name: "s", feedVersion: nil, url: nil),
            operators: [runs("another", "2027-01-11"), runs("shuttle", "2027-02-01"), runs("a-third", "2027-03-01")])
        #expect(pair.lastDate(in: schedule, catalog: docks) == "2027-01-31")
        schedule.operators = nil
        #expect(pair.lastDate(in: schedule, catalog: docks) == "2027-02-28")
        schedule.coverage = nil
        #expect(pair.lastDate(in: schedule, catalog: docks) == nil)
    }

    /// Settings → About has the same items in the same order in both apps
    /// (docs/design/components.md "About"), with a line of its own when there
    /// is no timetable, and both catalogs have their words in every language.
    @Test func bothAboutsShowTheSameItemsInTheSameOrder() throws {
        let independent = [
            "WhenBoat/Views/SettingsView.swift": "WhenBoat is independent",
            "Woodstock/Views/WoodstockSettingsView.swift": "Not affiliated with San Francisco Bay Ferry.",
        ]
        for (rel, line) in independent {
            let text = HereSourceChecks.code(try HereSourceChecks.read(rel))
            var rest = text[...]
            for item in [
                "value: model.config.appVersion)", "VerifiedThroughRow(date: ", "TimetableVersionRows(schedule: m.schedule)",
                "NoTimetableRows()",
                line, #"Link("Terms""#, #"Link("Licenses & data sources""#, #"Link("Support""#, #"Text("About")"#,
            ] {
                let found = try #require(rest.range(of: item), "\(item) comes next in \(rel)")
                rest = rest[found.upperBound...]
            }
        }
        // `What it can do` follows the name and version. Woodstock has no clips.
        let about = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/Views/SettingsView.swift"))
        let version = try #require(about.range(of: "WBValueRow(model.config.appName, value: model.config.appVersion)\n")).upperBound
        let next = about[version...].prefix { $0 != "\n" }
        #expect(next.contains(#"SettingsPageLink(title: L10n.tr(model.lang, "welcome.clips.title")"#), "\(next)")
        #expect(!HereSourceChecks.code(try HereSourceChecks.read("Woodstock/Views/WoodstockSettingsView.swift")).contains("ClipsPage"))
        let rows = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/Views/TimetableVersionRows.swift"))
        #expect(
            rows.contains(
                """
                        WBValueRow(String(localized: "Timetable version"), value: schedule.version)
                        DaysSavedRow()
                        if !schedule.synthetic { UpdateNowRow() }
                """))
        for app in ["WhenBoat", "Woodstock"] {
            let data = Data(try HereSourceChecks.read("\(app)/Resources/Localizable.xcstrings").utf8)
            let catalog = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])
            let strings = try #require(catalog["strings"] as? [String: [String: Any]])
            for key in [
                "Verified through", "Timetable version", "Update now", "Updating…", "Updated %@, %@", "Today",
                "Couldn't update. The saved timetable still works.", "%lld days saved offline (%@ – %@)", "No timetable downloaded yet.",
            ] {
                let said = try #require(strings[key]?["localizations"] as? [String: Any], "\(key) in \(app)")
                for lang in ["es", "fil", "tl", "vi", "zh-Hans", "zh-Hant"] { #expect(said[lang] != nil, "\(key) in \(app), \(lang)") }
            }
        }
    }

    /// The days saved on the device: the range's end isn't one of them.
    @Test func theDaysSavedAreCountedToTheLastOneHeld() throws {
        let nine = try #require(Coverage(start: "2026-12-06", end: "2026-12-15").saved(lang: "en"))
        #expect(nine == (9, "Sun Dec 6", "Mon Dec 14"))
        let one = try #require(Coverage(start: "2026-12-31", end: "2027-01-01").saved(lang: "en"))
        #expect(one == (1, "Thu Dec 31", "Thu Dec 31"))
        #expect(Coverage(start: "2026-12-06", end: "2026-12-06").saved(lang: "en") == nil)
    }

    @Test func keepsAnyOtherRouteOnThePair() {
        var s = UserSettings()
        s.browseRoute = .init(from: "sf-ferry-building", to: "oakland")
        let shaped = pair.shape(s)
        #expect(pair.way(in: shaped) == .outbound)
        #expect(pair.way(from: "sf-ferry-building", to: "oakland") == nil)
        #expect(FixedPair.Way.outbound.reversed == .inbound)
    }

    /// A timetable without the shuttle's docks (a suspension retires them, or
    /// a feed renumbers them): `make` falls back to the catalog's first route
    /// with Alameda Landing's minutes, which Woodstock's app and widget must
    /// never show under `Towards Oakland`, nor arm an alert for. With `only:`
    /// (what both call) there is no answer, so they show their empty state.
    /// WhenBoat (`only: nil`) keeps the fallback.
    @Test func neverAnotherRouteWhenTheTimetableLacksTheShuttle() throws {
        let store = SnapshotStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-ws-\(UUID().uuidString)"))
        let now = DemoData.screenshotInstant
        DemoData.install(into: store, now: now, network: .bay)
        #expect(store.terminal(pair.a) == nil && store.terminal(pair.b) == nil)
        let s = pair.setting(minutes: 8, to: pair.a, in: UserSettings())

        let fallback = try #require(ClockState.make(settings: s, store: store, now: now, deviceTimeZone: DemoData.zone))
        #expect(pair.way(from: fallback.from.id, to: fallback.to.id) == nil, "the shared fallback is another route")
        #expect(fallback.plan.accessMinutes == 8, "worked out with Alameda Landing's minutes")
        #expect(fallback.answer.primary != nil)

        #expect(ClockState.make(settings: s, store: store, now: now, deviceTimeZone: DemoData.zone, only: pair) == nil)
        for way in FixedPair.Way.allCases {
            let shown = pair.choosing(way, in: s)
            #expect(
                ClockState.make(
                    settings: shown, store: store, now: now, deviceTimeZone: DemoData.zone, routeOverride: pair.route(way), only: pair)
                    == nil, "a tapped alert for \(way) shows none either")
        }
        // An alert for another route (never armed in Woodstock) shows none, even where that route exists.
        let other = UserSettings.Route(from: "sf-ferry-building", to: "oakland")
        let alert = ClockState.make(settings: s, store: store, now: now, deviceTimeZone: DemoData.zone, routeOverride: other, only: pair)
        #expect(alert == nil)

        let whenBoat = try #require(ClockState.make(settings: s, store: store, now: now, deviceTimeZone: DemoData.zone, only: nil))
        #expect(whenBoat.route == fallback.route, "WhenBoat is unchanged")

        // With the shuttle in the timetable, both ways answer as before.
        let shuttle = DemoData.waterShuttleInstant
        DemoData.install(into: store, now: shuttle, network: .waterShuttle)
        for way in FixedPair.Way.allCases {
            let state = try #require(
                ClockState.make(settings: pair.choosing(way, in: s), store: store, now: shuttle, deviceTimeZone: DemoData.zone, only: pair))
            #expect(pair.way(from: state.from.id, to: state.to.id) == way)
        }
    }

    /// WhenBoat never sets the per-terminal minutes, and nil isn't encoded, so
    /// WhenBoat's stored settings are byte for byte what they were.
    @Test func whenBoatSettingsEncodeAsBefore() throws {
        let json = try #require(String(data: SettingsCodec.encode(UserSettings()), encoding: .utf8))
        #expect(!json.contains("accessMinutesByTerminal"))
        let woodstock = pair.setting(minutes: 8, to: pair.a, in: UserSettings())
        let decoded = SettingsCodec.decode(SettingsCodec.encode(woodstock))
        #expect(decoded.accessMinutesByTerminal == [pair.a: 8])
        #expect(decoded == woodstock)
    }

    // MARK: Synthetic water shuttle

    @Test func demoShuttleHasNoMondayAndAJourneyOfSevenMinutes() throws {
        let monday = DemoData.day("2026-12-07", network: .waterShuttle)
        #expect(monday.status == .noService)
        #expect(monday.trips.isEmpty)
        let tuesday = DemoData.day("2026-12-08", network: .waterShuttle)
        #expect(tuesday.status == .service)
        #expect(tuesday.schedule.synthetic)
        let first = try #require(tuesday.trips.first)
        #expect(first.routeId == "77075")
        #expect(first.stops.map(\.terminal) == [pair.a, pair.b])
        let dep = try #require(first.stops.first?.departure.flatMap(WBTime.parse))
        let arr = try #require(first.stops.last?.arrival.flatMap(WBTime.parse))
        #expect(arr.timeIntervalSince(dep) == 7 * 60)
        // The bay demo is unchanged by the new network.
        #expect(DemoData.day("2026-12-07").trips.count == 33)
        #expect(DemoData.day("2026-12-07") == DemoData.day("2026-12-07", network: .bay))
    }

    @Test func demoShuttleAnswersTheStudysTuesday() throws {
        let store = SnapshotStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-ws-\(UUID().uuidString)"))
        let now = DemoData.waterShuttleInstant
        DemoData.install(into: store, now: now, network: .waterShuttle)
        var s = DemoData.waterShuttleSettings(UserSettings())
        s.clock = .h12
        let state = try #require(ClockState.make(settings: s, store: store, now: now, deviceTimeZone: DemoData.zone))
        #expect(state.from.id == pair.a)
        #expect(state.plan.accessMinutes == 8)
        #expect(state.plan.marginMinutes == 2)
        #expect(state.synthetic)
        #expect(state.answer.text.detail == "Leave by 5:16 · 5:26 ferry")
        #expect(state.answer.text.next == "Next option: leave 5:38")

        let monday = WBTime.parse("2026-12-07T09:12:00-08:00")!
        DemoData.install(into: store, now: monday, network: .waterShuttle)
        let quiet = try #require(ClockState.make(settings: s, store: store, now: monday, deviceTimeZone: DemoData.zone))
        #expect(quiet.answer.text.headline == "No boats today")
    }

    // MARK: Palette

    /// In WhenBoat (no `WBVariant` in the bundle) every role is exactly the
    /// token it replaced, so WhenBoat renders as before.
    @Test func whenBoatRolesAreItsOldTokens() {
        #expect(WBVariant.current == .whenBoat)
        #expect(WB.accent == WB.blue)
        #expect(WB.lead == WB.blue)
        #expect(WB.dot == WB.blue)
        #expect(WB.sea == WB.blue)
        #expect(WB.number == WB.ink)
        #expect(WB.boat == WB.ink)
        #expect(WB.boatEdge == nil)
        #expect(WB.bg == WB.Sky.bg && WB.panel == WB.Sky.panel && WB.ink2 == WB.Sky.ink2 && WB.rule == WB.Sky.rule)
    }

    /// Harbor night's text pairs meet AA in all four sets; `sea` is graphic
    /// only (3:1); the yellow `num` is never on a light ground.
    @Test func harborTextMeetsContrast() {
        typealias Hex = WB.Harbor.Hex
        let sets: [(String, KeyPath<WB.Harbor.Shades, Int?>)] = [
            ("light", \.light), ("dark", \.dark), ("light HC", \.lightHC), ("dark HC", \.darkHC),
        ]
        for (name, k) in sets {
            let bg = Hex.bg[keyPath: k]!, panel = Hex.panel[keyPath: k]!
            for (fg, ground, min) in [
                (Hex.ink, bg, 4.5), (Hex.ink, panel, 4.5), (Hex.ink2, bg, 4.5), (Hex.ink2, panel, 4.5), (Hex.num, panel, 4.5),
                (Hex.sea, bg, 3.0), (Hex.sea, panel, 3.0),
            ] {
                let ratio = Self.contrast(fg[keyPath: k]!, ground)
                #expect(ratio >= min, "\(name): \(String(fg[keyPath: k]!, radix: 16)) on \(String(ground, radix: 16)) is \(ratio)")
            }
        }
        #expect(Hex.num.light == Hex.ink.light && Hex.num.lightHC == Hex.ink.lightHC, "the light number is ink, never yellow")
        #expect(Hex.edge.dark == nil && Hex.edge.darkHC == nil && Hex.edge.light == Hex.ink.light)
    }

    static func contrast(_ a: Int, _ b: Int) -> Double {
        func luminance(_ hex: Int) -> Double {
            let c = [(hex >> 16) & 0xFF, (hex >> 8) & 0xFF, hex & 0xFF].map { v -> Double in
                let s = Double(v) / 255
                return s <= 0.03928 ? s / 12.92 : pow((s + 0.055) / 1.055, 2.4)
            }
            return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
        }
        let (l1, l2) = (luminance(a), luminance(b))
        return (max(l1, l2) + 0.05) / (min(l1, l2) + 0.05)
    }
}
