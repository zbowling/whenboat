import Foundation
import Testing

@testable import WhenBoatKit

// The commute model's wiring on Apple (docs/domain/commute-model.md sections
// 7 and 8): the stored shape and its migration from every shape an earlier
// build stored, the two device-only files, the decision the widgets and the
// watch follow, the trip a surface shows, and the answer with the usual time,
// the buffer and the pace. The rules themselves are pinned by the shared
// fixtures (`TripFixtureTests`, `PaceFixtureTests`, `NearFixtureTests`); the
// migration and the decision have no fixture yet, so these follow the spec by
// hand.

enum TripWiring {
    static let zone = DemoData.zone
    static let home = DemoData.commute.home
    static let work = DemoData.commute.work
    static let morning = WBTime.parse("2026-12-07T08:05:00-08:00")!
    static let evening = WBTime.parse("2026-12-07T16:48:00-08:00")!

    static func store(_ network: DemoData.Network = .bay, now: Date = morning) -> SnapshotStore {
        let store = SnapshotStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-trip-\(UUID().uuidString)"))
        DemoData.install(into: store, now: now, network: network)
        return store
    }

    /// Settings as a schema 2 build stored them, decoded (and so migrated) by this one.
    static func migrated(_ change: (inout UserSettings) -> Void) throws -> UserSettings {
        var old = UserSettings()
        change(&old)
        var raw = try #require(try JSONSerialization.jsonObject(with: SettingsCodec.encode(old)) as? [String: Any])
        raw["schemaVersion"] = 2
        for key in [
            "useLocation", "pace", "bufferMinutes", "gettingThere", "gettingThereAsked", "terminals", "seed", "pendingTripMigration",
        ] {
            raw[key] = nil
        }
        return SettingsCodec.decode(try JSONSerialization.data(withJSONObject: raw))
    }

    static func commuter(_ s: inout UserSettings) {
        s.commutes = [DemoData.commute]
        s.defaultCommuteId = DemoData.commute.id
    }

    static func temp<T: Codable & Sendable>(_ type: T.Type) -> TripFileStore<T> {
        TripFileStore(
            url: FileManager.default.temporaryDirectory.appendingPathComponent("wb-file-\(UUID().uuidString)", isDirectory: true)
                .appendingPathComponent("file.json"))
    }

    /// The decision the app would write from these settings and their seeded trips.
    static func decision(_ s: UserSettings, store: SnapshotStore, now: Date, pick: TripPick? = nil) throws -> TripDecision {
        let scene = try #require(TripScene.make(store: store, now: now))
        let memory = TripMemory.seeded(s.pendingTripMigration?.entries ?? [], now: now, timeZone: scene.timeZone)
        return TripChooser.decision(
            .init(
                scene: scene, now: now, pick: pick, memory: memory, seed: s.seed,
                usual: { s.usualTime(terminal: $0, memory: memory, locationOn: false, now: $1, timeZone: scene.timeZone) }))
    }
}

