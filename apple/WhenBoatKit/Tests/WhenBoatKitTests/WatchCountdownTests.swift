import Foundation
import Testing

@testable import WhenBoatKit

/// The watch's countdown (docs/surfaces.md "Watch countdown"), on the demo
/// timetable at the screenshot instant: it follows the answer's boat, counts
/// to the answer's leave-by, says `Leave now` until the boat leaves, and new
/// data only ever moves it earlier or ends it.
@Suite("Watch countdown")
struct WatchCountdownTests {
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent("wb-watch-countdown-\(UUID().uuidString)")
    let now = DemoData.screenshotInstant

    private func scene() throws -> (SnapshotStore, ClockState) {
        let store = SnapshotStore(directory: dir)
        DemoData.install(into: store, now: now)
        let s = try #require(TripSurface.demoState(settings: DemoData.tripSettings(UserSettings()), store: store, now: now))
        return (store, s)
    }

    private func started(_ s: ClockState) throws -> WatchCountdown {
        guard case .counting(let c, _) = WatchCountdown.start(s, now: now) else {
            Issue.record("no countdown")
            throw CancellationError()
        }
        return c
    }

    @Test func followsTheAnswersBoatToItsLeaveBy() throws {
        let (_, s) = try scene()
        defer { try? FileManager.default.removeItem(at: dir) }
        let p = try #require(s.answer.primary)
        guard case .counting(let c, let confirmation) = WatchCountdown.start(s, now: now) else {
            Issue.record("no countdown")
            return
        }
        #expect(c.reminder.sailingId == p.sailing.id)
        #expect(c.leaveBy == p.leaveBy)
        #expect(c.reminder.fireAt == p.leaveBy.addingTimeInterval(-5 * 60))
        #expect(c.reminder.sound == .horn)
        #expect(c.startedAt == now)
        #expect(confirmation.hasPrefix("Boat horn set for "))
        #expect(c.phase(at: now) == .counting(to: p.leaveBy))
        #expect(c.phase(at: p.leaveBy) == .leaveNow)
        #expect(c.phase(at: c.reminder.scheduledDeparture) == .ended)
        #expect(c.changes(after: now) == [p.leaveBy, c.reminder.scheduledDeparture])
    }

    @Test func itsWordsAreTheEngines() throws {
        let (_, s) = try scene()
        defer { try? FileManager.default.removeItem(at: dir) }
        let w = try started(s).words(style: .h12, lang: "en")
        #expect(w.lead == "Leave here in")
        #expect(w.leaveNow == "Leave now")
        #expect(w.ferry == s.ferry)
        #expect(w.destination == s.to.shortName)
        let es = try started(s).words(style: .h12, lang: "es")
        #expect(es.lead == L10n.tr("es", "live.leaveIn"))
        #expect(es.leaveNow == L10n.tr("es", "answer.leaveNow"))
    }

    @Test func noBoatToLeaveForStartsNothing() throws {
        let (_, s) = try scene()
        defer { try? FileManager.default.removeItem(at: dir) }
        var none = s
        none.answer.state = .noMoreToday
        none.answer.primary = nil
        #expect(WatchCountdown.start(none, now: now) == .none(message: nil))
    }

    @Test func theSameDataKeepsItAndTheBoatLeavingEndsIt() throws {
        let (store, s) = try scene()
        defer { try? FileManager.default.removeItem(at: dir) }
        let c = try started(s)
        let board: (String, String) -> DepartureBoard? = { from, to in
            store.board(from: from, to: to, windowStart: c.reminder.serviceDate, days: 2, now: now)
        }
        #expect(c.reconciled(following: store.terminals, now: now, style: .h12, lang: "en", board: board) == c)
        let gone = c.reminder.scheduledDeparture.addingTimeInterval(60)
        #expect(c.reconciled(following: store.terminals, now: gone, style: .h12, lang: "en", board: board) == nil)
    }

