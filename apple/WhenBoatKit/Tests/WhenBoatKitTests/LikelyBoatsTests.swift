import Foundation
import SwiftUI
import Testing

@testable import WhenBoatKit
@testable import WhenBoatUI

/// The timetable's Likely boat column (docs/flows/likely-boat.md) and the
/// table it sits in.
@MainActor
@Suite("Likely boats") struct LikelyBoatsTests {
    private final class Clock { var now = DemoData.screenshotInstant }
    /// Hands out one answer after another, counting the requests.
    private actor Server {
        var answers: [LikelyBoatsDoc?]
        private(set) var asked: [String] = []
        init(_ answers: [LikelyBoatsDoc?]) { self.answers = answers }
        func next(_ region: String) -> LikelyBoatsDoc? {
            asked.append(region)
            return answers.isEmpty ? nil : answers.removeFirst()
        }
    }

    /// Holds every request until the test answers it.
    private actor SlowServer {
        private var waiting: [CheckedContinuation<LikelyBoatsDoc?, Never>] = []
        private var watcher: (count: Int, resume: CheckedContinuation<Void, Never>)?
        func next() async -> LikelyBoatsDoc? {
            await withCheckedContinuation {
                waiting.append($0)
                guard let watcher, waiting.count >= watcher.count else { return }
                self.watcher = nil
                watcher.resume.resume()
            }
        }
        /// Returns once this many requests have arrived.
        func requests(_ count: Int) async {
            guard waiting.count < count else { return }
            await withCheckedContinuation { watcher = (count, $0) }
        }
        func answer(_ i: Int, _ doc: LikelyBoatsDoc) { waiting[i].resume(returning: doc) }
    }

    private func rows(limit: Int? = 3) throws -> [SailingRowData] {
        let now = DemoData.screenshotInstant
        let (state, dir) = try ArrivalRowTests.demoState(at: now)
        defer { try? FileManager.default.removeItem(at: dir) }
        return state.rows(limit: limit, armed: [], now: now)
    }

    private func argo(_ s: Sailing, name: String = "Argo") -> LikelyBoatsDoc {
        LikelyBoatsDoc(sailings: [LikelyBoat(serviceDate: s.serviceDate, tripId: s.tripId, name: name, people: 400, bikes: 50)])
    }

    @Test func asksOnceAMinuteAndDropsNamesAfterAQuarterOfAnHour() async throws {
        let sailing = try rows()[0].sailing
        let clock = Clock()
        let server = Server([argo(sailing)])
        let boats = LikelyBoats(now: { clock.now }, fetch: { await server.next($0) })
        #expect(boats.boat(sailing, lang: "en") == nil)
        #expect(await boats.turn(region: "sfbay") == 60)
        #expect(boats.boat(sailing, lang: "en")?.name == "Argo")
        clock.now += 20
        #expect(await boats.turn(region: "sfbay") == 40, "the last try was 20 seconds ago")
        #expect(await server.asked == ["sfbay"])
        // Failed requests keep the names until they are too old.
        clock.now += 40
        #expect(await boats.turn(region: "sfbay") == 60)
        #expect(await server.asked.count == 2)
        clock.now += 14 * 60
        #expect(boats.boat(sailing, lang: "en") != nil, "15 minutes old")
        clock.now += 1
        #expect(boats.boat(sailing, lang: "en") == nil)
    }

    /// The screen is left mid-request and comes back a minute later: the first
    /// request's late answer never replaces the second's.
    @Test func aLateAnswerNeverReplacesANewerOne() async throws {
        let sailing = try rows()[0].sailing
        let clock = Clock()
        let server = SlowServer()
        let boats = LikelyBoats(now: { clock.now }, fetch: { _ in await server.next() })
        let first = Task { await boats.turn(region: "sfbay") }
        await server.requests(1)
        clock.now += 60
        let second = Task { await boats.turn(region: "sfbay") }
        await server.requests(2)
        await server.answer(1, argo(sailing))
        _ = await second.value
        #expect(boats.boat(sailing, lang: "en")?.name == "Argo")
        await server.answer(0, argo(sailing, name: "Pisces"))
        _ = await first.value
        #expect(boats.boat(sailing, lang: "en")?.name == "Argo")
    }

    @Test func aBoatIsForItsOwnSailingOnItsOwnDate() throws {
        let rows = try rows(limit: nil)
        let boats = LikelyBoats(now: { DemoData.screenshotInstant }, fetch: { _ in nil })
        boats.show(argo(rows[0].sailing).sailings)
        #expect(boats.boat(rows[0].sailing, lang: "en")?.spoken == "likely the Argo, up to 400 people and 50 bikes")
        #expect(rows.dropFirst().allSatisfy { boats.boat($0.sailing, lang: "en") == nil })
    }