@Suite("Commute model: the stored shape and its migration")
struct TripStorageTests {
    @Test func theNewSettingsRoundTrip() {
        var s = UserSettings()
        s.useLocation = true
        s.pace = "unhurried"
        s.bufferMinutes = 7
        s.gettingThere = GettingThere.drive.rawValue
        s.gettingThereAsked = true
        s.terminals = [TripWiring.home: TerminalTime(typedMinutes: 12, ownTime: true), TripWiring.work: TerminalTime(typedMinutes: 15)]
        s.seed = TripPair(from: TripWiring.home, to: TripWiring.work)
        let back = SettingsCodec.decode(SettingsCodec.encode(s))
        #expect(back == s)
        #expect(back.schemaVersion == UserSettings.currentSchema && UserSettings.currentSchema == 5)
        // A fresh install: location off until asked, the middle pace, Arrive early at 5, a walk.
        let fresh = UserSettings()
        #expect(!fresh.useLocation && fresh.pace == TripDefaults.pace && fresh.bufferMinutes == 5)
        #expect(
            fresh.gettingThere == GettingThere.walk.rawValue && !fresh.gettingThereAsked && fresh.terminals.isEmpty && fresh.seed == nil)
    }

    /// Every schema an earlier build could have stored has a step to this one.
    @Test func everyStoredVersionHasAStep() {
        for version in 1..<UserSettings.currentSchema { #expect(SettingsCodec.steps[version] != nil, "schema \(version)") }
    }

    /// Schema 1: one `commute`. It becomes the list, then the trip.
    @Test func aV1SingleCommuteBecomesTheTrip() throws {
        let commute = try #require(try JSONSerialization.jsonObject(with: JSONEncoder.wb.encode(DemoData.commute)) as? [String: Any])
        let s = SettingsCodec.decode(try JSONSerialization.data(withJSONObject: ["commute": commute, "routineHeadsUp": true]))
        #expect(s.schemaVersion == 5)
        #expect(s.seed == TripPair(from: TripWiring.home, to: TripWiring.work))
        #expect(s.terminals[TripWiring.home]?.typedMinutes == 12 && s.terminals[TripWiring.work]?.typedMinutes == 15)
        #expect(s.bufferMinutes == 5)
        #expect(s.pendingTripMigration?.notes == [TripSetup.headsUpRetired], "the rider is told once that the heads-up has gone")
        // The legacy keys pass through for one release.
        #expect(s.commutes.map(\.id) == [DemoData.commute.id] && s.routineHeadsUp)
    }

    /// Schema 2, a saved commute: the seed, the times to both terminals, the
    /// buffer, the way of getting there and two remembered trips at the
    /// middle of each window.
    @Test func aV2CommuteBecomesTheTrip() throws {
        let s = try TripWiring.migrated(TripWiring.commuter)
        #expect(s.seed == TripPair(from: TripWiring.home, to: TripWiring.work))
        // The morning leg bikes: the rider's own time there, never an estimate. The evening leg walks.
        #expect(s.terminals[TripWiring.home] == TerminalTime(typedMinutes: 12, ownTime: true))
        #expect(s.terminals[TripWiring.work] == TerminalTime(typedMinutes: 15, ownTime: false))
        #expect(s.bufferMinutes == 5)
        #expect(s.gettingThere == GettingThere.walk.rawValue && s.gettingThereAsked)
        #expect(!s.useLocation, "location was off and stays off")
        let pending = try #require(s.pendingTripMigration)
        #expect(
            pending.entries == [
                TripSetup.SeedEntry(from: TripWiring.home, to: TripWiring.work, at: 8 * 60 + 15, picked: false),
                TripSetup.SeedEntry(from: TripWiring.work, to: TripWiring.home, at: 17 * 60 + 45, picked: false),
            ])
        #expect(!pending.setupShown && pending.notes.isEmpty)
        #expect(pending.dropped.contains("windows") && pending.dropped.contains("name"))
        #expect(s.directionOverride == nil)
    }

    /// The rider who updates sees the same leave-by in the morning and in the evening.
    @Test func anExistingRiderKeepsTheirAnswer() throws {
        var old = UserSettings()
        TripWiring.commuter(&old)
        let new = try TripWiring.migrated(TripWiring.commuter)
        for now in [TripWiring.morning, TripWiring.evening] {
            let store = TripWiring.store(now: now)
            let before = try #require(ClockState.make(settings: old, store: store, now: now, deviceTimeZone: TripWiring.zone))
            let decision = try TripWiring.decision(new, store: store, now: now)
            let after = try #require(
                TripSurface.state(settings: new, store: store, decision: decision, now: now, deviceTimeZone: TripWiring.zone))
            #expect(after.from.id == before.from.id && after.to.id == before.to.id, "the same direction")
            #expect(after.answer.primary?.sailing.id == before.answer.primary?.sailing.id)
            #expect(after.answer.primary?.leaveBy == before.answer.primary?.leaveBy)
            #expect(after.answer.text.headline == before.answer.text.headline)
        }
    }

    /// No commute, a browsed pair with the rider's own minutes and margin.
    @Test func aBrowseOnlyRiderKeepsTheirPairAndMinutes() throws {
        let s = try TripWiring.migrated {
            $0.browsing = true
            $0.browseRoute = .init(from: "oakland", to: TripWiring.work)
            $0.browseAccessMinutes = 14
            $0.browseMarginMinutes = 3
        }
        #expect(s.seed == TripPair(from: "oakland", to: TripWiring.work))
        // Both ends: the browse minutes were the time from whichever end the pair was flipped to.
        #expect(s.terminals == ["oakland": TerminalTime(typedMinutes: 14), TripWiring.work: TerminalTime(typedMinutes: 14)])
        #expect(s.bufferMinutes == 3)
        #expect(!s.gettingThereAsked)
        // The seed alone (migration/cases.json `no-commute-browse-only`): the screen doesn't change until the first look.
        #expect(s.pendingTripMigration?.entries == [])
        // The default 10 minutes is nothing to carry: the terminal stays unset.
        let plain = try TripWiring.migrated { $0.browsing = true }
        #expect(plain.terminals.isEmpty && plain.bufferMinutes == UserSettings().browseMarginMinutes)
    }

    /// A commuter who was browsing another pair: the commute is the seed, the pair one picked trip.
    @Test func aCommuterWhoWasBrowsingKeepsBoth() throws {
        let s = try TripWiring.migrated {
            TripWiring.commuter(&$0)
            $0.browsing = true
            $0.browseRoute = .init(from: "oakland", to: TripWiring.work)
        }
        #expect(s.seed == TripPair(from: TripWiring.home, to: TripWiring.work))
        #expect(s.pendingTripMigration?.entries.last == TripSetup.SeedEntry(from: "oakland", to: TripWiring.work, at: 720, picked: true))
        // The commute's own times stay; the browse margin is kept when it is the larger, so the pair on screen never moves later.
        #expect(s.terminals[TripWiring.home]?.typedMinutes == 12 && s.terminals[TripWiring.work]?.typedMinutes == 15)
        let wider = try TripWiring.migrated {
            TripWiring.commuter(&$0)
            $0.browsing = true
            $0.browseRoute = .init(from: "oakland", to: TripWiring.work)
            $0.browseMarginMinutes = 9
        }
        #expect(wider.bufferMinutes == 9)
        let notBrowsing = try TripWiring.migrated {
            TripWiring.commuter(&$0)
            $0.browseMarginMinutes = 9
        }
        #expect(notBrowsing.bufferMinutes == 9, "the largest margin anywhere (migration/cases.json): every other route used it")
    }

    /// A terminal two commutes leave from keeps the longer time, and a
    /// drive leg keeps its boarding line (`drove`) under `Walk` (not `auto`).
    @Test func aSecondCommuteFillsTerminalsAndADriveKeepsItsLine() throws {
        let s = try TripWiring.migrated {
            var c = DemoData.commute
            c.evening.mode = .drive
            var second = DemoData.commute
            second.id = "second"
            second.home = "oakland"
            second.morning.accessMinutes = 25
            second.evening.accessMinutes = 40
            $0.commutes = [c, second]
            $0.defaultCommuteId = c.id
        }
        #expect(s.terminals["oakland"]?.typedMinutes == 25)
        #expect(s.terminals[TripWiring.work] == TerminalTime(typedMinutes: 40, drove: true), "the longer, and the line from either")
        #expect(s.terminals[TripWiring.home]?.drove == false)
        #expect(s.gettingThere == GettingThere.walk.rawValue && s.gettingThereAsked)
        #expect(s.pendingTripMigration?.dropped.contains("commute oakland ⇄ \(TripWiring.work)") == true, "by its terminals")
        // `drove` is written only when true, and reads back.
        let back = SettingsCodec.decode(SettingsCodec.encode(s))
        #expect(back.terminals == s.terminals)
        let json = try #require(String(bytes: SettingsCodec.encode(s), encoding: .utf8))
        #expect(json.components(separatedBy: "\"drove\"").count == 2, "one terminal drove")
    }

    /// Woodstock: the minutes to each dock, the margin and the remembered direction.
    @Test func woodstockDockTimesCarryOver() throws {
        let pair = FixedPair.waterShuttle
        let s = try TripWiring.migrated {
            $0 = pair.choosing(.inbound, in: $0)
            $0.accessMinutesByTerminal = [pair.a: 8, pair.b: 6]
            $0.browseMarginMinutes = 2
        }
        #expect(s.terminals == [pair.a: TerminalTime(typedMinutes: 8), pair.b: TerminalTime(typedMinutes: 6)])
        #expect(s.bufferMinutes == 2)
        let inbound = pair.route(.inbound)
        #expect(s.seed == TripPair(from: inbound.from, to: inbound.to))
    }

    /// Location already on: it stays on and setup never asks. A driver stays a driver.
    @Test func locationOnAndTheWayOfGettingThereCarryOver() throws {
        let on = try TripWiring.migrated {
            TripWiring.commuter(&$0)
            $0.estimateFromLocation = true
        }
        #expect(on.useLocation && on.pendingTripMigration?.setupShown == true)
        let driver = try TripWiring.migrated {
            var c = DemoData.commute
            c.morning.mode = .drive
            c.evening.mode = .drive
            $0.commutes = [c]
            $0.defaultCommuteId = c.id
        }
        #expect(driver.gettingThere == GettingThere.drive.rawValue && driver.gettingThereAsked)
        #expect(driver.terminals[TripWiring.home]?.ownTime == false)
        let mixed = try TripWiring.migrated {
            var c = DemoData.commute
            c.morning.mode = .drive
            $0.commutes = [c]
            $0.defaultCommuteId = c.id
        }
        #expect(mixed.gettingThere == GettingThere.walk.rawValue && mixed.gettingThereAsked, "a mix is the walk: never assume a car")
    }

    @Test func theHeadsUpIsRetiredWithOneNote() throws {
        let s = try TripWiring.migrated {
            TripWiring.commuter(&$0)
            $0.routineHeadsUp = true
        }
        #expect(s.pendingTripMigration?.notes == [TripSetup.headsUpRetired])
        #expect(try TripWiring.migrated(TripWiring.commuter).pendingTripMigration?.notes == [])
    }

    /// Decoding what this build wrote changes nothing, and a blob an older
    /// build saved again (schema 2 with the new keys left in) keeps the
    /// rider's newer choices out of harm: it migrates from the legacy keys.
    @Test func migrationRunsOnceAndSurvivesADowngrade() throws {
        let s = try TripWiring.migrated(TripWiring.commuter)
        let again = SettingsCodec.decode(SettingsCodec.encode(s))
        #expect(again == s)
        // The app clears the pending part once it reaches the device file.
        var cleared = s
        cleared.pendingTripMigration = nil
        #expect(SettingsCodec.decode(SettingsCodec.encode(cleared)).pendingTripMigration == nil)
        // Downgrade then upgrade: the older build wrote schema 2 over the blob.
        var raw = try #require(try JSONSerialization.jsonObject(with: SettingsCodec.encode(cleared)) as? [String: Any])
        raw["schemaVersion"] = 2
        let back = SettingsCodec.decode(try JSONSerialization.data(withJSONObject: raw))
        #expect(back.schemaVersion == 5 && back.seed == s.seed && back.terminals == s.terminals && back.bufferMinutes == s.bufferMinutes)
    }

    /// Corrupt or missing new keys read as their defaults, never a crash.
    @Test func damagedKeysFallBackToDefaults() throws {
        let raw: [String: Any] = [
            "schemaVersion": 3, "pace": 7, "bufferMinutes": "five", "terminals": ["x": ["typedMinutes": "ten"]], "seed": "nope",
        ]
        let s = SettingsCodec.decode(try JSONSerialization.data(withJSONObject: raw))
        #expect(s.pace == TripDefaults.pace && s.bufferMinutes == 5 && s.seed == nil)
        #expect(s.terminals["x"]?.typedMinutes == nil)
    }

    /// A renamed terminal follows in the typed times and the seed.
    @Test func typedTimesAndTheSeedFollowARename() throws {
        var s = UserSettings()
        s.terminals = ["alameda-point": TerminalTime(typedMinutes: 23)]
        s.seed = TripPair(from: "alameda-point", to: TripWiring.work)
        let store = try RenamedTerminalTests.store(retired: [.init(id: "alameda-point", replacedBy: TripWiring.home)])
        let followed = s.following(store.terminals)
        #expect(followed.terminals == [TripWiring.home: TerminalTime(typedMinutes: 23)])
        #expect(followed.seed == TripPair(from: TripWiring.home, to: TripWiring.work))
    }
}

