import Foundation
import SwiftUI
import Testing

@testable import WhenBoatKit
@testable import WhenBoatUI

private let link = "/v1/regions/sfbay/busy"
private let counts = DemoData.busy(now: DemoData.screenshotInstant)

private func body() -> String { (try? JSONEncoder.wb.encode(counts)).flatMap { String(bytes: $0, encoding: .utf8) } ?? "" }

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

/// When `/busy` is asked for, and what becomes of the saved copy
/// (docs/flows/how-full.md, "Ask for the whole region").
@MainActor
@Suite("How full: the request and the saved copy")
struct BusyRequestTests {
    private let time = Time()
    private let store = SnapshotStore(
        directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-busy-\(UUID().uuidString)"))

    private func model(_ server: Server) -> BusyModel {
        BusyModel(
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

    @Test func theCountsAreAskedForEverySixHours() async throws {
        let server = Server(document(body()))
        let busy = model(server)
        busy.follow(link, shows: true)
        try await settled(server, 1)
        #expect(store.busy == busy.saved, "kept on the device")
        await server.answer(.confirmed)
        time.advance(BusyModel.every - 1)
        try await settled(server, 1)
        time.advance(1)
        try await settled(server, 2)
        #expect(await server.etags == [nil, "\"p\""])
        #expect(busy.saved?.fetchedAt == time.now, "a 304 confirms the copy")
        time.advance(BusyModel.every - 1)
        try await settled(server, 2)
    }

    @Test func nothingIsAskedWithoutALink() async throws {
        let server = Server(document(body()))
        let busy = model(server)
        busy.follow(link, shows: false)
        try await Task.sleep(for: .milliseconds(20))
        #expect(await server.etags.isEmpty)
        busy.follow(link, shows: true)
        try await settled(server, 1)
        busy.follow(link, shows: false)
        busy.follow(link, shows: true)
        try await settled(server, 1, "away and back with a fresh copy")
    }

    @Test func aFailureOrAnUnreadableDocumentKeepsTheCopyAndWaitsFiveMinutes() async throws {
        let server = Server(document(body()))
        let busy = model(server)
        busy.follow(link, shows: true)
        try await settled(server, 1)
        let kept = try #require(busy.saved)
        await server.answer(.failed)
        time.advance(BusyModel.every)
        try await settled(server, 2)
        await server.answer(document(body().replacingOccurrences(of: counts.to, with: "soon")))
        time.advance(BusyModel.retry - 1)
        try await settled(server, 2)
        time.advance(1)
        try await settled(server, 3)
        #expect(busy.saved == kept)
        #expect(store.busy == kept)
        time.advance(BusyModel.retry)
        try await settled(server, 4)
    }

    @Test func aServiceWithoutCountsDropsTheCopy() async throws {
        let server = Server(document(body()))
        let busy = model(server)
        busy.follow(link, shows: true)
        try await settled(server, 1)
        await server.answer(.gone)
        time.advance(BusyModel.every)
        try await settled(server, 2)
        #expect(busy.saved == nil)
        #expect(store.busy == nil)
        // Asked again like any copy, not like a failure.
        time.advance(BusyModel.every - 1)
        try await settled(server, 2)
        time.advance(1)
        try await settled(server, 3)
    }

    @Test func aCopyFromTheFutureIsAskedForAgain() async throws {
        let server = Server(document(body()))
        let busy = model(server)
        busy.follow(link, shows: true)
        try await settled(server, 1)
        busy.follow(link, shows: false)
        time.move(clockBy: -3600)
        busy.follow(link, shows: true)
        try await settled(server, 2)
        #expect(busy.saved?.fetchedAt == time.now)
    }

    @Test func aRequestCutShortIsMadeAgainOnTheWayBack() async throws {
        let server = Server(document(body()))
        await server.hold(true)
        let busy = model(server)
        busy.follow(link, shows: true)
        while await server.etags.isEmpty { try await Task.sleep(for: .milliseconds(1)) }
        busy.follow(link, shows: false)
        await server.hold(false)
        busy.follow(link, shows: true)
        try await settled(server, 2)
        #expect(busy.saved != nil)
    }

    /// Reset drops the copy, a late answer doesn't bring it back, and the screen asks again.
    @Test func resetClearsTheCopy() async throws {
        let server = Server(document(body()))
        let busy = model(server)
        busy.follow(link, shows: true)
        try await settled(server, 1)
        await server.answer(.failed)
        busy.reset()
        #expect(busy.saved == nil)
        #expect(store.busy == nil)
        try await settled(server, 2)
        #expect(await server.etags == [nil, nil], "without the old copy's ETag")
        #expect(busy.saved == nil)
    }

    @Test func theCopyOutlivesTheAppAndStaysOutOfBackups() async throws {
        let server = Server(document(body()))
        let first = model(server)
        first.follow(link, shows: true)
        try await settled(server, 1)
        first.follow(link, shows: false)
        store.invalidate()
        #expect(model(server).saved?.doc == first.saved?.doc)
        #expect(store.isExcludedFromBackup)
    }

    /// Dropped with its ETag, so the next request asks for the whole document.
    @Test func aSavedCopyInAnUnknownTimeZoneIsDropped() async throws {
        var old = counts
        old.timeZone = "Bay/Area"
        store.saveBusy(SavedBusy(doc: old, etag: "\"p\"", fetchedAt: time.now))
        let server = Server(.failed)
        let busy = model(server)
        #expect(busy.saved == nil)
        busy.follow(link, shows: true)
        try await settled(server, 1)
        #expect(await server.etags == [nil])
    }

    /// A manifest that stops listing it hides the people at once; off screen, the copy still shows.
    @Test func onlyAListedDocumentShows() async throws {
        let server = Server(document(body()))
        let busy = model(server)
        busy.follow(link, shows: true)
        try await settled(server, 1)
        #expect(busy.doc == counts)
        busy.follow(link, shows: false)
        #expect(busy.doc == counts)
        busy.follow(nil, shows: true)
        #expect(busy.doc == nil)
        #expect(busy.saved != nil)
    }

    @Test func aDocumentTheEngineCannotReadIsRefused() throws {
        func reads(_ change: (inout BusyDoc) -> Void) throws -> Bool {
            var doc = counts
            change(&doc)
            return BusyDoc.read(try JSONEncoder.wb.encode(doc)) != nil
        }
        #expect(try reads { _ in })
        #expect(try !reads { $0.timeZone = "Bay" })
        #expect(try !reads { $0.to = "2026-13-01" })
        #expect(try !reads { $0.notOn = ["never"] })
        #expect(try !reads { $0.trips[0].departs = "24:00" })
        #expect(try !reads { $0.trips[0].day = 8 })
        #expect(try !reads { $0.trips[0].people.removeLast() })
        #expect(try !reads { $0.trips[0].bikes[0] = -1 })
        #expect(try !reads { $0.trips[0].people[0] = .max })
        #expect(try !reads { $0.trips[0].usualBoat.people = 0 })
        #expect(BusyDoc.read(Data("<html>".utf8)) == nil)
    }

    /// The request over HTTP: the manifest's link and the ETag, and nothing else.
    @Test func theServicesAnswers() async throws {
        let service = FakeService()
        let sync = SyncEngine(config: .init(baseURL: service.baseURL), store: store, session: service.session)
        #expect(await sync.document(link, etag: nil) == .gone)
        service.serveAlerts(Data(body().utf8), at: link)
        guard case .document(let data, let etag) = await sync.document(link, etag: nil) else {
            Issue.record("no document")
            return
        }
        #expect(BusyDoc.read(data) == counts)
        #expect(await sync.document(link, etag: try #require(etag)) == .confirmed)
        #expect(Set(service.log) == [link], "no route, terminal or identifier")
    }

    @Test func theManifestMayListIt() throws {
        var links = ServiceTimetable.links("v1")
        #expect(try JSONDecoder.wb.decode(Manifest.Links.self, from: JSONEncoder.wb.encode(links)).busy == nil)
        links.busy = link
        #expect(try JSONDecoder.wb.decode(Manifest.Links.self, from: JSONEncoder.wb.encode(links)).busy == link)
    }
}

/// The timetable's cell (docs/design/components.md "How full the boat usually is").
@MainActor
@Suite("How full: a row")
struct BusyRowTests {
    private let busier = BusyRow(
        percent: 78, icons: 4, label: "Busier", bikes: "Bike spots often full", spoken: "Usually busier. Bike spots often full")

    private func model() throws -> (SailingRowModel, Labels.TableCells) {
        let (state, dir) = try ArrivalRowTests.demoState(at: DemoData.screenshotInstant)
        defer { try? FileManager.default.removeItem(at: dir) }
        let data = state.rows(limit: nil, armed: [], now: DemoData.screenshotInstant)[0]
        return (data.rowModel(day: nil, arrivals: true), data.cells)
    }

    /// The one order for every platform (docs/design/components.md, Rows): the
    /// likely boat, the lot, how full the boat is, then the reminder.
    @Test func voiceOverHearsTheLevelAfterTheBoatAndTheLot() throws {
        var (row, _) = try model()
        let before = row.spokenLabel
        row.busy = busier
        #expect(row.spokenLabel == before + ". Usually busier. Bike spots often full")
        row.boat = Labels.boat(name: "Argo", people: nil, bikes: nil, lang: "en")
        row.parking = ParkingRows.Row(percent: 92, band: .almost, label: "Parking: usually almost full")
        row.armedAt = "5:00 PM"
        #expect(
            row.spokenLabel == before + ", likely the Argo, Parking: usually almost full. Usually busier. Bike spots often full. "
                + "Reminder set for 5:00 PM")
    }

    /// 345 pt is a 393 pt phone inside its gutters, 272 pt a 320 pt one.
    @Test func theRowFitsItsWidth() throws {
        var (row, cells) = try model()
        func size(_ width: CGFloat, boats: Bool = true) -> CGSize {
            let table = SailingTable(arrivals: true, boats: boats, busy: true, lang: "en")
            return ImageRenderer(content: SailingTableRow(row, cells: cells, table: table).frame(width: width)).nsImage?.size ?? .zero
        }
        row.busy = BusyRow(percent: 20, icons: 1, label: nil, bikes: nil, spoken: "Usually has room")
        #expect(size(345, boats: false).height == WB.Metric.rowHeight, "people alone make no row taller")
        row.boat = Labels.boat(name: "Mare Island", people: 330, bikes: 10, lang: "en")
        #expect(size(345).height < 64)
        row.busy = busier
        for width in [345, 272] as [CGFloat] {
            #expect(size(width).width == width)
            #expect(size(width).height < 104, "\(size(width))")
        }
    }

    @Test func theHeadNamesTheBoatOrThePeople() {
        #expect(SailingTable(arrivals: true, boats: true, busy: true, lang: "en").boatHead == "table.boat")
        #expect(SailingTable(arrivals: true, boats: false, busy: true, lang: "en").boatHead == "busy.head")
        #expect(SailingTable(arrivals: true, boats: false, lang: "en").boatHead == nil)
    }
}

@Suite("How full: only WhenBoat's main screen and timetable")
struct BusySourceTests {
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
                for word in ["BusySection", "BusyModel", "SavedBusy", "busyRows", "busyText"] {
                    #expect(!text.contains(word), "\(file.lastPathComponent): \(word)")
                }
            }
        }
    }
}
