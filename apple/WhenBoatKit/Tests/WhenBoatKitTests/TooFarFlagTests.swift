import Foundation
import Testing

@testable import WhenBoatKit

// The too-far flag (docs/domain/travel-time.md "The too-far flag") against
// service/fixtures/flag/cases.json, and the files it lives in.

extension Fixtures {
    static func flag(_ any: Any?) -> TooFarFlag? {
        guard let f = any as? [String: Any] else { return nil }
        guard let way = TravelMode(rawValue: f["way"] as! String), let taken = date(f["takenAt"]) else { return nil }
        return TooFarFlag(terminal: f["terminal"] as! String, way: way, takenAt: taken, v: f["v"] as! Int)
    }
}

@Suite("Too-far flag")
struct TooFarFlagFixtureTests {
    nonisolated(unsafe) static let doc = Fixtures.json("flag/cases.json")

    @Test(arguments: Fixtures.ids(doc["read"]))
    func read(_ id: String) throws {
        let c = Fixtures.find(Self.doc["read"], id)
        let raw = c["flag"] as? [String: Any]
        // A way this reader doesn't know decodes to nothing: the flag is ignored.
        let flag = Fixtures.flag(raw)
        let mode = (c["mode"] as? String).flatMap(TravelMode.init(rawValue:))
        let got = TooFarFlag.tooFar(flag, terminal: c["terminal"] as! String, mode: mode, now: try #require(Fixtures.date(c["now"])))
        if let e = c["expect"] as? [String: Any] {
            let far = try #require(got)
            #expect(far.mode.rawValue == e["mode"] as? String)
            #expect(Fixtures.millis(far.until) == Fixtures.millis(Fixtures.date(e["until"])))
            #expect(far.demo == TravelDemo.none)
        } else {
            #expect(got == nil, "\(id)")
        }
        #expect((got != nil) == (c["liveActivityEnds"] as! Bool))
        if let flag, let mode {
            let now = try #require(Fixtures.date(c["now"]))
            #expect(LiveActivityRun.endsForTooFar(flag, from: c["terminal"] as! String, mode: mode, now: now) == (got != nil))
        }
    }

    @Test(arguments: StyledCase.all(Fixtures.ids(doc["surfaces"])))
    func surface(_ sc: StyledCase) throws {
        let c = Fixtures.find(Self.doc["surfaces"], sc.id)
        let s = Fixtures.json("scenarios/\(c["scenario"] as! String).json")
        let like = Fixtures.json("scenarios/\(c["like"] as! String).json")["expect"] as! [String: Any]
        let board = Fixtures.decode(DepartureBoard.self, s["board"]!)
        let now = try #require(Fixtures.date(c["now"]))
        var plan = Fixtures.scenarioPlan(s)
        plan.tooFar = TooFarFlag.tooFar(
            Fixtures.flag(c["flag"]), terminal: board.from.id, mode: TravelMode(rawValue: c["mode"] as! String), now: now)
        let a = Engine.answer(board: board, now: now, plan: plan, deviceTimeZone: s["deviceTimeZone"] as! String, style: sc.style)
        #expect(a.state.rawValue == like["state"] as! String)
        let t = (like["text"] as! [String: Any])[sc.style.rawValue] as! [String: Any]
        #expect(a.text.headline == t["headline"] as! String)
        #expect(a.text.detail == t["detail"] as! String)
        #expect(a.text.next == t["next"] as? String)
        #expect(a.spoken == (like["spoken"] as! [String: String])[sc.style.rawValue])
        #expect(a.primary?.sailing.id == (like["primary"] as? [String: Any])?["sailingId"] as? String)
    }

    @Test(arguments: Fixtures.ids(doc["write"]))
    func write(_ id: String) throws {
        let c = Fixtures.find(Self.doc["write"], id)
        let got = TooFarFlag.next(
            Fixtures.flag(c["prev"]), locationOn: c["locationOn"] as! Bool, terminal: c["terminal"] as! String,
            mode: (c["mode"] as? String).flatMap(TravelMode.init(rawValue:)), tooFar: c["tooFar"] as! Bool,
            now: try #require(Fixtures.date(c["now"])))
        let e = c["expect"] as! [String: Any]
        switch e["action"] as! String {
        case "keep": #expect(got == .keep, "\(id)")
        case "clear": #expect(got == .clear, "\(id)")
        default: #expect(got == .write(try #require(Fixtures.flag(e["flag"]))), "\(id)")
        }
    }
}

@Suite("Too-far flag file")
struct TooFarFlagFileTests {
    @Test func holdsNothingButTerminalWayAndTime() throws {
        let flag = TooFarFlag(terminal: "alameda-seaplane", way: .walk, takenAt: Date(timeIntervalSince1970: 1_800_000_000))
        let json = try #require(String(data: JSONEncoder.wb.encode(flag), encoding: .utf8))
        #expect(json == #"{"takenAt":"2027-01-15T08:00:00Z","terminal":"alameda-seaplane","v":1,"way":"walk"}"#)
    }

    @Test func savesOutsideBackupsAndReadsBack() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("flag-\(UUID().uuidString)")
        defer { try? FileManager.default.removeItem(at: dir) }
        let store = TripFileStore<TooFarFlag>(url: dir.appendingPathComponent(TripFiles.tooFarFlagFile))
        let flag = TooFarFlag(terminal: "sf-ferry-building", way: .bike, takenAt: Date(timeIntervalSince1970: 1_800_000_000))
        store.save(flag)
        #expect(store.load() == flag)
        #expect(store.isExcludedFromBackup)
    }

    @Test func aWayThisReaderDoesNotKnowIsNoFlag() throws {
        let json = #"{"takenAt":"2027-01-15T08:00:00Z","terminal":"x","v":1,"way":"scooter"}"#
        #expect((try? JSONDecoder.wb.decode(TooFarFlag.self, from: Data(json.utf8))) == nil)
    }
}

@Suite("Too-far flag on the surfaces without location")
struct TooFarFlagSurfaceTests {
    static let now = IntentAnswersTests.now