@Suite("Commute model: the device file and the decision file")
struct TripFileTests {
    @Test func theDeviceFileRoundTripsOutsideBackups() {
        let file = TripWiring.temp(TripDevice.self)
        #expect(file.load() == nil && !file.exists)
        let entry = TripEntry(
            date: "2026-12-07", near: TripWiring.home, from: TripWiring.home, to: TripWiring.work, firstAt: 495, lastAt: 510, boatAt: 555,
            picked: true, guessed: false, est: nil, seeded: false)
        let device = TripDevice(setup: .init(askedAt: TripWiring.morning), trips: [entry], pick: nil)
        file.save(device)
        #expect(file.load() == device)
        #expect(file.isExcludedFromBackup, "never in a device or iCloud backup")
        // Every save replaces the file, and the flag is set again.
        file.save(TripDevice())
        #expect(file.isExcludedFromBackup && file.load() == TripDevice())
        file.remove()
        #expect(!file.exists && file.load() == nil)
    }

    @Test func aDamagedDeviceFileReadsAsEmpty() throws {
        let file = TripWiring.temp(TripDevice.self)
        try FileManager.default.createDirectory(at: file.url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data(#"{"setup":7,"trips":"x","pick":[]}"#.utf8).write(to: file.url)
        #expect(file.load() == TripDevice())
        try Data("not json".utf8).write(to: file.url)
        #expect(file.load() == nil)
    }

    @Test func theDecisionFileRoundTripsOutsideBackups() {
        let file = TripWiring.temp(TripDecision.self)
        let decision = TripDecision(
            madeAt: TripWiring.morning,
            timeline: [
                TripLeg(at: TripWiring.morning, from: TripWiring.home, to: TripWiring.work, minutes: 12, mode: nil),
                TripLeg(at: TripWiring.evening, from: TripWiring.work, to: TripWiring.home, minutes: 21, mode: .walk),
            ])
        file.save(decision)
        #expect(file.load() == decision && file.isExcludedFromBackup)
        #expect(decision.leg(at: TripWiring.morning.addingTimeInterval(60))?.from == TripWiring.home)
        #expect(decision.leg(at: TripWiring.evening)?.from == TripWiring.work, "a leg takes over at its instant")
        #expect(decision.leg(at: TripWiring.morning.addingTimeInterval(-60))?.from == TripWiring.home, "before the first leg: the first")
        #expect(decision.nextChange(after: TripWiring.morning) == TripWiring.evening)
        #expect(decision.nextChange(after: TripWiring.evening) == nil)
        // Only a learned usual time says `Your usual`.
        #expect(decision.timeline[0].usual.source == .typed && decision.timeline[1].usual.source == .learned)
    }

    /// The files live in Application Support and the App Group container,
    /// never in UserDefaults (which iCloud and device backups carry), and the
    /// decision carries no memory.
    @Test func neitherFileIsInUserDefaultsAndTheDecisionHasNoMemory() throws {
        let source = HereSourceChecks.code(try HereSourceChecks.read("WhenBoatKit/Sources/WhenBoatKit/TripDevice.swift"))
        #expect(!source.contains("UserDefaults"))
        #expect(TripFiles.device().url.path.contains("Application Support"))
        #expect(TripFiles.device().url != TripFiles.device(demo: true).url, "demo mode never touches the rider's memory")
        #expect(TripFiles.decision(appGroup: nil).url.lastPathComponent == TripFiles.decisionFile)
        #expect(
            TripFiles.pendingPick(appGroup: nil).url.deletingLastPathComponent()
                == TripFiles.decision(appGroup: nil).url.deletingLastPathComponent())
        // What is written for a leg (the type prints redacted, so its mirror shows nothing).
        let leg = TripLeg(at: TripWiring.morning, from: "a", to: "b", minutes: 1, mode: .walk)
        let fields = Set((try JSONSerialization.jsonObject(with: JSONEncoder.wb.encode(leg)) as? [String: Any])?.keys.map { $0 } ?? [])
        #expect(
            fields == ["at", "from", "to", "minutes", "mode", "pastDate"], "a time, a pair and minutes: never where the rider was")
        // Never printed: a log line or a crash report shows the type's name only.
        let decision = TripDecision(madeAt: TripWiring.morning, timeline: [leg])
        #expect("\(decision)" == "TripDecision(redacted)" && "\(leg)" == "TripLeg(redacted)")
        #expect(String(reflecting: TripDevice()) == "TripDevice(redacted)")
        // The watch gets the decision and the settings, and the app writes the memory to the device file alone.
        let bridge = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/Services/WatchBridge.swift"))
        #expect(!bridge.contains("TripDevice") && !bridge.contains("TripEntry") && !bridge.contains("trips"))
        for dir in ["Shared", "WhenBoatWidgets", "WhenBoatWatch", "WhenBoatWatchWidgets", "WoodstockWidgets", "WhenBoat/Intents"] {
            for f in HereSourceChecks.swiftFiles(under: dir) {
                let text = HereSourceChecks.code(try HereSourceChecks.read(f))
                #expect(!text.contains("TripFiles.device") && !text.contains("TripDevice"), "\(f) never reads the trip memory")
            }
        }
    }