    @Test func aBoatThatDoesNotRunHasNoName() throws {
        var sailing = try rows()[0].sailing
        let boats = LikelyBoats(now: { DemoData.screenshotInstant }, fetch: { _ in nil })
        boats.show(argo(sailing).sailings)
        #expect(boats.likely(sailing)?.name == "Argo")
        sailing.suspension = BoatSuspension(state: .suspended, service: .ferry)
        #expect(boats.likely(sailing) == nil)
        sailing.suspension = nil
        for status in [SailingStatus.cancelled, .skipped] {
            sailing.status = status
            #expect(boats.likely(sailing) == nil, "\(status)")
        }
    }

    @Test func decodesTheAPIDocument() throws {
        let json = """
            {"apiVersion":1,"region":"sfbay","status":"live","sailings":[
             {"serviceDate":"2026-12-22","tripId":"t1","name":"Karl","people":null,"bikes":null}]}
            """
        let doc = try JSONDecoder().decode(LikelyBoatsDoc.self, from: Data(json.utf8))
        #expect(doc.sailings == [LikelyBoat(serviceDate: "2026-12-22", tripId: "t1", name: "Karl", people: nil, bikes: nil)])
        let request = LikelyBoatsClient.request(base: try #require(URL(string: "https://example.com")), region: "sfbay")
        #expect(request.url?.path == "/v1/regions/sfbay/boats" && request.cachePolicy == .reloadIgnoringLocalCacheData)
    }

    @Test func theDemoRowsInTheirColumns() throws {
        let rows = try rows()
        #expect(rows.map(\.cells.leave) == ["5:00 PM", "5:45 PM", "6:40 PM"])
        #expect(rows.map(\.cells.arrives?.time) == ["5:45 PM", "6:30 PM", "7:25 PM"])
        #expect(rows.allSatisfy { $0.cells.words == nil && $0.tableDay == "Today" })
    }

    /// The boat is heard after the arrival, before the reminder.
    @Test func theRowIsHeardWithItsBoat() throws {
        var row = try rows()[0].rowModel(day: nil, arrivals: true)
        row.boat = Labels.boat(name: "Argo", people: 400, bikes: 50)
        row.armedAt = "5:00 PM"
        #expect(
            row.spokenLabel == "5:20 PM ferry, leave by 5:00 PM, arrives at 5:45 PM, likely the Argo, up to 400 people and 50 bikes, "
                + "Reminder set for 5:00 PM")
    }

    /// Woodstock's table (no arrivals) drops Leave when no row has a time to
    /// leave, as at the dock. WhenBoat's keeps it.
    @Test func leaveIsLeftOutOnlyWithoutArrivalsAndTimes() throws {
        let timed = try rows().map(\.cells)
        var untimed = timed
        for i in untimed.indices { untimed[i].leave = nil }
        func table(_ cells: [Labels.TableCells], arrivals: Bool) -> SailingTable {
            SailingTable(cells: cells, arrivals: arrivals, boats: false, lang: "en")
        }
        #expect(!table(untimed, arrivals: false).leaves)
        #expect(table(Array(untimed.dropLast()) + timed.suffix(1), arrivals: false).leaves, "one time keeps the column")
        #expect(table(untimed, arrivals: true).leaves)
        #expect(table(untimed, arrivals: false).times == 1 && table(timed, arrivals: true).times == 3)
    }

    /// 345 pt is a 393 pt phone inside its gutters. A row is 48 pt, grows for
    /// the boat's two lines, and on a narrow screen gives the boat its own line.
    @Test func theTableFitsItsWidth() throws {
        let data = try rows()[0]
        func height(_ width: CGFloat, boat: Bool, words: String? = nil) -> CGFloat {
            var row = data.rowModel(day: nil, arrivals: true)
            row.boat = boat ? Labels.boat(name: "Mare Island", people: 330, bikes: 10) : nil
            var cells = data.cells
            cells.words = words
            let table = SailingTable(arrivals: true, boats: boat, lang: "en")
            return ImageRenderer(content: SailingTableRow(row, cells: cells, table: table).frame(width: width)).nsImage?.size.height ?? 0
        }
        #expect(height(345, boat: false) == WB.Metric.rowHeight)
        let beside = height(345, boat: true)
        #expect(beside > WB.Metric.rowHeight && beside < 64, "\(beside)")
        #expect(height(272, boat: true) > beside, "under the times")
        #expect(height(345, boat: false, words: "past leave time") > WB.Metric.rowHeight)
    }
}
