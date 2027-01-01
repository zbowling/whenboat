import Foundation
import Testing

@testable import WhenBoatKit

/// What an earlier version stored, at the first start (`SettingsStore.upgrade`): it is moved, and its saved commutes,
/// direction flips, timed walks and heads-up switch leave the device
/// (docs/domain/commute-model.md#the-old-copy-is-deleted). What the move owes after that is `OwedTripsTests`.
@Suite("Settings: an older store at the first start")
struct SettingsUpgradeTests {
    static let key = "whenboat.settings"

    /// Settings as they are stored, key by key.
    static func stored(_ data: Data) throws -> [String: Any] {
        try #require(try JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    static func data(_ raw: [String: Any]) throws -> Data { try JSONSerialization.data(withJSONObject: raw, options: .sortedKeys) }

    /// What a build with the stopwatch left behind.
    nonisolated(unsafe) static let timedWalks: [[String: Any]] = [610, 655, 702].map {
        ["id": "6F0B1C0E-0000-4000-8000-000000000\($0)", "direction": "morning", "seconds": $0, "recordedAt": "2026-11-30T15:00:00Z"]
    }

    /// The second commute of a rider with two: a drive from Oakland, longer and earlier than the first.
    static var second: Commute {
        var c = DemoData.commute
        c.id = "second"
        c.home = "oakland"
        c.morning = .init(start: "06:00", end: "09:00", accessMinutes: 25, marginMinutes: 8, mode: .drive, placeLabel: "home")
        c.evening.accessMinutes = 40
        return c
    }

    static func json(_ commutes: [Commute]) throws -> Any { try JSONSerialization.jsonObject(with: JSONEncoder.wb.encode(commutes)) }

    /// Everything an earlier version could leave that no version reads any more.
    static func oldCopy(_ commutes: [Commute] = [DemoData.commute]) throws -> [String: Any] {
        [
            "commutes": try json(commutes), "defaultCommuteId": DemoData.commute.id,
            "directionOverride": ["direction": "evening", "setAt": "2026-12-07T15:00:00Z"], "routineHeadsUp": true,
            "walkSamples": timedWalks,
        ]
    }

    /// A rider with trips, who has changed every choice since their commute was saved.
    static var rider: UserSettings {
        var s = UserSettings()
        s.terminals = [
            TripWiring.home: TerminalTime(typedMinutes: 22, ownTime: true), TripWiring.work: TerminalTime(typedMinutes: 18, drove: true),
            "vallejo": TerminalTime(gettingThere: GettingThere.drive.rawValue),
        ]
        s.carriedMinutes = 9
        s.bufferMinutes = 7
        s.pace = "quick"
        s.gettingThere = GettingThere.bike.rawValue
        s.gettingThereAsked = true
        s.useLocation = true
        s.seed = TripPair(from: "oakland", to: TripWiring.work)
        s.browseRoute = .init(from: "oakland", to: TripWiring.work)
        s.browseMarginMinutes = 3
        s.pins = [RoutePair(TripWiring.home, TripWiring.work), RoutePair("vallejo", TripWiring.work)]
        s.welcome = WelcomeState(step: "alerts", news: 1, shown: 1)
        s.sharing = SharingChoice(choice: .custom, version: 1, kinds: ["crashes"], closed: 1, offered: 1)
        s.clock = .h24
        s.reminderSound = .quiet
        s.waveMotion = false
        s.mapLight = .dusk
        s.showInDock = true
        s.directionsApp = "waze"
        s.driverDefaults = DriverDefaultsTests.defaults
        return s
    }

    /// A settings store with `raw` in it, in defaults of its own, beside an alert.
    static func store(_ raw: [String: Any]) throws -> (SettingsStore, UserDefaults) {
        let defaults = try #require(UserDefaults(suiteName: "wb-upgrade-\(UUID().uuidString)"))
        defaults.set(try data(raw), forKey: key)
        defaults.set(Data("alerts".utf8), forKey: "whenboat.reminders")
        return (SettingsStore(defaults: defaults), defaults)
    }

    // MARK: A rider who has trips already

    /// From every version with trips, one start in which the rider changes nothing deletes the old copy and leaves
    /// every other field, and the alerts already set, as they were. The next start has nothing to do.
    @Test(arguments: 3...UserSettings.currentSchema)
    func theOldCopyGoesAndNothingElseChanges(_ schema: Int) throws {
        var raw = try Self.stored(SettingsCodec.encode(Self.rider))
        var expected = raw
        expected["schemaVersion"] = UserSettings.currentSchema
        raw["schemaVersion"] = schema
        raw.merge(try Self.oldCopy([DemoData.commute, Self.second])) { $1 }

        let (settings, defaults) = try Self.store(raw)
        #expect(settings.load() == Self.rider, "read the same before it is deleted")
        #expect(settings.upgrade())
        let after = try #require(defaults.data(forKey: Self.key))
        #expect(NSDictionary(dictionary: try Self.stored(after)) == NSDictionary(dictionary: expected))
        #expect(settings.load() == Self.rider)
        #expect(defaults.data(forKey: "whenboat.reminders") == Data("alerts".utf8))
        #expect(!settings.upgrade(), "once")
        #expect(defaults.data(forKey: Self.key) == after)
    }

    /// A version with trips that still knows the commutes writes empty ones back, under the number it read: after a
    /// downgrade and return, and on a watch updated later than its phone.
    @Test func emptyOldFieldsWrittenBackGoToo() throws {
        let clean = try Self.stored(SettingsCodec.encode(Self.rider))
        for old in [["commutes": [Any]()], ["routineHeadsUp": false], ["directionOverride": NSNull()]] as [[String: Any]] {
            let (settings, defaults) = try Self.store(clean.merging(old) { $1 })
            #expect(settings.upgrade())
            let after = try Self.stored(try #require(defaults.data(forKey: Self.key)))
            #expect(NSDictionary(dictionary: after) == NSDictionary(dictionary: clean))
            #expect(!settings.upgrade())
        }
    }

    /// An old copy that can't be read costs none of the settings beside it.
    @Test func aDamagedOldCopyDoesntCostTheSettings() throws {
        var raw = try Self.stored(SettingsCodec.encode(Self.rider))
        raw["schemaVersion"] = 6
        raw["commutes"] = "x"
        raw["directionOverride"] = 5
        let (settings, defaults) = try Self.store(raw)
        #expect(settings.load() == Self.rider)
        #expect(settings.upgrade())
        let after = try Self.stored(try #require(defaults.data(forKey: Self.key)))
        #expect(Set(after.keys).isDisjoint(with: SettingsCodec.retiredKeys))
        #expect(settings.load() == Self.rider)
    }

    /// Nothing this version stores or sends to the watch has an old field.
    @Test func nothingWritesTheOldFieldsAgain() throws {
        var raw = try Self.stored(SettingsCodec.encode(Self.rider))
        raw["schemaVersion"] = 6
        raw.merge(try Self.oldCopy()) { $1 }
        for s in [UserSettings(), Self.rider, SettingsCodec.decode(try Self.data(raw)), DemoData.settingsFromACommute()] {
            #expect(Set(try Self.stored(SettingsCodec.encode(s)).keys).isDisjoint(with: SettingsCodec.retiredKeys))
        }
    }

    /// Woodstock keeps the minutes to each dock and the direction.
    @Test func woodstockKeepsItsDockTimesAndDirection() throws {
        let pair = FixedPair.waterShuttle
        var s = pair.setting(minutes: 6, to: pair.b, in: pair.setting(minutes: 8, to: pair.a, in: UserSettings()))
        s = pair.choosing(.inbound, in: s)
        s.terminals = [pair.a: TerminalTime(typedMinutes: 8), pair.b: TerminalTime(typedMinutes: 6)]
        var raw = try Self.stored(SettingsCodec.encode(s))
        raw["schemaVersion"] = 6
        raw["commutes"] = [Any]()
        let (settings, _) = try Self.store(raw)
        #expect(settings.upgrade())
        let after = settings.load()
        #expect(after == s && pair.shape(after) == after)
        #expect(pair.way(in: after) == .inbound && pair.minutes(to: pair.a, in: after) == 8)
    }

    // MARK: A rider who comes straight from a version with commutes

    /// Schema 2, two commutes: moved in the write that deletes them. The times are the longest to each terminal, the
    /// margin the largest anywhere, and what the settings can't hold is owed.
    static func twoCommutes() throws -> [String: Any] {
        var raw = try oldCopy([DemoData.commute, second])
        raw["schemaVersion"] = 2
        raw["browseRoute"] = ["region": "sfbay", "from": TripWiring.work, "to": TripWiring.home]
        raw["browseMarginMinutes"] = 5
        raw["estimateFromLocation"] = true
        raw["clock"] = "h24"
        return raw
    }

    @Test func aRiderFromAVersionWithCommutesIsMovedFirst() throws {
        let (settings, defaults) = try Self.store(try Self.twoCommutes())
        let read = settings.load()
        #expect(settings.upgrade())
        let upgraded = try #require(defaults.data(forKey: Self.key))
        #expect(Set(try Self.stored(upgraded).keys).isDisjoint(with: SettingsCodec.retiredKeys))
        let s = settings.load()
        #expect(s == read, "stored as every reader already read it")
        #expect(s.schemaVersion == UserSettings.currentSchema && s.clock == .h24 && s.useLocation)
        #expect(
            s.terminals == [
                TripWiring.home: TerminalTime(typedMinutes: 12, ownTime: true), TripWiring.work: TerminalTime(typedMinutes: 40),
                "oakland": TerminalTime(typedMinutes: 25, drove: true, gettingThere: GettingThere.drive.rawValue),
            ])
        #expect(s.bufferMinutes == 8 && s.gettingThere == GettingThere.walk.rawValue && s.gettingThereAsked)
        #expect(s.seed == TripPair(from: TripWiring.home, to: TripWiring.work))
        let owed = try #require(s.pendingTripMigration)
        #expect(owed.entries.map(\.from) == [TripWiring.home, TripWiring.work] && owed.setupShown)
        #expect(owed.notes == [TripSetup.headsUpRetired])
        #expect(owed.dropped.contains("walkSamples") && owed.dropped.contains("commute oakland ⇄ \(TripWiring.work)"))
        #expect(!settings.upgrade())
        #expect(defaults.data(forKey: Self.key) == upgraded)
    }

    @Test func aSingleCommuteFromSchema1IsMovedFirst() throws {
        let (settings, defaults) = try Self.store(["commute": try #require(try Self.json([DemoData.commute]) as? [Any])[0]])
        #expect(settings.upgrade())
        #expect(Set(try Self.stored(try #require(defaults.data(forKey: Self.key))).keys).isDisjoint(with: SettingsCodec.retiredKeys))
        let s = settings.load()
        #expect(s.seed == TripPair(from: TripWiring.home, to: TripWiring.work) && s.pendingTripMigration?.entries.count == 2)
        #expect(s.terminals[TripWiring.home]?.typedMinutes == 12 && s.terminals[TripWiring.work]?.typedMinutes == 15)
    }

    /// A saved commute no step could read is never deleted: the store keeps every byte, and the next version can try.
    @Test func aCommuteThatCantBeReadIsLeftAlone() throws {
        var damaged = try Self.twoCommutes()
        damaged["commutes"] = [try #require(try Self.json([DemoData.commute]) as? [Any])[0], ["id": "second"]]
        for raw in [damaged, ["commute": ["id": "x"]], ["commute": "x"], ["schemaVersion": 2, "commutes": "x"]] {
            let (settings, defaults) = try Self.store(raw)
            let before = try #require(defaults.data(forKey: Self.key))
            #expect(!settings.upgrade())
            #expect(defaults.data(forKey: Self.key) == before)
            #expect(SettingsCodec.read(before) == nil)
        }
    }

    /// Builds 1 and 2 (from before trips) save over newer settings without the fields they don't know, under the number
    /// they read. What they wrote is moved again.
    @Test func settingsABuildFromBeforeTripsSavedOverAreMovedAgain() throws {
        let known = [
            "browseRoute", "browsing", "browseAccessMinutes", "browseMarginMinutes", "clock", "reminderSound", "shareRouteCounts",
            "showInMenuBar", "showInDock", "estimateFromLocation", "browseTravelMode", "waveMotion", "schemaVersion",
        ]
        let kept = try Self.stored(SettingsCodec.encode(Self.rider)).filter { known.contains($0.key) }
        #expect(kept["schemaVersion"] as? Int == UserSettings.currentSchema)
        let (settings, _) = try Self.store(kept.merging(try Self.oldCopy([Self.second])) { $1 })
        #expect(settings.upgrade())
        let s = settings.load()
        #expect(s.seed == TripPair(from: "oakland", to: TripWiring.work))
        #expect(s.terminals["oakland"]?.typedMinutes == 25 && s.terminals[TripWiring.work]?.typedMinutes == 40)
        #expect(s.bufferMinutes == 8 && s.clock == .h24)
        #expect(!settings.upgrade())
    }

    // MARK: Left alone

    /// Settings that can't be read, and a newer version's, stay byte for byte.
    @Test func otherStoredSettingsAreNotRewritten() throws {
        var newer = try Self.stored(SettingsCodec.encode(Self.rider)).merging(try Self.oldCopy()) { $1 }
        newer["schemaVersion"] = UserSettings.currentSchema + 1
        newer["unknown"] = "kept"
        let blobs = [Data("not json".utf8), Data(#"{"schemaVersion":6,"clock":3,"commutes":[]}"#.utf8), try Self.data(newer)]
        for data in blobs {
            let (settings, defaults) = try Self.store([:])
            defaults.set(data, forKey: Self.key)
            #expect(!settings.upgrade())
            #expect(defaults.data(forKey: Self.key) == data)
        }
        #expect(SettingsCodec.decode(try Self.data(newer)).terminals == Self.rider.terminals)
        let (empty, defaults) = try Self.store([:])
        defaults.removeObject(forKey: Self.key)
        #expect(!empty.upgrade(), "nothing stored")
        #expect(defaults.data(forKey: Self.key) == nil)
    }

    // MARK: Where it runs

    /// The phone's and the watch's apps upgrade before they read anything; what an older phone sends the watch is read
    /// and never stored as it came. Widgets, complications and intents only read.
    @Test func theAppsUpgradeBeforeTheyRead() throws {
        func code(_ path: String) throws -> String { HereSourceChecks.code(try HereSourceChecks.read(path)) }
        let app = try code("WhenBoat/App/AppModel.swift")
        let watch = try code("WhenBoatWatch/WatchApp.swift")
        for (text, first) in [(app, "settingsStore.load()"), (watch, "recompute()")] {
            let start = try #require(text.range(of: "init(")).lowerBound
            let upgrade = try #require(text.range(of: "settingsStore.upgrade()", range: start..<text.endIndex))
            let read = try #require(text.range(of: first, range: start..<text.endIndex))
            #expect(upgrade.lowerBound < read.lowerBound, "\(first)")
        }
        #expect(watch.contains("if let sent = SettingsCodec.read(data) { settingsStore.save(sent) }"))
        for folder in ["WhenBoatWidgets", "WhenBoatWatchWidgets", "WoodstockWidgets", "Shared", "Woodstock"] {
            for file in HereSourceChecks.swiftFiles(under: folder) {
                let text = try code(file)
                #expect(!text.contains(".upgrade()") && !text.contains("settingsStore.save("), "\(file)")
            }
        }
    }
}

/// What the move from commutes still owes once the old copy is deleted: the seeded trips, until they are in the device
/// file, and the one-time note's list, until the rider has closed it
/// (docs/domain/commute-model.md#the-old-copy-is-deleted).
@Suite("Settings: what the move from commutes still owes")
struct OwedTripsTests {
    /// A phone's two stores, and its start as `AppModel.init` and `startTrips` make it.
    struct Phone {
        let settings: SettingsStore
        let defaults: UserDefaults
        let file = TripWiring.temp(TripDevice.self)
        var now = TripWiring.morning

        init(_ raw: [String: Any]) throws { (settings, defaults) = try SettingsUpgradeTests.store(raw) }

        @discardableResult
        func start(timeZone: String? = TripWiring.zone) -> (settings: UserSettings, device: TripDevice, note: TripSetup.Note?) {
            settings.upgrade()
            var s = settings.load()
            var device = file.load() ?? TripDevice()
            guard let owed = s.pendingTripMigration else { return (s, device, nil) }
            let note = TripSetup.Note.make(owed, woodstock: false) { $0 }
            s.pendingTripMigration = owed.settled(in: &device, now: now, timeZone: timeZone, hasNote: note != nil) { file.save($0) }
            settings.save(s)
            return (s, device, note)
        }

        func change(_ change: (inout UserSettings) -> Void) {
            var s = settings.load()
            change(&s)
            settings.save(s)
        }

        /// The stored settings as text, to look for what must be gone.
        var text: String { defaults.data(forKey: SettingsUpgradeTests.key).flatMap { String(data: $0, encoding: .utf8) } ?? "" }
        var trips: [String] { (file.load()?.trips ?? []).map { "\($0.from)>\($0.to)" } }
    }

    static let seeded = ["\(TripWiring.home)>\(TripWiring.work)", "\(TripWiring.work)>\(TripWiring.home)"]
    static let minutes = [TripWiring.home: 12, TripWiring.work: 40, "oakland": 25]

    /// The trips and the answered setup are stored in the first start, and only the note's list stays.
    @Test func theFirstStartStoresTheTrips() throws {
        let phone = try Phone(try SettingsUpgradeTests.twoCommutes())
        let first = phone.start()
        #expect(phone.trips.sorted() == Self.seeded.sorted())
        #expect(phone.file.load()?.setup.askedAt == phone.now, "location was on: the first question isn't asked again")
        #expect(first.settings.pendingTripMigration?.entries == [] && first.settings.pendingTripMigration?.setupShown == false)
        #expect(first.note?.message.contains("your commute between oakland and \(TripWiring.work)") == true)
    }

    /// The note is the only place that names a commute that wasn't kept, so it shows again until it is closed: the
    /// first question can cover it. Closing it deletes the list.
    @Test func theNotesListStaysUntilTheNoteIsClosed() throws {
        let phone = try Phone(try SettingsUpgradeTests.twoCommutes())
        let first = phone.start()
        let second = phone.start()
        #expect(first.note != nil && second.note == first.note)
        #expect(phone.trips.count == 2, "never doubled")
        phone.change { $0.pendingTripMigration = $0.pendingTripMigration?.noteClosed }
        #expect(phone.settings.load().pendingTripMigration == nil)
        #expect(!phone.text.contains("⇄") && !phone.text.contains("dropped"))
        let third = phone.start()
        #expect(third.note == nil && third.settings.terminals.mapValues(\.typedMinutes) == Self.minutes)
    }

    /// The device file can't be written: what it should hold stays owed, and the next start stores it.
    @Test func aFailedWriteKeepsTheTripsOwed() throws {
        let phone = try Phone(try SettingsUpgradeTests.twoCommutes())
        try TripFileStoreTests.onFullDisk(phone.file) {
            let failed = phone.start()
            #expect(failed.device.trips.count == 2, "the app answers from memory")
            #expect(!phone.file.exists)
            let owed = try #require(phone.settings.load().pendingTripMigration)
            #expect(owed.entries.count == 2 && owed.setupShown)
            // The note is closed meanwhile: only its list goes.
            phone.change { $0.pendingTripMigration = $0.pendingTripMigration?.noteClosed }
            #expect(!phone.text.contains("⇄"))
            #expect(phone.start().note == nil)
            #expect(phone.settings.load().pendingTripMigration?.entries.count == 2)
        }
        let after = phone.start()
        #expect(phone.trips.sorted() == Self.seeded.sorted() && phone.file.load()?.setup.askedAt != nil)
        #expect(phone.settings.load().pendingTripMigration == nil)
        #expect(after.settings.terminals.mapValues(\.typedMinutes) == Self.minutes && after.settings.bufferMinutes == 8)
    }

    /// The app ended after the trips were stored and before the settings said so.
    @Test func tripsStoredTwiceAreNotDoubled() throws {
        let phone = try Phone(try SettingsUpgradeTests.twoCommutes())
        let owed = try #require(
            SettingsCodec.decode(try SettingsUpgradeTests.data(try SettingsUpgradeTests.twoCommutes())).pendingTripMigration)
        phone.start()
        phone.change { $0.pendingTripMigration = owed }
        phone.start()
        #expect(phone.trips.count == 2 && phone.settings.load().pendingTripMigration?.entries == [])
    }

    /// No timetable yet, so no time zone to date the trips in: they wait, and the answered setup doesn't.
    @Test func withNoTimetableTheTripsWait() throws {
        let phone = try Phone(try SettingsUpgradeTests.twoCommutes())
        phone.start(timeZone: nil)
        #expect(phone.trips.isEmpty && phone.file.load()?.setup.askedAt != nil)
        #expect(phone.settings.load().pendingTripMigration?.entries.count == 2)
        phone.start()
        #expect(phone.trips.count == 2 && phone.settings.load().pendingTripMigration?.entries == [])
    }

    /// `Forget my trips` and Reset forget the trips still owed: no later start brings them back.
    @Test func forgottenTripsAreNotOwed() throws {
        let phone = try Phone(try SettingsUpgradeTests.twoCommutes())
        try TripFileStoreTests.onFullDisk(phone.file) {
            phone.start()
            phone.change { $0.pendingTripMigration = $0.pendingTripMigration?.tripsForgotten }
        }
        let after = phone.start()
        #expect(phone.trips.isEmpty && after.device.trips.isEmpty)
        #expect(after.note != nil, "the note is still to be read")
        #expect(after.settings.terminals.mapValues(\.typedMinutes) == Self.minutes, "the times stay")

        let reset = try Phone(try SettingsUpgradeTests.twoCommutes())
        try TripFileStoreTests.onFullDisk(reset.file) { reset.start() }
        reset.settings.reset()
        #expect(reset.start().settings == UserSettings() && reset.trips.isEmpty)
        #expect(!reset.text.contains("⇄"))
    }

    /// Nothing to say, nothing owed.
    @Test func aRiderWithNoCommuteOwesNothingAfterTheFirstStart() throws {
        let phone = try Phone(["schemaVersion": 2, "browsing": true, "browseAccessMinutes": 14, "commutes": [Any]()])
        let first = phone.start()
        #expect(first.note == nil && phone.settings.load().pendingTripMigration == nil)
        #expect(first.settings.carriedMinutes == 14)
    }

    /// The app does what `Phone` does here, and both apps' notes close through it.
    @Test func theAppSettlesClosesAndForgets() throws {
        let trip = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/App/AppModel+Trip.swift"))
        func body(_ name: String) throws -> Substring {
            let start = try #require(trip.range(of: "func \(name)() {")).upperBound
            return trip[start...].prefix(900)
        }
        let start = try body("startTrips")
        #expect(start.contains("settings.pendingTripMigration = pending.settled("))
        #expect(start.contains("hasNote: migrationNote != nil") && start.contains("{ deviceStore.save($0) }"))
        #expect(try body("closeMigrationNote").contains("settings.pendingTripMigration = settings.pendingTripMigration?.noteClosed"))
        let forget = try body("forgetTrips")
        let owed = try #require(forget.range(of: "settings.pendingTripMigration = settings.pendingTripMigration?.tripsForgotten"))
        let saved = try #require(forget.range(of: "saveDevice(erases: true)"))
        #expect(owed.lowerBound < saved.lowerBound)
        for app in ["WhenBoat/App/WhenBoatApp.swift", "Woodstock/App/WoodstockApp.swift"] {
            #expect(HereSourceChecks.code(try HereSourceChecks.read(app)).contains("set: { if !$0 { model.closeMigrationNote() } }"))
        }
    }
}
