import Foundation
import Testing

@testable import WhenBoatKit

// service/fixtures/pace/cases.json `usualLine`, `rowTravel` and `refixAt`,
// and migration/cases.json (fixture plan H): the rules the three platforms
// share so their answers, rows and fixes can't drift.

@Suite("Commute rules: the line, each row's travel, the next fix")
struct CommuteRulesFixtureTests {
    static func group(_ name: String) -> Any? { PaceFixtureTests.group(name) }

    @Test(arguments: Fixtures.ids(group("usualLine")))
    func usualLine(_ id: String) {
        let c = Fixtures.find(Self.group("usualLine"), id)
        let u = c["usual"] as! [String: Any]
        let t = c["terminal"] as? [String: Any]
        let usual = UsualTime(
            minutes: 10, source: UsualTime.Source(rawValue: u["source"] as! String)!,
            mode: (u["mode"] as? String).flatMap(TravelMode.init(rawValue:)))
        let got = Pace.usualTakesLine(
            usual: usual, gettingThere: c["gettingThere"] as! String, ownTime: t?["ownTime"] as? Bool ?? false,
            drove: t?["drove"] as? Bool ?? false, terminalGettingThere: t?["gettingThere"] as? String)
        #expect(got == c["expect"] as! Bool)
    }

    @Test(arguments: Fixtures.ids(group("rowTravel")))
    func rowTravel(_ id: String) throws {
        let c = Fixtures.find(Self.group("rowTravel"), id)
        let got = Pace.rowTravel(
            today: c["today"] as! Bool, basis: c["basis"] as! Int, usual: c["T"] as! Int,
            source: Pace.BasisSource(rawValue: c["source"] as! String)!,
            bandMode: (c["bandMode"] as? String).flatMap(TravelMode.init(rawValue:)), usualDrives: c["usualDrives"] as! Bool,
            effectiveDeparture: try #require(Fixtures.date(c["effectiveDeparture"])), now: try #require(Fixtures.date(c["now"])))
        let e = c["expect"] as! [String: Any]
        #expect(got == Pace.RowTravel(minutes: e["minutes"] as! Int, drives: e["drives"] as! Bool))
    }

    @Test(arguments: Fixtures.ids(group("refixAt")))
    func refixAt(_ id: String) {
        let c = Fixtures.find(Self.group("refixAt"), id)
        func band(_ any: Any?) -> Pace.RefixBand? {
            (any as? [String: Any]).map { Pace.RefixBand(observedAt: Fixtures.date($0["observedAt"])!, hiMinutes: $0["hiMinutes"] as! Int) }
        }
        let got = Pace.refixAt(
            setting: c["setting"] as! String, walkBand: band(c["walkBand"]), driveBand: band(c["driveBand"]),
            bikeBand: band(c["bikeBand"]), gateFixAt: Fixtures.date(c["gateFixAt"]), straightAt: Fixtures.date(c["straightAt"]))
        #expect(got == Fixtures.date(c["expect"]))
    }
}

@Suite("Migration from saved commutes (fixture plan H)")
struct MigrationFixtureTests {
    nonisolated(unsafe) static let doc = Fixtures.json("migration/cases.json")
    static var cases: Any? { doc["cases"] }

    static func legacy(_ i: [String: Any]) -> LegacyCommuteSettings {
        func leg(_ from: String, _ any: Any?) -> LegacyCommuteSettings.Leg {
            let l = any as! [String: Any]
            return .init(
                from: from, minutes: l["accessMinutes"] as! Int, marginMinutes: l["marginMinutes"] as! Int,
                mode: AccessMode(rawValue: l["mode"] as! String)!, start: l["start"] as! String, end: l["end"] as! String)
        }
        let commutes = (i["commutes"] as! [[String: Any]]).map { c -> LegacyCommuteSettings.LegacyCommute in
            let home = c["home"] as! String
            let work = c["work"] as! String
            return .init(id: c["id"] as! String, home: home, work: work, morning: leg(home, c["morning"]), evening: leg(work, c["evening"]))
        }
        let browse = i["browse"] as? [String: Any]
        let pair = (browse?["pair"] as? [String: Any]).map { TripPair(from: $0["from"] as! String, to: $0["to"] as! String) }
        return LegacyCommuteSettings(
            commutes: commutes, defaultCommuteId: i["defaultCommuteId"] as? String, browse: pair, browsing: i["browsing"] as! Bool,
            browseMinutes: browse?["accessMinutes"] as? Int ?? 10, browseMarginMinutes: browse?["marginMinutes"] as? Int,
            dockMinutes: i["dockMinutes"] as? [String: Int], headsUp: i["headsUp"] as! Bool, locationOn: i["useLocation"] as! Bool,
            browseMode: TravelMode(rawValue: browse?["mode"] as? String ?? "walk") ?? .walk,
            firstIsDefault: i["firstIsDefault"] as! Bool)
    }