    /// `Trips WhenBoat remembers` has words for every stored field.
    @Test func theMemoryListPrintsEveryStoredField() throws {
        let entry = TripEntry(
            date: "2026-12-07", near: TripWiring.home, from: TripWiring.home, to: TripWiring.work, firstAt: 405, lastAt: 420, boatAt: 435,
            picked: true, guessed: false, est: TripEstimate(mode: .walk, hi: 12, floor: 12), seeded: false)
        // What is written to the file (the type prints redacted, so its mirror shows nothing).
        let json = try #require(try JSONSerialization.jsonObject(with: JSONEncoder.wb.encode(entry)) as? [String: Any])
        let stored = Set(json.keys)
        #expect(stored == TripMemoryText.printedFields, "a new field of TripEntry needs words in TripMemoryText.row")
        let row = TripMemoryText.row(
            entry, index: 0, name: { $0 == TripWiring.home ? "Seaplane" : "Ferry Building" }, appName: "WhenBoat",
            timeZone: TripWiring.zone, style: .h12)
        #expect(row.title == "Seaplane → Ferry Building")
        for word in ["6:45 to 7:00 AM", "boat around 7:15 AM", "nearest Seaplane", "12 min walk away"] {
            #expect(row.detail.contains(word), "\(word)")
        }
        // The day is a heading a screen reader reads in full; the row is read as one sentence without it.
        #expect(row.date == "Monday, December 7")
        #expect(
            row.spoken
                == "Seaplane to Ferry Building, 6:45 to 7:00 AM, boat around 7:15 AM, nearest Seaplane, 12 minute walk away, you picked this."
        )
        // A floor below the estimate has no unexplained second number (its words are approved copy still to be written).
        var floored = entry
        floored.est = TripEstimate(mode: .walk, hi: 36, floor: 18)
        let f = TripMemoryText.row(floored, index: 3, name: { $0 }, appName: "WhenBoat", timeZone: TripWiring.zone, style: .h12)
        #expect(f.detail.hasSuffix("36 min walk away") && !f.detail.contains("18"))
        #expect(row.kind == "you picked this")
        var seeded = entry
        seeded.picked = false
        seeded.seeded = true
        #expect(
            TripMemoryText.row(seeded, index: 1, name: { $0 }, appName: "WhenBoat", timeZone: TripWiring.zone, style: .h12).kind
                == "from your old commute")
        var guessed = entry
        guessed.picked = false
        guessed.guessed = true
        #expect(
            TripMemoryText.row(guessed, index: 2, name: { $0 }, appName: "Woodstock", timeZone: TripWiring.zone, style: .h12).kind
                == "Woodstock's guess")
    }

    @Test func forgettingEmptiesTheMemory() {
        #expect(TripMemory.forgotten.isEmpty)
    }
}

