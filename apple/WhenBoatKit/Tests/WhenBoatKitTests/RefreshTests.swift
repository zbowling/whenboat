import Foundation
import Testing

@testable import WhenBoatKit

// Code review finding 5: an earlier estimate that expires can make a boat
// catchable again, so every surface that ticks wakes when a fresh estimate
// stops being fresh (docs/domain/leave-time.md, nextTextChange).

@Suite("Refresh at estimate expiry")
struct RefreshTests {
    /// The scenario's state, its text change instant overridden: what
    /// `nextRefresh` adds on its own (rows, direction, estimates).
    private func state(_ id: String, nextChange: Date? = nil) throws -> (ClockState, Date) {
        let sc = Fixtures.json("scenarios/\(id).json")
        let board = Fixtures.decode(DepartureBoard.self, sc["board"]!)
        let plan = Fixtures.decode(Plan.self, sc["plan"]!)
        let now = try #require(Fixtures.date(sc["now"]))
        let answer = Engine.answer(board: board, now: now, plan: plan, deviceTimeZone: board.timeZone, style: .h12)
        let s = ClockState(
            route: .init(region: board.region, from: board.from.id, to: board.to.id), direction: nil, caption: nil, from: board.from,
            to: board.to, plan: plan, board: board, answer: answer, style: .h12, synthetic: true,
            nextChange: nextChange ?? Engine.nextTextChange(answer, now: now))
        return (s, now)
    }

    /// The last boat's 5:10 estimate (seen 4:45) makes its deadline 4:50, so
    /// at 4:52 there are no more boats today. At 4:55:01 the estimate is
    /// stale, the 5:00 deadline is back and the answer is `Leave in 4 min`:
    /// the app wakes then, not at 5:20 when the boat leaves.
    @Test func wakesWhenTheLastBoatsEarlyEstimateExpires() throws {
        let midnight = try #require(WBTime.parse("2026-12-08T00:00:00-08:00"))
        let (s, now) = try state("expiring-early-estimate-on-the-last-boat", nextChange: midnight)
        let expiry = try #require(WBTime.parse("2026-12-07T16:55:01-08:00"))
        #expect(Fixtures.millis(s.nextRefresh(now: now)) == Fixtures.millis(expiry))
    }

    /// The same through the engine: the text change itself is the expiry.
    @Test func theTextChangesWhenTheEstimateExpires() throws {
        let (s, now) = try state("expiring-early-estimate-on-the-last-boat")
        let expiry = try #require(WBTime.parse("2026-12-07T16:55:01-08:00"))
        #expect(Fixtures.millis(s.nextChange) == Fixtures.millis(expiry))
        #expect(Fixtures.millis(s.nextRefresh(now: now)) == Fixtures.millis(expiry))
        // And at that instant the boat is catchable again.
        let later = Engine.answer(board: s.board, now: expiry, plan: s.plan, deviceTimeZone: s.board.timeZone, style: .h12)
        #expect(later.text.headline == "Leave in 4 min")
    }

    /// An early estimate on a boat that isn't the answer's still counts.
    @Test func wakesWhenTheNextBoatsEarlyEstimateExpires() throws {
        let far = try #require(WBTime.parse("2026-12-07T13:15:00.001-08:00"))
        let (s, now) = try state("expiring-early-estimate-on-the-next-boat", nextChange: far)
        let expiry = try #require(WBTime.parse("2026-12-07T13:08:01-08:00"))
        #expect(Fixtures.millis(s.nextRefresh(now: now)) == Fixtures.millis(expiry))
    }
}