    @Test(arguments: Fixtures.ids(cases))
    func migrates(_ id: String) {
        let c = Fixtures.find(Self.cases, id)
        let got = TripSetup.migrate(Self.legacy(c["input"] as! [String: Any]))
        let e = c["expect"] as! [String: Any]
        let s = e["settings"] as! [String: Any]
        #expect(got.useLocation == s["useLocation"] as! Bool)
        #expect(got.bufferMinutes == s["bufferMinutes"] as! Int, "buffer")
        #expect(got.gettingThere == s["gettingThere"] as! String, "gettingThere")
        #expect(got.gettingThereAsked == s["gettingThereAsked"] as! Bool, "asked")
        let terminals = (s["terminals"] as! [String: [String: Any]]).mapValues {
            TerminalTime(
                typedMinutes: $0["typedMinutes"] as? Int, ownTime: $0["ownTime"] as! Bool, drove: $0["drove"] as! Bool,
                gettingThere: $0["gettingThere"] as? String)
        }
        #expect(got.terminals == terminals, "terminals")
        #expect(got.carriedMinutes == s["carriedMinutes"] as? Int, "carried")
        let seed = (e["seed"] as? [String: Any]).map { TripPair(from: $0["from"] as! String, to: $0["to"] as! String) }
        #expect(got.seed == seed, "seed")
        let entries = (e["seedEntries"] as! [[String: Any]]).map {
            TripSetup.SeedEntry(from: $0["from"] as! String, to: $0["to"] as! String, at: $0["at"] as? Int, picked: $0["picked"] as! Bool)
        }
        #expect(got.pending.entries == entries, "entries")
        #expect(got.pending.setupShown == e["setupShown"] as! Bool)
        #expect(got.pending.notes.contains(TripSetup.headsUpRetired) == e["headsUpNote"] as! Bool)
    }
}

/// The way of getting there, per terminal: what a
/// stored `Walk or drive` becomes, and that no leave-by at a driven terminal
/// moves later (migration/cases.json `gettingThere` and `notLater`).
@Suite("Getting there per terminal: the migration")
struct GettingThereMigrationFixtureTests {
    static func group(_ name: String) -> Any? { (MigrationFixtureTests.doc[name] as! [String: Any])["cases"] }

    static func terminals(_ any: Any?) -> [String: TerminalTime] {
        (any as! [String: [String: Any]]).mapValues {
            TerminalTime(
                typedMinutes: $0["typedMinutes"] as? Int, ownTime: $0["ownTime"] as? Bool ?? false, drove: $0["drove"] as? Bool ?? false,
                gettingThere: $0["gettingThere"] as? String)
        }
    }

    @Test(arguments: Fixtures.ids(group("gettingThere")))
    func migrates(_ id: String) {
        let c = Fixtures.find(Self.group("gettingThere"), id)
        let before = Self.terminals(c["terminals"])
        let got = TripSetup.gettingThereMigration(
            gettingThere: c["gettingThere"] as! String, terminals: before, memory: (c["memory"] as! [Any]).map(Fixtures.tripEntry))
        let e = c["expect"] as! [String: Any]
        #expect(got.gettingThere == e["gettingThere"] as! String)
        #expect(got.terminals.compactMapValues(\.gettingThere) == e["choices"] as! [String: String])
        // Every other field of a terminal is kept.
        for (id, t) in before {
            #expect(got.terminals[id]?.typedMinutes == t.typedMinutes && got.terminals[id]?.ownTime == t.ownTime)
            #expect(got.terminals[id]?.drove == t.drove)
        }
    }

    @Test(arguments: Fixtures.ids(group("notLater")))
    func notLater(_ id: String) throws {
        let c = Fixtures.find(Self.group("notLater"), id)
        let memory = (c["memory"] as! [Any]).map(Fixtures.tripEntry)
        let terminal = c["terminal"] as! String
        let migrated = TripSetup.gettingThereMigration(gettingThere: "auto", terminals: Self.terminals(c["terminals"]), memory: memory)
        var s = UserSettings()
        s.gettingThere = migrated.gettingThere
        s.terminals = migrated.terminals
        let usual = Pace.usualMinutes(
            terminal: terminal, settings: s.usualSettings(locationOn: true), memory: memory, pace: c["pace"] as! String,
            now: try #require(Fixtures.date(c["now"])), timeZone: c["timeZone"] as! String)
        let t = migrated.terminals[terminal]
        let line = Pace.usualTakesLine(
            usual: usual, gettingThere: migrated.gettingThere, ownTime: t?.ownTime ?? false, drove: t?.drove ?? false,
            terminalGettingThere: t?.gettingThere)
        let e = c["expect"] as! [String: Any]
        let u = e["usual"] as! [String: Any]
        #expect(s.gettingThere(from: terminal).rawValue == e["setting"] as! String)
        #expect(usual.minutes == u["minutes"] as! Int && usual.source.rawValue == u["source"] as! String)
        #expect(usual.mode?.rawValue == u["mode"] as? String && usual.pastDate == u["pastDate"] as! Bool)
        #expect(line == e["line"] as! Bool)
        let before = c["before"] as! [String: Any]
        #expect(usual.minutes >= before["minutes"] as! Int, "never later")
        if before["line"] as! Bool { #expect(line, "the line stays") }
    }
}
