import Foundation
import Testing

@testable import WhenBoatKit

// Review 2026-12-06 b, finding 1 (parity with the web board's `resolveSaved`):
// a terminal renamed since a commute was saved. The catalog lists the old id
// in `retired` with its `replacedBy`; the apps decoded that and never used it,
// so the commute silently dropped to the browsing defaults (another pair,
// 10 + 5 minutes).

@Suite("A renamed terminal")
struct RenamedTerminalTests {
    static let now = WBTime.parse("2026-12-07T16:48:00-08:00")!

    /// The demo bay, whose catalog says `retired`.
    static func store(retired: [TerminalCatalog.Retired]) throws -> SnapshotStore {
        let store = SnapshotStore(
            directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-renamed-\(UUID().uuidString)"))
        DemoData.install(into: store, now: now)
        var catalog = try #require(store.terminals)
        catalog.retired = retired
        try store.write(catalog, to: "terminals.json")
        store.invalidate()
        return store
    }

    /// The demo commute as saved before the rename: home `alameda-point`,
    /// which the timetable now calls `alameda-seaplane`.
    static var settings: UserSettings {
        var c = DemoData.commute
        c.home = "alameda-point"
        var s = UserSettings()
        s.commutes = [c]
        s.defaultCommuteId = c.id
        s.clock = .h12
        return s
    }

    @Test func theCatalogFollowsReplacedBy() {
        let live = DemoData.catalog(.bay)
        func catalog(_ retired: [TerminalCatalog.Retired]) -> TerminalCatalog {
            TerminalCatalog(apiVersion: 1, region: "sfbay", scheduleVersion: "v", terminals: live, retired: retired)
        }
        let renamed = catalog([.init(id: "alameda-point", replacedBy: "alameda-seaplane")])
        #expect(renamed.resolved("alameda-point") == "alameda-seaplane")
        #expect(renamed.resolved("sf-ferry-building") == "sf-ferry-building", "a listed terminal is itself")
        #expect(renamed.resolved("nowhere") == nil)
        #expect(catalog([.init(id: "alameda-point", replacedBy: nil)]).resolved("alameda-point") == nil, "gone for good")
        // Renamed twice: followed through, at most 4 hops; a loop is unknown.
        let chain = catalog([.init(id: "a", replacedBy: "b"), .init(id: "b", replacedBy: "alameda-seaplane")])
        #expect(chain.resolved("a") == "alameda-seaplane")
        let long = catalog((0..<5).map { .init(id: "h\($0)", replacedBy: $0 == 4 ? "alameda-seaplane" : "h\($0 + 1)") })
        #expect(long.resolved("h1") == "alameda-seaplane")
        #expect(long.resolved("h0") == nil, "more than 4 hops")
        #expect(catalog([.init(id: "a", replacedBy: "b"), .init(id: "b", replacedBy: "a")]).resolved("a") == nil)
        #expect(catalog([.init(id: "a", replacedBy: "gone")]).resolved("a") == nil, "a replacement the catalog doesn't list")
    }

    /// The saved commute keeps answering after the rename: the same pair
    /// under its new id, with the commute's own minutes, way of getting there
    /// and caption. It used to show the first pair in the catalog with the
    /// browsing 10 + 5.
    @Test func aSavedCommuteFollowsTheRename() throws {
        let store = try Self.store(retired: [.init(id: "alameda-point", replacedBy: "alameda-seaplane")])
        let state = try #require(ClockState.make(settings: Self.settings, store: store, now: Self.now, deviceTimeZone: DemoData.zone))
        let expected = try #require(
            ClockState.make(
                settings: {
                    var s = Self.settings; s.commutes = [DemoData.commute]; return s
                }(), store: store, now: Self.now,
                deviceTimeZone: DemoData.zone))
        #expect(state.direction?.direction == .evening)
        #expect(state.from.id == "sf-ferry-building" && state.to.id == "alameda-seaplane")
        #expect(state.plan == DemoData.commute.plan(.evening), "the commute's own minutes, not the browsing defaults")
        #expect(state.answer.text == expected.answer.text)
        #expect(state.caption == expected.caption)
    }

    /// Every surface's flip and pair lookups see the same ids, and the
    /// settings themselves are not rewritten.
    @Test func followingIsReadOnlyAndCoversTheBrowsedPair() throws {
        let store = try Self.store(retired: [.init(id: "alameda-point", replacedBy: "alameda-seaplane")])
        var s = Self.settings
        s.browseRoute = .init(from: "alameda-point", to: "sf-ferry-building")
        let followed = s.following(store.terminals)
        #expect(followed.commutes[0].home == "alameda-seaplane" && followed.commutes[0].work == "sf-ferry-building")
        #expect(followed.browseRoute == .init(from: "alameda-seaplane", to: "sf-ferry-building"))
        #expect(s.commutes[0].home == "alameda-point", "the saved settings keep what was saved")
        s.browsing = true
        let browsing = try #require(ClockState.make(settings: s, store: store, now: Self.now, deviceTimeZone: DemoData.zone))
        #expect(browsing.from.id == "alameda-seaplane" && browsing.to.id == "sf-ferry-building")
        // A pair asked for by its old id (a tapped alert, an intent's route).
        let asked = try #require(
            ClockState.make(
                settings: s, store: store, now: Self.now, deviceTimeZone: DemoData.zone,
                routeOverride: .init(from: "sf-ferry-building", to: "alameda-point")))
        #expect(asked.to.id == "alameda-seaplane")
    }

    /// Gone for good (no replacement), or a rename that would make both ends
    /// one terminal: nothing is followed, and the screen falls back to
    /// browsing as before, never to another dock's times under the commute.
    @Test func aTerminalGoneForGoodStillFallsBack() throws {
        let store = try Self.store(retired: [.init(id: "alameda-point", replacedBy: nil)])
        let state = try #require(ClockState.make(settings: Self.settings, store: store, now: Self.now, deviceTimeZone: DemoData.zone))
        #expect(state.direction == nil, "browsing, not the commute")
        #expect(state.plan.accessMinutes == UserSettings().browseAccessMinutes)
        let merged = try Self.store(retired: [.init(id: "alameda-point", replacedBy: "sf-ferry-building")])
        #expect(Self.settings.following(merged.terminals).commutes[0].home == "alameda-point")
    }
}
