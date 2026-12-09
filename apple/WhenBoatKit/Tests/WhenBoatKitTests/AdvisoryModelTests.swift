import Foundation
import Testing

@testable import WhenBoatKit

/// The banner's model tells its holder whenever what it selects from changes
/// outside `update` (the full route ids back from the background scan, a
/// dismissal), so the app selects again and wakes at the new `nextChange`
/// (docs/domain/advisories.md, rule 9: "The view refreshes at the earliest
/// of this and its own `nextTextChange` … Nothing polls").
@Suite("Advisory model: the holder hears of every change")
@MainActor
struct AdvisoryModelTests {
    /// Harbor Bay runs on weekdays only. The timetable was cached on Tue Dec 1
    /// (Nov 30 to Dec 20), so on Sun Dec 20 the board's window (from yesterday)
    /// holds only the weekend and no Harbor Bay sailing: only the full scan of
    /// the cached days finds route `HB`.
    let installed = WBTime.instant(date: "2026-12-01", hour: 10, minute: 0, zone: DemoData.zone)
    let sunday = WBTime.instant(date: "2026-12-20", hour: 10, minute: 0, zone: DemoData.zone)
    let noon = WBTime.instant(date: "2026-12-20", hour: 12, minute: 0, zone: DemoData.zone)

    private func setUp(_ alerts: String) throws -> (AdvisoryModel, ClockState) {
        let store = SnapshotStore(
            directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-advm-\(UUID().uuidString)"))
        DemoData.install(into: store, now: installed)
        let list = try JSONDecoder().decode([JSONValue].self, from: Data(alerts.utf8))
        try store.writeAdvisoryFeed(AdvisoryFeed(region: "sfbay", alerts: list, etag: nil, fetchedAt: sunday.addingTimeInterval(-3600)))
        let defaults = try #require(UserDefaults(suiteName: "wb-advm-\(UUID().uuidString)"))
        let sync = SyncEngine(config: .init(baseURL: try #require(URL(string: "http://localhost:9"))), store: store)
        let model = AdvisoryModel(store: store, sync: sync, defaults: defaults, clock: .fixed(sunday), fetches: false)
        var s = UserSettings()
        s.browsing = true
        s.browseRoute = .init(from: "sf-ferry-building", to: "harbor-bay")
        s.clock = .h12
        let state = try #require(ClockState.make(settings: s, store: store, now: sunday, deviceTimeZone: DemoData.zone))
        #expect(state.board.sailings.isEmpty, "the weekend board has no Harbor Bay sailings")
        return (model, state)
    }

    /// A Harbor Bay notice that starts at noon. Before the scan only the
    /// board's (empty) route ids are known, so it isn't a candidate and there
    /// is nothing to wake for; once the scan is back the holder hears of it and
    /// its start becomes the next change.
    @Test func theFullRouteIdsReachTheHolderAndItsNextChange() async throws {
        let (model, state) = try setUp(
            #"""
            [{"id":"wb-hb-later","source":"whenboat","header":"Harbor Bay boats start late today.","description":null,
              "url":null,"effect":"MODIFIED_SERVICE","routes":["HB"],"terminals":[],
              "activePeriods":[{"start":"2026-12-20T12:00:00-08:00","end":"2026-12-20T14:00:00-08:00"}],
              "updatedAt":"2026-12-19T09:12:00-08:00"}]
            """#)
        var calls = 0
        model.onChange = {
            calls += 1
            model.update(state: state, now: self.sunday)  // as AppModel.recompute does
        }
        model.update(state: state, now: sunday)
        #expect(model.selection.nextChange == nil, "provisional route ids: the board's own sailings")
        for _ in 0..<500 where calls == 0 { try await Task.sleep(for: .milliseconds(10)) }
        #expect(calls == 1, "the scan's result is reported to the holder, who reschedules")
        #expect(model.selection.list.isEmpty, "not active yet")
        #expect(model.selection.nextChange == noon)
        model.update(state: state, now: noon)
        #expect(model.selection.banner?.id == "wb-hb-later")
    }

    @Test func aDismissalReachesTheHolder() throws {
        let (model, state) = try setUp(
            #"""
            [{"id":"wb-gate","source":"whenboat","header":"Gate E is closed.","description":null,"url":null,
              "effect":"OTHER_EFFECT","routes":[],"terminals":[],"activePeriods":[],"updatedAt":null},
             {"id":"wb-later","source":"whenboat","header":"Evening boats run late.","description":null,"url":null,
              "effect":"OTHER_EFFECT","routes":[],"terminals":[],
              "activePeriods":[{"start":"2026-12-20T17:00:00-08:00","end":null}],"updatedAt":null}]
            """#)
        model.update(state: state, now: sunday)
        let gate = try #require(model.selection.banner)
        #expect(gate.id == "wb-gate")
        var calls = 0
        model.onChange = { calls += 1 }
        model.dismiss(gate)
        #expect(calls == 1)
        model.update(state: state, now: sunday)
        #expect(model.selection.list.isEmpty)
        #expect(model.selection.nextChange == WBTime.instant(date: "2026-12-20", hour: 17, minute: 0, zone: DemoData.zone))
    }

    /// Without a holder, the model selects again by itself.
    @Test func withoutAHolderItSelectsAgainItself() throws {
        let (model, state) = try setUp(
            #"""
            [{"id":"wb-gate","source":"whenboat","header":"Gate E is closed.","description":null,"url":null,
              "effect":"OTHER_EFFECT","routes":[],"terminals":[],"activePeriods":[],"updatedAt":null}]
            """#)
        model.update(state: state, now: sunday)
        model.dismiss(try #require(model.selection.banner))
        #expect(model.selection.list.isEmpty)
    }
}
