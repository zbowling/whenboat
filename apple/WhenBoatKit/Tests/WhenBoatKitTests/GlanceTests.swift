import Foundation
import Testing

@testable import WhenBoatKit

/// The Live Activity's text and the persisted flip (docs/design/surfaces.md),
/// checked against the demo timetable at the screenshot instant: evening
/// commute, 15 min walk + 5 min margin, the 5:20 ferry from San Francisco.
@Suite("Glance surfaces: Live Activity text, flip, intents")
struct GlanceTests {
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent("wb-glance-\(UUID().uuidString)")
    let evening = Plan(accessMinutes: 15, marginMinutes: 5, placeLabel: "work")
    let id520 = "sfbay:2026-12-07:SEA-sf--1720:sf-ferry-building:alameda-seaplane"

    private func store() -> SnapshotStore {
        let store = SnapshotStore(directory: dir)
        DemoData.install(into: store, now: DemoData.screenshotInstant)
        return store
    }

    private func board(_ store: SnapshotStore) throws -> DepartureBoard {
        try #require(
            store.board(
                from: "sf-ferry-building", to: "alameda-seaplane", windowStart: "2026-12-06", days: 3, now: DemoData.screenshotInstant))
    }

    private func at(_ s: String) -> Date { WBTime.parse(s)! }

    @Test func countsDownToLeaveByForThe520() throws {
        let b = try board(store())
        let g = try #require(CatchGlance.make(board: b, sailingId: id520, plan: evening, now: DemoData.screenshotInstant, style: .h12))
        #expect(g.phase == .leave)
        #expect(g.route == "San Francisco → Alameda Seaplane")
        #expect(g.leaveByText == "Leave by 5:00")
        #expect(g.ferry == "5:20 ferry")
        #expect(g.departureTime == "5:20")
        #expect(g.line == "Leave by 5:00 · 5:20 ferry")
        #expect(g.message == nil)
        #expect(g.synthetic)
        #expect(g.leaveBy == at("2026-12-07T17:00:00-08:00"))
        #expect(g.departure == at("2026-12-07T17:20:00-08:00"))
        try? FileManager.default.removeItem(at: dir)
    }

    @Test func saysTimeToLeaveAfterLeaveByThenEndsAtDeparture() throws {
        let b = try board(store())
        let late = try #require(
            CatchGlance.make(board: b, sailingId: id520, plan: evening, now: at("2026-12-07T17:00:00-08:00"), style: .h12))
        #expect(late.phase == .timeToLeave)
        #expect(late.message == "Time to leave")
        let gone = try #require(
            CatchGlance.make(board: b, sailingId: id520, plan: evening, now: at("2026-12-07T17:20:00-08:00"), style: .h12))
        #expect(gone.phase == .departed)
        try? FileManager.default.removeItem(at: dir)
    }

    /// The Live Activity's lead before its timer is the engine's own countdown lead.
    @Test func theCountdownLeadIsTheEnginesLead() {
        #expect(CatchGlance.countdownLead == HeadlineParts(headline: "Leave here in 12 min")?.lead)
    }

    @Test func usesTheRidersClockStyle() throws {
        let b = try board(store())
        let g = try #require(CatchGlance.make(board: b, sailingId: id520, plan: evening, now: DemoData.screenshotInstant, style: .h24))
        #expect(g.line == "Leave by 17:00 · 17:20 ferry")
        try? FileManager.default.removeItem(at: dir)
    }

    @Test func aCancellationSaysSoAndAMissingSailingIsNotACancellation() throws {
        var b = try board(store())
        #expect(
            CatchGlance.make(board: b, sailingId: "sfbay:2026-12-07:nope:a:b", plan: evening, now: DemoData.screenshotInstant, style: .h12)
                == nil)
        let i = try #require(b.sailings.firstIndex { $0.id == id520 })
        b.sailings[i].status = .cancelled
        let g = try #require(CatchGlance.make(board: b, sailingId: id520, plan: evening, now: DemoData.screenshotInstant, style: .h12))
        #expect(g.phase == .cancelled)
        #expect(g.message == "5:20 ferry cancelled")
        b.sailings[i].status = .skipped
        #expect(
            CatchGlance.make(board: b, sailingId: id520, plan: evening, now: DemoData.screenshotInstant, style: .h12)?.message
                == "5:20 ferry skips this stop")
        try? FileManager.default.removeItem(at: dir)
    }

    @Test func aFreshDelayKeepsLeaveByButMovesTheEnd() throws {
        var b = try board(store())
        let i = try #require(b.sailings.firstIndex { $0.id == id520 })
        b.sailings[i].predictedDeparture = "2026-12-07T17:30:00-08:00"
        b.sailings[i].predictionObservedAt = "2026-12-07T16:47:00-08:00"
        let g = try #require(CatchGlance.make(board: b, sailingId: id520, plan: evening, now: DemoData.screenshotInstant, style: .h12))
        #expect(g.leaveBy == at("2026-12-07T17:00:00-08:00"))  // delays never add time
        #expect(g.departure == at("2026-12-07T17:30:00-08:00"))  // but the boat is still there
        try? FileManager.default.removeItem(at: dir)
    }

    @Test func readsTheSailingAddressBack() throws {
        let a = try #require(SailingAddress(sailingId: id520))
        #expect(a.region == "sfbay")
        #expect(a.serviceDate == "2026-12-07")
        #expect(a.tripId == "SEA-sf--1720")
        #expect(a.from == "sf-ferry-building")
        #expect(a.to == "alameda-seaplane")
        #expect(SailingAddress(sailingId: "sfbay:2026-12-07:trip:with:colons:sf-ferry-building:oakland")?.tripId == "trip:with:colons")
        #expect(SailingAddress(sailingId: "garbage") == nil)
    }

    @Test func thePersistedFlipShowsTheOtherDirectionAndFlipsBack() throws {
        let store = store()
        var s = UserSettings()
        s.commutes = [DemoData.commute]
        s.defaultCommuteId = DemoData.commute.id
        let now = DemoData.screenshotInstant
        let flipped = s.flippingDirection(now: now)
        let shown = try #require(ClockState.make(settings: flipped, store: store, now: now, deviceTimeZone: DemoData.zone))
        #expect(shown.from.id == "alameda-seaplane")
        #expect(shown.caption == "MORNING · UNTIL 7:30")
        let back = try #require(ClockState.make(settings: flipped.flippingDirection(now: now), store: store, now: now))
        #expect(back.from.id == "sf-ferry-building")
        #expect(back.caption == "EVENING · AUTOMATIC")

        var browsing = UserSettings()
        browsing.browseRoute = .init(from: "oakland", to: "sf-ferry-building")
        #expect(browsing.flippingDirection(now: now).browseRoute == .init(from: "sf-ferry-building", to: "oakland"))
        try? FileManager.default.removeItem(at: dir)
    }

    @Test func rowsReadAsOneSentence() throws {
        var s = UserSettings()
        s.commutes = [DemoData.commute]
        s.defaultCommuteId = DemoData.commute.id
        s.clock = .h12
        let state = try #require(ClockState.make(settings: s, store: store(), now: DemoData.screenshotInstant))
        let rows = state.rows(limit: 2, armed: [], now: DemoData.screenshotInstant)
        #expect(rows.map(\.spoken) == ["5:20 PM ferry, leave by 5:00 PM", "6:05 PM ferry, leave by 5:45 PM"])
        try? FileManager.default.removeItem(at: dir)
    }

    @Test func widgetsReadTheArmedReminders() throws {
        let defaults = try #require(UserDefaults(suiteName: "wb-glance-\(UUID().uuidString)"))
        #expect(ArmedReminder.load(from: defaults).isEmpty)
        let r = ArmedReminder(
            key: "k", region: "sfbay", sailingId: id520, serviceDate: "2026-12-07", tripId: "SEA-sf--1720",
            from: .init(id: "sf-ferry-building", name: "San Francisco Ferry Building", shortName: "San Francisco"),
            to: .init(id: "alameda-seaplane", name: "Alameda Seaplane", shortName: "Alameda Seaplane"),
            scheduledDeparture: at("2026-12-07T17:20:00-08:00"), fireAt: at("2026-12-07T17:00:00-08:00"), accessMinutes: 15,
            marginMinutes: 5, sound: .horn, timeZone: DemoData.zone)
        defaults.set(try JSONEncoder.wb.encode([r]), forKey: ArmedReminder.defaultsKey)
        #expect(ArmedReminder.load(from: defaults) == [r])
    }
}
