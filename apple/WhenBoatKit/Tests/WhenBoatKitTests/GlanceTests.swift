import Foundation
import Testing

@testable import WhenBoatKit

/// The widgets' and the intents' text (docs/design/surfaces.md). The Live
/// Activity's is `LiveContent.make`'s (`LiveFixtureTests`).
@Suite("Glance surfaces: widgets, intents")
struct GlanceTests {
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent("wb-glance-\(UUID().uuidString)")
    let id520 = "sfbay:2026-12-07:SEA-sf--1720:sf-ferry-building:alameda-seaplane"

    private func store() -> SnapshotStore {
        let store = SnapshotStore(directory: dir)
        DemoData.install(into: store, now: DemoData.screenshotInstant)
        return store
    }

    private func at(_ s: String) -> Date { WBTime.parse(s)! }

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

    /// The state a widget draws at `now` for a scenario's board and plan.
    private func widget(_ scenario: String, _ now: String? = nil, marks: [String: Any]? = nil, zone: String? = nil) throws -> ClockState {
        let sc = Fixtures.json("scenarios/\(scenario).json")
        let now = try #require(Fixtures.date(now ?? sc["now"]))
        let board = SuspensionFixtureTests.board(sc, marks ?? ["suspensions": [Any]()])
        let plan = Fixtures.scenarioPlan(sc)
        let answer = Engine.answer(
            board: board, now: now, plan: plan, deviceTimeZone: zone ?? sc["deviceTimeZone"] as! String, style: .h12)
        return ClockState(
            route: .init(from: board.from.id, to: board.to.id), from: board.from, to: board.to, plan: plan, board: board, answer: answer,
            style: .h12, synthetic: board.schedule.synthetic, nextChange: Engine.nextTextChange(answer, now: now))
    }

    private func rows(_ s: ClockState, _ now: String) -> [SailingRowData] { s.rows(limit: 4, armed: [], now: at(now)) }

    /// An early estimate going stale gives the leave time back, and a widget draws it then.
    @Test func aWidgetRedrawsWhenAnEarlyEstimateGoesStale() throws {
        let (now, stale) = ("2026-12-07T16:48:00-08:00", "2026-12-07T16:55:01-08:00")
        let before = try widget("early-departure-moves-deadline", now)
        #expect(before.absoluteTitle == "Leave 4:57")
        #expect(before.glanceNextChange(rows(before, now), after: at(now)) == at(stale))
        let after = try widget("early-departure-moves-deadline", stale)
        #expect(after.absoluteTitle == "Leave 5:00")
        #expect(after.answer.primary?.sailing.id == before.answer.primary?.sailing.id)
        #expect(after.glanceKey(rows(after, stale)) != before.glanceKey(rows(before, now)))
    }

    /// A widget says `Suspended` until the suspended boat's leave time, not until it would have left.
    @Test func aWidgetMovesOnAtASuspendedBoatsLeaveTime() throws {
        let c = try #require(SuspensionFixtureTests.cases("answers").first { $0["id"] as! String == "one-boat" })
        let now = "2026-12-07T16:48:00-08:00"
        let before = try widget(c["scenario"] as! String, now, marks: c)
        #expect(before.answer.state == .suspended)
        #expect(before.glanceDetail == "Timetable: 5:20")
        let next = before.glanceNextChange(rows(before, now), after: at(now))
        #expect(next == at("2026-12-07T17:00:00-08:00").addingTimeInterval(0.001))
    }

    /// What a glance shows doesn't change with the minute, so a timeline makes no entry for it.
    @Test func aMinutePassingMakesNoEntry() throws {
        let (now, later) = ("2026-12-07T16:48:00-08:00", "2026-12-07T16:52:00-08:00")
        let (a, b) = (try widget("evening-12-min", now), try widget("evening-12-min", later))
        #expect(a.answer.text.headline != b.answer.text.headline)
        #expect(a.glanceKey(rows(a, now)) == b.glanceKey(rows(b, later)))
    }

    @Test func aWidgetIsHeardAsOneStop() throws {
        func heard(_ s: ClockState, demo: Bool = false) -> String {
            var s = s
            s.synthetic = demo
            return s.glanceSpoken(to: "to \(s.to.shortName)", demo: "Demo timetable")
        }
        #expect(
            heard(try widget("evening-12-min")) == "Leave 5:00 PM. 5:20 PM ferry to Alameda Seaplane. Next option: leave 5:45 PM.")
        #expect(
            heard(try widget("untimed-22-min")) == "Departs at 5:20 PM. 5:20 PM ferry to Alameda Seaplane. Then the 6:05 PM ferry.")
        // Another day's boat is named with its day, and the line never says where it goes.
        #expect(
            heard(try widget("no-more-boats-today"))
                == "No more boats today. Next: tomorrow 7:10 AM ferry, leave by 6:50 AM. Last boat today was 8:10 PM.")
        // The zone note takes the next line's place, as it is shown.
        #expect(
            heard(try widget("evening-12-min", zone: "America/New_York"))
                == "Leave 5:00 PM. 5:20 PM ferry to Alameda Seaplane. Times in Pacific Time.")
        #expect(heard(try widget("evening-12-min"), demo: true).hasSuffix("Next option: leave 5:45 PM. Demo timetable."))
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