@Suite("Commute model: the trip a surface shows")
struct TripSurfaceTests {
    /// A migrated commuter: out in the morning, back in the evening, on
    /// every surface that follows the decision (widgets, watch, intents).
    @Test func theDecisionGoesOutInTheMorningAndBackInTheEvening() throws {
        let s = DemoData.tripSettings(UserSettings())
        let store = TripWiring.store()
        let decision = try TripWiring.decision(s, store: store, now: TripWiring.morning)
        #expect(!decision.timeline.isEmpty && decision.timeline.count <= TripDecision.maxLegs)
        #expect(decision.timeline.first?.pair == TripPair(from: TripWiring.home, to: TripWiring.work))
        #expect(decision.timeline.first?.minutes == 12, "the usual time to FROM, never a live estimate")
        #expect(decision.timeline.contains { $0.pair == TripPair(from: TripWiring.work, to: TripWiring.home) && $0.minutes == 15 })
        #expect(zip(decision.timeline, decision.timeline.dropFirst()).allSatisfy { $0.at < $1.at && $0.pair != $1.pair })
        // A widget follows the legs by the clock, without the app running.
        let am = try #require(
            TripSurface.state(settings: s, store: store, decision: decision, now: TripWiring.morning, deviceTimeZone: TripWiring.zone))
        #expect(am.from.id == TripWiring.home && am.plan.accessMinutes == 12 && am.plan.marginMinutes == 5)
        let pm = try #require(
            TripSurface.state(settings: s, store: store, decision: decision, now: TripWiring.evening, deviceTimeZone: TripWiring.zone))
        #expect(pm.from.id == TripWiring.work && pm.plan.accessMinutes == 15)
        #expect(am.tripNextChange != nil, "the timeline reloads when the next leg takes over")
        // The demo surfaces (widget previews, the watch's demo mode) agree.
        #expect(TripSurface.demoState(settings: s, store: store, now: TripWiring.evening)?.from.id == TripWiring.work)
    }

    /// A pick wins on every surface until it lapses.
    @Test func aPickWinsInTheDecision() throws {
        let s = DemoData.tripSettings(UserSettings())
        let store = TripWiring.store()
        let scene = try #require(TripScene.make(store: store, now: TripWiring.morning))
        let input = TripChooser.Input(
            catalog: scene.catalog, boards: scene.boards, timeZone: scene.timeZone, now: TripWiring.morning, trip: nil, pick: nil,
            located: nil, memory: [], seed: s.seed)
        let picked = TripChooser.pick(input, choice: TripPair(from: TripWiring.work, to: TripWiring.home))
        let decision = try TripWiring.decision(s, store: store, now: TripWiring.morning, pick: picked.pick)
        #expect(decision.timeline.first?.pair == TripPair(from: TripWiring.work, to: TripWiring.home))
    }

    /// With no decision yet (a widget added before the app ran): the seed, else the default pair.
    @Test func withoutADecisionASurfaceShowsTheSeed() throws {
        let store = TripWiring.store()
        var s = UserSettings()
        s.seed = TripPair(from: TripWiring.work, to: TripWiring.home)
        s.terminals = [TripWiring.work: TerminalTime(typedMinutes: 15)]
        let state = try #require(
            TripSurface.state(settings: s, store: store, decision: nil, now: TripWiring.morning, deviceTimeZone: TripWiring.zone))
        #expect(state.from.id == TripWiring.work && state.plan.accessMinutes == 15)
        #expect(state.caption == nil, "captions are the app's: a surface without location shows none")
        // Nothing saved at all: an answer all the same, with the default 10 minutes and the default 5-minute buffer.
        let fresh = try #require(
            TripSurface.state(
                settings: UserSettings(), store: store, decision: nil, now: TripWiring.morning, deviceTimeZone: TripWiring.zone))
        #expect(fresh.plan.accessMinutes == PaceConstants.defaultMinutes && fresh.plan.marginMinutes == 5)
    }

    /// Review 2026-12-07 a, finding 3: a terminal renamed before or after
    /// the update keeps the rider's typed time on every path (the main
    /// screen and the decision read `usualTime(…, catalog:)`; widgets, the
    /// watch and intents `TripSurface`), and a remembered trip under the old
    /// id teaches the new one. Before, the main screen and the decision read
    /// 10 for a typed 25, so the leave-by moved 15 minutes later.
    @Test func aRenamedTerminalKeepsItsTypedTimeEverywhere() throws {
        let store = try RenamedTerminalTests.store(retired: [.init(id: "alameda-point", replacedBy: TripWiring.home)])
        let catalog = store.terminals
        var typed = UserSettings()
        typed.terminals = ["alameda-point": TerminalTime(typedMinutes: 25)]
        typed.seed = TripPair(from: "alameda-point", to: TripWiring.work)
        let s = typed
        #expect(s.usualTime(terminal: TripWiring.home, locationOn: false).minutes == PaceConstants.defaultMinutes)
        #expect(s.usualTime(terminal: TripWiring.home, locationOn: false, catalog: catalog).minutes == 25)
        #expect(s.usualTime(terminal: "alameda-point", locationOn: false, catalog: catalog).minutes == 25)
        // The decision the app writes, and a widget following it.
        let now = RenamedTerminalTests.now
        let scene = try #require(TripScene.make(store: store, now: now))
        let decision = TripChooser.decision(
            .init(
                scene: scene, now: now, pick: nil, memory: [], seed: s.seed,
                usual: { from, _ in s.usualTime(terminal: from, locationOn: false, catalog: catalog) }))
        let leg = try #require(decision.timeline.first { $0.from == TripWiring.home })
        #expect(leg.minutes == 25)
        let widget = try #require(
            TripSurface.state(settings: s, store: store, decision: decision, now: leg.at, deviceTimeZone: TripWiring.zone))
        #expect(widget.from.id == TripWiring.home && widget.plan.accessMinutes == 25)
        #expect(TripSurface.leg(settings: s, decision: decision, now: leg.at, catalog: catalog).minutes == 25)
        #expect(TripSurface.usual(settings: s, decision: nil, from: TripWiring.home, catalog: catalog).minutes == 25)
        // A remembered trip under the old id teaches the new one exactly as under the new id.
        let entry = TripEntry(
            date: Self.today(now), near: "alameda-point", from: "alameda-point", to: TripWiring.work, firstAt: 480, lastAt: 480,
            boatAt: nil, picked: false, guessed: false, est: TripEstimate(mode: .walk, hi: 14, floor: 12), seeded: false)
        var renamed = entry
        renamed.near = TripWiring.home
        renamed.from = TripWiring.home
        var none = s
        none.terminals = [:]
        #expect(
            none.usualTime(terminal: TripWiring.home, memory: [entry], locationOn: true, catalog: catalog, now: now, timeZone: "UTC")
                == none.usualTime(terminal: TripWiring.home, memory: [renamed], locationOn: true, now: now, timeZone: "UTC"))
        // A commute migrated with the old id: the widget before the app first runs has the typed 12 too.
        let migrated = try TripWiring.migrated {
            TripWiring.commuter(&$0)
            $0.commutes[0].home = "alameda-point"
        }
        let morning = try #require(
            TripSurface.state(settings: migrated, store: store, decision: nil, now: TripWiring.morning, deviceTimeZone: TripWiring.zone))
        #expect(morning.from.id == TripWiring.home && morning.plan.accessMinutes == 12)
    }

    static func today(_ now: Date) -> String { WBTime.localDate(now, TripWiring.zone) }

    /// Review 2026-12-07 a, finding 4: after the update and before the app
    /// first runs, a widget follows the migrated commute: out in the
    /// morning, home in the evening (as it did before the update).
    @Test func beforeTheFirstOpenAWidgetFollowsTheMigratedCommute() throws {
        let s = try TripWiring.migrated(TripWiring.commuter)
        try #require(s.pendingTripMigration != nil)
        let store = TripWiring.store()
        let am = try #require(
            TripSurface.state(settings: s, store: store, decision: nil, now: TripWiring.morning, deviceTimeZone: TripWiring.zone))
        #expect(am.from.id == TripWiring.home && am.to.id == TripWiring.work && am.plan.accessMinutes == 12)
        let pm = try #require(
            TripSurface.state(settings: s, store: store, decision: nil, now: TripWiring.evening, deviceTimeZone: TripWiring.zone))
        #expect(pm.from.id == TripWiring.work && pm.to.id == TripWiring.home && pm.plan.accessMinutes == 15)
        #expect(TripSurface.pendingDecision(settings: UserSettings(), store: store, now: TripWiring.morning) == nil, "nothing migrated")
    }

    /// A typed time changed since the decision was written is read again; a learned one is the decision's.
    @Test func aLegReadsTheTypedTimeAgain() {
        var s = DemoData.tripSettings(UserSettings())
        let decision = TripDecision(
            madeAt: TripWiring.morning,
            timeline: [TripLeg(at: TripWiring.morning, from: TripWiring.home, to: TripWiring.work, minutes: 12, mode: nil)])
        s.terminals[TripWiring.home] = TerminalTime(typedMinutes: 20)
        #expect(TripSurface.leg(settings: s, decision: decision, now: TripWiring.morning).minutes == 20)
        let learned = TripDecision(
            madeAt: TripWiring.morning,
            timeline: [TripLeg(at: TripWiring.morning, from: TripWiring.home, to: TripWiring.work, minutes: 9, mode: .walk)])
        // A learned leg shorter than the typed time now: the typed time (a leave-by is never later).
        #expect(TripSurface.leg(settings: s, decision: learned, now: TripWiring.morning).minutes == 20)
        s.terminals[TripWiring.home] = TerminalTime(typedMinutes: 5)
        #expect(TripSurface.leg(settings: s, decision: learned, now: TripWiring.morning).minutes == 9)
    }

    /// The widget's flip: the pair reversed from now, with the usual time to the new FROM.
    @Test func aFlipOutsideTheAppReversesTheLeg() throws {
        let s = DemoData.tripSettings(UserSettings())
        let store = TripWiring.store()
        let decision = try TripWiring.decision(s, store: store, now: TripWiring.morning)
        let flipped = TripSurface.flipped(settings: s, decision: decision, now: TripWiring.morning)
        #expect(
            flipped.timeline.first == TripLeg(at: TripWiring.morning, from: TripWiring.work, to: TripWiring.home, minutes: 15, mode: nil))
        #expect(flipped.timeline.count <= TripDecision.maxLegs)
        #expect(flipped.timeline.dropFirst().allSatisfy { $0.at > TripWiring.morning })
    }

    /// Woodstock never leaves its pair, whatever a decision says.
    @Test func aCompanionNeverLeavesItsPair() throws {
        let pair = FixedPair.waterShuttle
        let now = DemoData.waterShuttleInstant
        let store = TripWiring.store(.waterShuttle, now: now)
        let s = DemoData.waterShuttleSettings(UserSettings())
        let stray = TripDecision(
            madeAt: now, timeline: [TripLeg(at: now, from: TripWiring.home, to: TripWiring.work, minutes: 30, mode: nil)])
        let state = try #require(
            TripSurface.state(settings: s, store: store, decision: stray, now: now, deviceTimeZone: TripWiring.zone, only: pair))
        #expect(pair.way(from: state.from.id, to: state.to.id) != nil)
        #expect(state.plan.accessMinutes == 8 && state.plan.marginMinutes == 2 && state.plan.accessTo == .dock)
        let back = TripDecision(madeAt: now, timeline: [TripLeg(at: now, from: pair.b, to: pair.a, minutes: 8, mode: nil)])
        #expect(
            TripSurface.state(settings: s, store: store, decision: back, now: now, deviceTimeZone: TripWiring.zone, only: pair)?.from.id
                == pair.b)
    }
}
