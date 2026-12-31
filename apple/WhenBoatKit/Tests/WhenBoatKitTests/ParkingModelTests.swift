import Foundation
import Testing

@testable import WhenBoatKit

private let link = "/v1/regions/sfbay/parking"
private let off = #"{"status":"off","synthetic":false,"readings":[]}"#
private let live = #"""
    {"status":"live","synthetic":true,"readings":[{"lot":"demo-lot","spaceType":"general","countType":"openSpaces",
     "value":32,"effectiveCapacity":100,"interval":{"start":"2026-12-07T16:40:00-08:00","end":"2026-12-07T16:44:00-08:00"},
     "liveUntil":"2026-12-07T16:54:00-08:00"}]}
    """#

/// Mondays, counted by the hour from 4 PM: full from 5:40 PM.
private let usual = #"""
    ,"usual":{"synthetic":true,"profiles":[{"lot":"demo-lot","days":[1],"from":"2026-10-05","to":"2026-11-30","daysCounted":8,
     "notOn":[],"start":"16:00","stepMinutes":60,"levels":[70,84,98,60]}]}}
    """#

/// An invented lot, free on Mondays, at the demo's FROM terminal.
private func body(_ counts: String = off, terminal: String = "sf-ferry-building") -> String {
    #"""
    {"apiVersion":1,"region":"sfbay","timeZone":"America/Los_Angeles","lots":[{"id":"demo-lot","terminal":"\#(terminal)",
     "spaces":{"cars":100,"ev":10,"ada":null,"motorcycles":null},"rules":[{"from":"2026-12-01","until":null,
     "paid":[{"days":[2,3,4],"start":"06:00","end":"16:00","hourlyCents":75,"dailyCents":300,"mobileFeeCents":35}],
     "unknownOn":[]}],"pay":{"machine":true,"app":"ParkDemo","text":{"word":"PARK","to":"00000","zone":"DEMO"}},
     "source":{"name":"Demo City","url":"https://example.com/parking","checked":"2026-12-01"}}],
     "live":\#(counts)}
    """#
}

private func document(_ json: String, etag: String? = "\"p\"") -> DocumentReply { .document(Data(json.utf8), etag: etag) }

/// A wall clock and a forward-only one that move together, and a sleep that
/// ends when the test moves them far enough.
private final class Time: @unchecked Sendable {
    private let lock = NSLock()
    private var elapsed: TimeInterval = 0
    /// How far the device's clock was moved apart from the time that passed.
    private var moved: TimeInterval = 0
    private(set) var sleeping = 0

    var uptime: TimeInterval { lock.withLock { elapsed } }
    var now: Date { lock.withLock { DemoData.screenshotInstant.addingTimeInterval(elapsed + moved) } }
    var clock: WBClock { WBClock { [self] in now } }
    func move(clockBy seconds: TimeInterval) { lock.withLock { moved += seconds } }
    func advance(_ seconds: TimeInterval) { lock.withLock { elapsed += seconds } }
    func sleep(_ seconds: TimeInterval) async throws {
        let end = uptime + seconds
        lock.withLock { sleeping += 1 }
        defer { lock.withLock { sleeping -= 1 } }
        while uptime < end { try await Task.sleep(for: .milliseconds(1)) }
    }
}

/// Answers every request with `reply`, held back while `held`.
private actor Server {
    var reply: DocumentReply
    private(set) var etags: [String?] = []
    private var held = false
    init(_ reply: DocumentReply) { self.reply = reply }
    func answer(_ next: DocumentReply) { reply = next }
    func hold(_ on: Bool) { held = on }
    func get(_ etag: String?) async -> DocumentReply {
        etags.append(etag)
        while held, !Task.isCancelled { try? await Task.sleep(for: .milliseconds(1)) }
        return Task.isCancelled ? .failed : reply
    }
}

/// When `/parking` is asked for, and what becomes of the saved copy
/// (docs/flows/parking.md, "Ask for the whole region").
@MainActor
@Suite("Parking: the request and the saved copy")
struct ParkingRequestTests {
    private let time = Time()
    private let store = SnapshotStore(
        directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-parking-\(UUID().uuidString)"))

    private func model(_ server: Server) -> ParkingModel {
        ParkingModel(
            store: store, clock: time.clock, uptime: { [time] in time.uptime }, sleep: { [time] in try await time.sleep($0) },
            fetch: { _, etag in await server.get(etag) })
    }

    /// Waits until the model sleeps after `count` requests, and that no more come.
    private func settled(_ server: Server, _ count: Int, _ why: Comment? = nil, at place: SourceLocation = #_sourceLocation) async throws {
        for _ in 0..<2000 {
            if await server.etags.count >= count, time.sleeping > 0 { break }
            try await Task.sleep(for: .milliseconds(1))
        }
        try await Task.sleep(for: .milliseconds(20))
        #expect(await server.etags.count == count, why, sourceLocation: place)
    }

    @Test func rulesAreAskedForEverySixHours() async throws {
        let server = Server(document(body()))
        let parking = model(server)
        parking.ask(from: link)
        try await settled(server, 1)
        #expect(store.parking == parking.saved, "kept on the device")
        await server.answer(.confirmed)
        time.advance(ParkingModel.rulesEvery - 1)
        try await settled(server, 1)
        time.advance(1)
        try await settled(server, 2)
        #expect(await server.etags == [nil, "\"p\""])
        #expect(parking.saved?.fetchedAt == time.now, "a 304 confirms the copy")
        time.advance(ParkingModel.rulesEvery - 1)
        try await settled(server, 2)
    }

    @Test func aSourceOfCountsIsAskedEveryTwoMinutes() async throws {
        let server = Server(document(body(live)))
        let parking = model(server)
        parking.ask(from: link)
        try await settled(server, 1)
        time.advance(ParkingModel.liveEvery)
        try await settled(server, 2)
        // A failure waits five minutes, with live counts too.
        await server.answer(.failed)
        time.advance(ParkingModel.liveEvery)
        try await settled(server, 3)
        time.advance(ParkingModel.retry - 1)
        try await settled(server, 3)
        time.advance(1)
        try await settled(server, 4)
    }

    @Test func nothingIsAskedWithoutALink() async throws {
        let server = Server(document(body()))
        let parking = model(server)
        parking.ask(from: nil)
        try await Task.sleep(for: .milliseconds(20))
        #expect(await server.etags.isEmpty)
        parking.ask(from: link)
        try await settled(server, 1)
        parking.ask(from: nil)
        parking.ask(from: link)
        try await settled(server, 1, "away and back with a fresh copy")
    }

    @Test func aFailureOrAnUnreadableDocumentKeepsTheCopyAndWaitsFiveMinutes() async throws {
        let server = Server(document(body()))
        let parking = model(server)
        parking.ask(from: link)
        try await settled(server, 1)
        let kept = try #require(parking.saved)
        await server.answer(.failed)
        time.advance(ParkingModel.rulesEvery)
        try await settled(server, 2)
        await server.answer(document(body().replacingOccurrences(of: "2026-12-01\"}", with: "soon\"}")))
        time.advance(ParkingModel.retry - 1)
        try await settled(server, 2)
        time.advance(1)
        try await settled(server, 3)
        #expect(parking.saved == kept)
        #expect(store.parking == kept)
        time.advance(ParkingModel.retry)
        try await settled(server, 4)
    }

    @Test func aServiceWithoutParkingDropsTheCopy() async throws {
        let server = Server(document(body()))
        let parking = model(server)
        var changes = 0
        parking.onChange = { changes += 1 }
        parking.ask(from: link)
        try await settled(server, 1)
        await server.answer(.gone)
        time.advance(ParkingModel.rulesEvery)
        try await settled(server, 2)
        #expect(parking.saved == nil)
        #expect(store.parking == nil)
        #expect(changes == 2)
    }

    @Test func aCopyFromTheFutureIsAskedForAgain() async throws {
        let server = Server(document(body()))
        let parking = model(server)
        parking.ask(from: link)
        try await settled(server, 1)
        parking.ask(from: nil)
        time.move(clockBy: -3600)
        parking.ask(from: link)
        try await settled(server, 2)
        #expect(parking.saved?.fetchedAt == time.now)
    }

    @Test func aRequestCutShortIsMadeAgainOnTheWayBack() async throws {
        let server = Server(document(body()))
        await server.hold(true)
        let parking = model(server)
        parking.ask(from: link)
        while await server.etags.isEmpty { try await Task.sleep(for: .milliseconds(1)) }
        parking.ask(from: nil)
        await server.hold(false)
        parking.ask(from: link)
        try await settled(server, 2)
        #expect(parking.saved != nil)
    }

    /// Reset drops the copy, a late answer doesn't bring it back, and the screen asks again.
    @Test func resetClearsTheCopy() async throws {
        let server = Server(document(body()))
        let parking = model(server)
        parking.ask(from: link)
        try await settled(server, 1)
        await server.answer(.failed)
        parking.reset()
        #expect(parking.saved == nil)
        #expect(store.parking == nil)
        try await settled(server, 2)
        #expect(await server.etags == [nil, nil], "without the old copy's ETag")
        #expect(parking.saved == nil)
    }

    @Test func theCopyOutlivesTheAppAndStaysOutOfBackups() async throws {
        let server = Server(document(body()))
        let first = model(server)
        first.ask(from: link)
        try await settled(server, 1)
        first.ask(from: nil)
        store.invalidate()
        #expect(model(server).saved?.doc == first.saved?.doc)
        #expect(store.isExcludedFromBackup)
    }

    @Test func aDocumentTheEngineCannotReadIsRefused() {
        let good = body(live)
        #expect(ParkingDoc.read(Data(good.utf8)) != nil)
        let bad = [
            "<html>", good.replacingOccurrences(of: "America/Los_Angeles", with: "Bay"),
            good.replacingOccurrences(of: "https://example.com", with: "javascript:"),
            good.replacingOccurrences(of: "\"06:00\"", with: "\"6\""), good.replacingOccurrences(of: "\"16:00\"", with: "\"24:00\""),
            good.replacingOccurrences(of: "[2,3,4]", with: "[]"), good.replacingOccurrences(of: "[2,3,4]", with: "[8]"),
            good.replacingOccurrences(of: "\"from\":\"2026-12-01\"", with: "\"from\":\"2026-13-01\""),
            good.replacingOccurrences(of: "2026-12-07T16:54:00-08:00", with: "later"),
        ]
        for json in bad { #expect(ParkingDoc.read(Data(json.utf8)) == nil, "\(json)") }
    }

    /// The request over HTTP: the manifest's link, the ETag, and what each status means.
    @Test func theServicesAnswers() async throws {
        let service = FakeService()
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        #expect(await sync.document(link, etag: nil) == .gone)
        service.serveAlerts(Data(body().utf8), at: link)
        guard case .document(let data, let etag) = await sync.document(link, etag: nil) else {
            Issue.record("no document")
            return
        }
        #expect(ParkingDoc.read(data) != nil)
        #expect(await sync.document(link, etag: try #require(etag)) == .confirmed)
        service.answer(link, status: 503)
        #expect(await sync.document(link, etag: etag) == .failed)
        service.offline()
        #expect(await sync.document(link, etag: etag) == .failed)
        #expect(Set(service.log) == [link], "no route, terminal or identifier")
    }

    @Test func theManifestMayListParking() throws {
        let links = ServiceTimetable.links("v1")
        let without = try JSONEncoder.wb.encode(links)
        #expect(try JSONDecoder.wb.decode(Manifest.Links.self, from: without).parking == nil)
        var with = links
        with.parking = link
        #expect(try JSONDecoder.wb.decode(Manifest.Links.self, from: JSONEncoder.wb.encode(with)).parking == link)
    }
}

/// The line for the boat on the panel (docs/flows/parking.md, "Show it only to a rider who drives").
@MainActor
@Suite("Parking: the line")
struct ParkingLineTests {
    private let now = DemoData.screenshotInstant
    private let sf = "sf-ferry-building"

    private func saved(_ json: String) throws -> SavedParking {
        SavedParking(doc: try #require(ParkingDoc.read(Data(json.utf8))), etag: nil, fetchedAt: now)
    }

    private func driving(_ way: String = "drive", _ terminals: [String: TerminalTime] = [:]) -> UserSettings {
        var s = UserSettings()
        s.gettingThere = way
        s.terminals = terminals
        return s
    }

    private func title(_ settings: UserSettings, _ json: String = body()) throws -> String? {
        let (state, dir) = try ArrivalRowTests.demoState(at: now)
        defer { try? FileManager.default.removeItem(at: dir) }
        return Parking.line(state, settings: settings, saved: try saved(json), now: now)?.title
    }

    @Test func onlyARiderWhoDrivesSeesIt() throws {
        #expect(try title(driving()) == "Parking: free today")
        #expect(try title(driving("walk")) == nil)
        // The terminal's own way wins over the default, both ways round.
        #expect(try title(driving("drive", [sf: TerminalTime(gettingThere: "walk")])) == nil)
        #expect(try title(driving("walk", [sf: TerminalTime(gettingThere: "drive")])) == "Parking: free today")
        #expect(try title(driving("drive", [sf: TerminalTime(typedMinutes: 20, ownTime: true)])) == nil)
        #expect(try title(driving("walk", [sf: TerminalTime(typedMinutes: 20, ownTime: true, drove: true)])) == "Parking: free today")
    }

    @Test func onlyAListedLotAndABoatHaveOne() throws {
        #expect(try title(driving(), body(terminal: "alameda-seaplane")) == nil)
        let (state, dir) = try ArrivalRowTests.demoState(at: now)
        defer { try? FileManager.default.removeItem(at: dir) }
        var empty = state
        empty.answer.primary = nil
        #expect(Parking.line(empty, settings: driving(), saved: try saved(body()), now: now) == nil)
    }

    /// The rider reaches the lot before the boat by the margin and the
    /// park-and-walk, so a picked later boat can be past the paid hours.
    @Test func itIsForTheBoatOnThePanel() throws {
        let (state, dir) = try ArrivalRowTests.demoState(at: now)
        defer { try? FileManager.default.removeItem(at: dir) }
        let margin = state.plan.marginMinutes
        // Paid until 5:35 PM on a Monday: the 5:20 is before it; the 6:05 is reached at 6:05 less the margin and the walk.
        let json = body().replacingOccurrences(of: "[2,3,4]", with: "[1]").replacingOccurrences(of: "\"16:00\"", with: "\"17:35\"")
        let copy = try saved(json)
        var settings = driving()
        #expect(Parking.line(state, settings: settings, saved: copy, now: now)?.title == "Parking: $3 a day today")
        let later = try #require(state.board.sailings.first { $0.scheduledDeparture.contains("T18:05") })
        let picked = try #require(state.picking(later.id, now: now))
        #expect(Parking.line(picked, settings: settings, saved: copy, now: now)?.title == "Parking: free after 5:35 PM")
        settings.driverDefaults = DriverDefaults(tableVersion: "tt-test", parking: [sf: 31 - margin], line: [:])
        #expect(Parking.line(picked, settings: settings, saved: copy, now: now)?.title == "Parking: $3 a day today")
    }

    /// After an On my way trip (docs/flows/trip-check.md): the lot is reached
    /// before the boat by the margin and the walk, however late the look is.
    @Test func theQuestionAfterATripRemindsOnlyARiderWhoDroveOnAPaidDay() async throws {
        let scheduled = try #require(WBTime.parse("2026-12-08T16:05:00-08:00"))
        let late = scheduled.addingTimeInterval(-60)
        let copy = SavedParking(doc: try saved(body()).doc, etag: nil, fetchedAt: late)
        func asks(_ settings: UserSettings, _ boat: Date) async -> String? {
            let lot = Parking.tripLot(settings, saved: copy, terminal: sf, scheduled: boat, marginMinutes: 5)
            let trip = TripCheck.Trip(
                scheduled: boat, departure: boat, cancelled: false, stopped: nil, timeZone: "America/Los_Angeles", parking: lot)
            return await TripCheck.make(trip, now: late, style: .h12)?.body
        }
        var settings = driving()
        // Paid until 4:00 PM on a Tuesday, and this lot is reached at 4:00 PM.
        #expect(await asks(settings, scheduled) == nil)
        settings.driverDefaults = DriverDefaults(tableVersion: "tt-test", parking: [sf: 1], line: [:])
        #expect(await asks(settings, scheduled) == "Remember to pay for parking")
        #expect(await asks(driving("walk"), scheduled.addingTimeInterval(-3600)) == nil)
    }

    private func withUsual() -> String { String(body().dropLast()) + usual }

    /// Each boat of a day has the level when the rider gets there; one that can't be taken has none.
    @Test func eachBoatOfTheTimetableHasItsLevel() throws {
        let (state, dir) = try ArrivalRowTests.demoState(at: now)
        defer { try? FileManager.default.removeItem(at: dir) }
        let copy = try saved(withUsual())
        let day = WBTime.localDate(now, state.board.timeZone)
        let rows = state.rows(limit: nil, armed: [], now: now).filter { $0.serviceDate == day }
        let lot = try #require(Parking.timetable(rows, state, settings: driving(), saved: copy, now: now))
        #expect(lot.rows.count == rows.count)
        #expect(lot.demo)
        #expect(zip(rows, lot.rows).allSatisfy { state.canShow($0) || $1 == nil })
        let boat = { (time: String) in rows.firstIndex { $0.sailing.scheduledDeparture.contains(time) } }
        let first = try #require(boat("T17:20"))
        #expect(lot.rows[first]?.label == "Parking: usually almost full")
        let divider = try #require(lot.divider)
        #expect(divider.label == "Lot usually full from 5:40 PM")
        #expect(divider.index == boat("T18:05"))
        #expect(Parking.timetable(rows, state, settings: driving("walk"), saved: copy, now: now) == nil)
    }

    /// From a saved place, the line and the bars go by the place's way, not the terminal's.
    @Test func theLineAndTheBarsFollowASavedPlace() throws {
        let (state, dir) = try ArrivalRowTests.demoState(at: now)
        defer { try? FileManager.default.removeItem(at: dir) }
        let copy = try saved(withUsual())
        let rows = state.rows(limit: nil, armed: [], now: now)
        let home = SavedPlace(id: "home", name: "Home", latE6: 37_800_000, lonE6: -122_400_000)
        func shows(_ settings: UserSettings, _ end: FromEnd?) -> Bool {
            let settings = Parking.settings(settings, from: end, terminal: sf)
            let line = Parking.line(state, settings: settings, saved: copy, now: now) != nil
            #expect((Parking.timetable(rows, state, settings: settings, saved: copy, now: now) != nil) == line)
            return line
        }
        let walk = driving("drive", [sf: TerminalTime(gettingThere: "walk")])
        let drive = driving("walk", [sf: TerminalTime(gettingThere: "drive")])
        #expect(shows(walk, .place(home, mode: .drive, minutes: 20)))
        #expect(!shows(drive, .place(home, mode: .walk, minutes: 20)))
        // The rider's own minutes from a place say no way, whatever they typed for the terminal.
        #expect(!shows(drive, .place(home, mode: .other, minutes: 20)))
        #expect(
            !shows(driving("walk", [sf: TerminalTime(typedMinutes: 20, ownTime: true, drove: true)]), .place(home, mode: .walk, minutes: 9))
        )
        #expect(!shows(walk, .here) && shows(drive, .here) && shows(drive, nil))
    }

    @Test func levelsThatCantBeReadRefuseTheDocument() {
        for (was, bad) in [
            ("\"stepMinutes\":60", "\"stepMinutes\":0"), ("[70,84,98,60]", "[70]"),
            ("\"stepMinutes\":60", "\"stepMinutes\":4"), ("\"stepMinutes\":60", "\"stepMinutes\":61"),
            ("[70,84,98,60]", "[70,101]"), ("[70,84,98,60]", "[-1,84]"), ("[70,84,98,60]", "[70,84.5]"),
            ("\"16:00\",\"stepMinutes\"", "\"22:00\",\"stepMinutes\""),
            ("2026-11-30", "2026-11-31"),
        ] {
            let json = withUsual().replacingOccurrences(of: was, with: bad)
            #expect(json != withUsual())
            #expect(ParkingDoc.read(Data(json.utf8)) == nil, "\(bad)")
        }
        #expect(ParkingDoc.read(Data(withUsual().utf8)) != nil)
    }

    @Test func aLiveCountGivesWayToThePriceAtItsLimit() throws {
        let store = SnapshotStore(
            directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-parking-\(UUID().uuidString)"))
        store.saveParking(try saved(body(live)))
        let model = ParkingModel(store: store, clock: .fixed(now)) { _, _ in .failed }
        let (state, dir) = try ArrivalRowTests.demoState(at: now)
        defer { try? FileManager.default.removeItem(at: dir) }
        model.update(state: state, settings: driving(), listed: true, now: now)
        #expect(model.line?.title == "Parking: 32 spaces open")
        #expect(model.line?.demo == true)
        #expect(model.line?.nextChange == now.addingTimeInterval(60), "its age changes")
        model.update(state: state, settings: driving(), listed: true, now: try #require(WBTime.parse("2026-12-07T16:54:00-08:00")))
        #expect(model.line?.title == "Parking: free today")
        #expect(model.line?.nextChange == nil)
        // A manifest that stops listing it hides the line at once, and the copy stays.
        model.update(state: state, settings: driving(), listed: false, now: now)
        #expect(model.line == nil)
        #expect(!model.listed)
        #expect(model.saved != nil)
    }
}

/// Where the app reads it: the main screen's body only.
@Suite("Parking: only WhenBoat's main screen")
struct ParkingSourceTests {
    @Test func noOtherSurfaceReadsIt() throws {
        let folders = [
            "Shared", "WhenBoatWatch", "WhenBoatWatchWidgets", "WhenBoatWidgets", "Woodstock", "WoodstockWidgets", "WhenBoat/Mac",
            "WhenBoat/Intents",
        ]
        for folder in folders {
            let root = HereSourceChecks.apple.appendingPathComponent(folder)
            let files = try #require(FileManager.default.enumerator(at: root, includingPropertiesForKeys: nil)).compactMap { $0 as? URL }
            for file in files where file.pathExtension == "swift" {
                let text = try String(contentsOf: file, encoding: .utf8)
                for word in ["ParkingLine", "ParkingModel", "SavedParking", ".parking.line", ".parking.saved"] {
                    #expect(!text.contains(word), "\(file.lastPathComponent): \(word)")
                }
            }
        }
    }
}