    static func flag(_ from: String, _ way: TravelMode = .walk, age: TimeInterval = 60) -> TooFarFlag {
        TooFarFlag(terminal: from, way: way, takenAt: now.addingTimeInterval(-age))
    }

    @Test func aFreshFlagGivesNoLeaveTime() throws {
        var i = IntentAnswersTests.inputs()
        let usual = try #require(i.shown)
        #expect(usual.answer.state == .leave)
        i.tooFarFlag = Self.flag(usual.from.id)
        let s = try #require(i.shown)
        #expect(s.answer.state == .untimed && s.answer.tooFar)
        #expect(s.answer.text.headline.hasPrefix("Departs in "))
        #expect(s.absoluteTitle.hasPrefix("Departs at "))
        #expect(s.ferry == nil)
        #expect(s.answer.footnote.first?.text == "Too far to walk from here")
        let said = IntentAnswers.whenToLeave(i).dialog.full
        #expect(said.contains("Departs in ") && !said.lowercased().contains("leave"), "\(said)")
        #expect(s.plan.tooFar?.until == Self.now.addingTimeInterval(540))
    }

    @Test func aStaleOrForeignFlagChangesNothing() throws {
        let usual = try #require(IntentAnswersTests.inputs().shown)
        for flag in [
            Self.flag(usual.from.id, age: 600), Self.flag(usual.to.id), Self.flag(usual.from.id, .bike),
        ] {
            var i = IntentAnswersTests.inputs()
            i.tooFarFlag = flag
            let s = try #require(i.shown)
            #expect(s.answer.state == usual.answer.state && s.answer.text == usual.answer.text)
        }
    }

    @Test func theWayIsTheTerminalsOwnElseTheDefault() {
        var settings = UserSettings()
        #expect(TooFarFlag.way(settings: settings, from: "x") == .walk)
        settings.gettingThere = GettingThere.bike.rawValue
        #expect(TooFarFlag.way(settings: settings, from: "x") == .bike)
        settings.gettingThere = GettingThere.drive.rawValue
        #expect(TooFarFlag.way(settings: settings, from: "x") == nil)
        settings.gettingThere = GettingThere.walk.rawValue
        settings.terminals["x"] = TerminalTime(gettingThere: GettingThere.other.rawValue)
        #expect(TooFarFlag.way(settings: settings, from: "x") == nil)
    }

    @Test func aCountdownToThisTerminalEndsOnlyWhileTheFlagCounts() {
        let f = Self.flag("sf-ferry-building")
        #expect(LiveActivityRun.endsForTooFar(f, from: "sf-ferry-building", mode: .walk, now: Self.now))
        #expect(!LiveActivityRun.endsForTooFar(f, from: "sf-ferry-building", mode: .bike, now: Self.now))
        #expect(!LiveActivityRun.endsForTooFar(f, from: "alameda-seaplane", mode: .walk, now: Self.now))
        #expect(!LiveActivityRun.endsForTooFar(f, from: "sf-ferry-building", mode: .walk, now: Self.now.addingTimeInterval(540)))
        #expect(!LiveActivityRun.endsForTooFar(nil, from: "sf-ferry-building", mode: .walk, now: Self.now))
    }
}
