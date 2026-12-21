import CryptoKit
import Foundation
import Testing

@testable import WhenBoatKit

// From where you are: demo mode's injected location and synthetic table, the
// typed-only surfaces with a hold in memory, and the bundled table's checks
// (docs/domain/travel-time.md, build order step 7).

@Suite("From where you are: demo, surfaces and the bundled table")
@MainActor
struct HereDemoTests {
    // MARK: Demo mode

    @Test func demoModeShowsLeaveHereByWithItsMarkers() async throws {
        let screen = DemoScreen(commute: true)
        let c = HereController(
            provider: InjectedLocationProvider(DemoTravel.location(.bay), clock: .fixed(screen.now)), clock: .fixed(screen.now),
            loadTable: { DemoTravel.table(.bay) })
        c.setEnabled(true)
        _ = c.here(for: screen.typed, settings: screen.settings, now: screen.now)
        c.show()
        await c.settle()
        let s = screen.located(c)
        #expect(s.answer.text.headline == "Leave here in 33 min")
        #expect(s.answer.text.detail == "Leave here by 5:21 · 6:05 ferry")
        #expect(s.answer.text.notes == ["Might make the 5:20 ferry if you leave now"])
        #expect(
            s.footnote(operatorWords: ["Demo timetable"]) == [
                "17–39 min walk from here + 5 min margin", "Demo timetable", "© OpenStreetMap contributors", "Demo location",
                "Demo travel times",
            ])
        // The reminder sheet starts from the band for the 6:05, with its caption.
        let d = ReminderPlanner.sheetAccessMinutes(
            board: s.board, sailingId: try #require(s.answer.primary?.sailing.id), plan: s.plan, here: s.here, armedMinutes: nil,
            now: screen.now, style: .h12)
        #expect(d.minutes == 39)
        #expect(
            d.caption.compactMap(\.text) == [
                "17–39 min walk from here", "© OpenStreetMap contributors", "Demo location", "Demo travel times",
            ])
    }

    @Test func woodstockDemoShowsLeaveHereByToo() async throws {
        let screen = DemoScreen(network: .waterShuttle, at: "2026-12-08T17:04:00-08:00")
        let c = HereController(
            provider: InjectedLocationProvider(DemoTravel.location(.waterShuttle), clock: .fixed(screen.now)),
            clock: .fixed(screen.now), loadTable: { DemoTravel.table(.waterShuttle) })
        c.setEnabled(true)
        _ = c.here(for: screen.typed, settings: screen.settings, now: screen.now)
        c.show()
        await c.settle()
        let s = screen.located(c)
        #expect(s.answer.text.detail == "Leave here by 5:19 · 5:48 ferry")
        #expect(s.footnote(operatorWords: [])[0] == "10–27 min walk from here + 2 min margin")
        #expect(s.answer.footnote.contains { $0.text == "Demo location" })
    }

    @Test func theDemoTableIsSyntheticAndCoversEveryDemoTerminal() throws {
        for network in [DemoData.Network.bay, .waterShuttle] {
            let t = try #require(DemoTravel.table(network))
            #expect(t.synthetic)
            #expect(Set(t.terminals.keys) == Set(DemoData.catalog(network).map(\.id)))
            // Every demo terminal has a ride too, in minutes, with its minute to wheel the bike aboard.
            for (id, terminal) in t.terminals {
                #expect(terminal.bike?.unit == 1 && terminal.bikeBoardingMinutes == 1, "\(id)")
            }
        }
    }

    // MARK: Typed-only surfaces

    /// travel-time.md "Interactions": the planner APIs take no `here`. With a
    /// hold in the app's memory, every surface that isn't the main screen
    /// (widgets, complications, the watch, the Mac menu bar, App Intents,
    /// Siri, Shortcuts, the Live Activity) still plans the typed answer.
    @Test func everyOtherSurfacePlansTheTypedAnswerWithAHoldInMemory() async throws {
        for screen in [DemoScreen(), DemoScreen(commute: true), DemoScreen(network: .waterShuttle, at: "2026-12-08T17:04:00-08:00")] {
            let network: DemoData.Network = screen.pair == nil ? .bay : .waterShuttle
            let typed = screen.typed
            let c = HereController(
                provider: InjectedLocationProvider(DemoTravel.location(network), clock: .fixed(screen.now)), clock: .fixed(screen.now),
                loadTable: { DemoTravel.table(network) })
            c.setEnabled(true)
            _ = c.here(for: typed, settings: screen.settings, now: screen.now)
            c.show()
            await c.settle()
            let main = screen.located(c)
            #expect(c.held != nil)
            #expect(main.answer.fromHere, "the main screen uses the hold")

            // Widgets, the watch, intents and the menu bar: `ClockState.make` from settings.
            // (Woodstock's surfaces all pass its pair.)
            let surfaces =
                screen.pair == nil
                ? [
                    ClockState.make(settings: screen.settings, store: screen.store, now: screen.now, deviceTimeZone: DemoData.zone),
                    ClockState.make(
                        settings: screen.settings, store: screen.store, now: screen.now, deviceTimeZone: DemoData.zone, only: nil),
                ]
                : [
                    ClockState.make(
                        settings: screen.settings, store: screen.store, now: screen.now, deviceTimeZone: DemoData.zone, only: screen.pair)
                ]
            #expect(surfaces.allSatisfy { $0 != nil })
            for state in surfaces.compactMap({ $0 }) {
                #expect(state.here == nil)
                #expect(state.answer.text == typed.answer.text)
                #expect(state.answer.spoken == typed.answer.spoken)
                #expect(state.answer.footnote == typed.answer.footnote)
                #expect(state.absoluteTitle == typed.absoluteTitle)
                #expect(state.compactTitle(now: screen.now) == typed.compactTitle(now: screen.now))
                #expect(state.rows(limit: 4, armed: [], now: screen.now) == typed.rows(limit: 4, armed: [], now: screen.now))
            }
            // The Live Activity and the reminder planner: the plan they are given.
            let id = try #require(typed.answer.primary?.sailing.id)
            #expect(
                CatchGlance.make(board: main.board, sailingId: id, plan: typed.plan, now: screen.now, style: .h12)
                    == CatchGlance.make(board: typed.board, sailingId: id, plan: typed.plan, now: screen.now, style: .h12))
            #expect(
                Engine.catchable(main.board, now: screen.now, plan: main.plan).map(\.leaveBy)
                    == Engine.catchable(typed.board, now: screen.now, plan: typed.plan).map(\.leaveBy))
        }
    }

    // MARK: The bundled table

    @Test func theBundledTableIsCheckedAgainstItsSidecar() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("wb-travel-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: dir) }
        // A real-format table: the fixtures' synthetic one with `synthetic: false`.
        var doc = (TravelFixtureTests.doc["tables"] as! [String: Any])["synthetic"] as! [String: Any]
        doc["synthetic"] = false
        let json = try JSONSerialization.data(withJSONObject: doc)
        let deflated = try (json as NSData).compressed(using: .zlib) as Data
        let deflate = dir.appendingPathComponent("sfbay-travel.deflate")
        let sidecar = dir.appendingPathComponent("sfbay-travel.json")
        try deflated.write(to: deflate)
        func side(sha: String, bytes: Int, version: String = doc["version"] as! String) throws {
            let s: [String: Any] = [
                "apiVersion": 1, "region": "sfbay", "version": version, "files": ["deflate": ["sha256": sha, "bytes": bytes]],
            ]
            try JSONSerialization.data(withJSONObject: s).write(to: sidecar)
        }
        let sha = SHA256Hex.of(deflated)
        try side(sha: sha, bytes: deflated.count)
        #expect(TravelTable.load(deflate: deflate, sidecar: sidecar) != nil)
        try side(sha: String(repeating: "0", count: 64), bytes: deflated.count)
        #expect(TravelTable.load(deflate: deflate, sidecar: sidecar) == nil, "a checksum that doesn't match")
        try side(sha: sha, bytes: deflated.count + 1)
        #expect(TravelTable.load(deflate: deflate, sidecar: sidecar) == nil, "a size that doesn't match")
        try side(sha: sha, bytes: deflated.count, version: "tt-other")
        #expect(TravelTable.load(deflate: deflate, sidecar: sidecar) == nil, "another version's sidecar")
        // Production never ships a synthetic table.
        doc["synthetic"] = true
        let synthetic = try (JSONSerialization.data(withJSONObject: doc) as NSData).compressed(using: .zlib) as Data
        try synthetic.write(to: deflate)
        try side(sha: SHA256Hex.of(synthetic), bytes: synthetic.count)
        #expect(TravelTable.load(deflate: deflate, sidecar: sidecar) == nil)
        // A bundle without the files: no table, no error.
        #expect(TravelTable.bundled(in: Bundle(for: BundleToken.self)) == nil)
    }

    /// The real table, when the pipeline has built it on this machine
    /// (git-ignored `service/.data/travel`) or shipped it to the app.
    @Test func theRealTableLoadsWhenPresent() throws {
        var found: [String] = []
        defer { print("travel tables checked: \(found)") }
        let apple = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .deletingLastPathComponent()
        for dir in ["WhenBoat/Resources/Travel", "../service/.data/travel"] {
            let folder = apple.appendingPathComponent(dir)
            let deflate = folder.appendingPathComponent("sfbay-travel.deflate")
            guard FileManager.default.fileExists(atPath: deflate.path) else { continue }
            let t = try #require(TravelTable.load(deflate: deflate, sidecar: folder.appendingPathComponent("sfbay-travel.json")), "\(dir)")
            #expect(!t.synthetic && t.apiVersion == TravelTable.supportedApiVersion)
            #expect(t.terminals["sf-ferry-building"] != nil, "\(dir)")
            found.append(dir)
        }
    }
}

private final class BundleToken {}

enum SHA256Hex {
    static func of(_ data: Data) -> String { SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() }
}