    /// A boat leaving early (a fresh earlier estimate) ends the countdown then;
    /// a later time never moves its end.
    @Test func itEndsWhenTheBoatLeavesEarly() throws {
        let (_, s) = try scene()
        defer { try? FileManager.default.removeItem(at: dir) }
        var c = try started(s)
        let early = c.reminder.scheduledDeparture.addingTimeInterval(-120)
        c.leaves = early
        #expect(c.departure == early)
        #expect(c.phase(at: early) == .ended)
        #expect(c.changes(after: now).last == early)
        // Ended stays ended, whatever the data says after.
        #expect(c.reconciled(following: nil, now: early, style: .h12, lang: "en") { _, _ in nil } == nil)
        c.leaves = c.reminder.scheduledDeparture.addingTimeInterval(600)
        #expect(c.departure == c.reminder.scheduledDeparture)
        // An estimate still fresh when its time comes ends it then; one stale before that leaves the timetable time.
        c.leaves = early
        c.leavesUntil = early.addingTimeInterval(1)
        #expect(c.departure == early)
        c.leavesUntil = early
        #expect(c.departure == c.reminder.scheduledDeparture)
        #expect(c.phase(at: early) == .leaveNow)
    }

    /// An estimate that makes the alert due sounds it now, and the countdown still ends at the real leave-by.
    @Test func aDueAlertNeverMovesTheLeaveByLater() throws {
        let (store, s) = try scene()
        defer { try? FileManager.default.removeItem(at: dir) }
        let c = try started(s)
        let at = c.leaveBy.addingTimeInterval(-6 * 60)
        let board = store.board(from: c.reminder.from.id, to: c.reminder.to.id, windowStart: c.reminder.serviceDate, days: 2, now: at)
        var early = try #require(board)
        let i = try #require(early.sailings.firstIndex { $0.id == c.reminder.sailingId })
        early.sailings[i].predictedDeparture = BoardBuilder.isoUTC(c.reminder.scheduledDeparture.addingTimeInterval(-4 * 60))
        early.sailings[i].predictionObservedAt = BoardBuilder.isoUTC(at)
        let moved = try #require(c.reconciled(following: nil, now: at, style: .h12, lang: "en") { _, _ in early })
        #expect(moved.reminder.fireAt == at)
        #expect(moved.leaveBy == c.leaveBy.addingTimeInterval(-4 * 60))
        #expect(moved.phase(at: at) == .counting(to: moved.leaveBy))
    }

    @Test func missingDataKeepsIt() throws {
        let (store, s) = try scene()
        defer { try? FileManager.default.removeItem(at: dir) }
        let c = try started(s)
        #expect(c.reconciled(following: store.terminals, now: now, style: .h12, lang: "en") { _, _ in nil } == c)
    }

    @Test func aFreshTooFarFlagForItsOwnTerminalEndsIt() throws {
        let (_, s) = try scene()
        defer { try? FileManager.default.removeItem(at: dir) }
        let c = try started(s)
        let from = c.reminder.from.id
        let flag = TooFarFlag(terminal: from, way: .walk, takenAt: now)
        #expect(c.tooFar(flag, mode: .walk, now: now))
        #expect(c.tooFarUntil(flag, mode: .walk, now: now) == now.addingTimeInterval(TooFarFlag.maxAge))
        // Another terminal, another way, the rider's own minutes, or a stale flag: the countdown stays.
        #expect(!c.tooFar(TooFarFlag(terminal: from + "-other", way: .walk, takenAt: now), mode: .walk, now: now))
        #expect(!c.tooFar(flag, mode: .bike, now: now))
        #expect(!c.tooFar(flag, mode: nil, now: now))
        #expect(!c.tooFar(flag, mode: .walk, now: now.addingTimeInterval(TooFarFlag.maxAge)))
        #expect(!c.tooFar(nil, mode: .walk, now: now))
    }

    @Test func itIsKeptInTheDefaults() throws {
        let (_, s) = try scene()
        defer { try? FileManager.default.removeItem(at: dir) }
        let suite = "wb-watch-countdown-\(UUID().uuidString)"
        let store = WatchCountdownStore(suite: suite)
        let c = try started(s)
        store.save(c)
        #expect(store.load() == c)
        store.save(nil)
        #expect(store.load() == nil)
        UserDefaults().removePersistentDomain(forName: suite)
    }
}
