import Foundation
import Testing

@testable import WhenBoatKit

// A held estimate with no usable band (docs/domain/commute-model.md "The
// candidate, the hold and the basis"): it expired, or the last fix gave none.

@Suite("From where you are: a held time outlives its fix")
@MainActor
struct HeldTravelTests {
    /// The app a while after a walk of 1,600 m was estimated near departure: `leaveBy`, the footnote and what the fix says.
    @MainActor
    private final class HeldWalk {
        let screen = DemoScreen(at: "2026-12-07T16:20:00-08:00")
        let fake = FakeLocationProvider(.granted(precise: true))
        let controller: HereController
        private let time: Time

        final class Time: @unchecked Sendable {
            var now: Date
            init(_ now: Date) { self.now = now }
        }

        init() async {
            let time = Time(screen.now)
            self.time = time
            fake.fixes = [screen.fix(north: 1600)]
            controller = HereController(provider: fake, clock: WBClock { time.now }, loadTable: { DemoTravel.table(.bay) })
            controller.findsTerminal = true
            controller.confirmDelay = .seconds(3600)
            controller.refixFloor = .seconds(3600)
            controller.setEnabled(true)
            controller.show()
            await controller.settle()
        }

        func answer(after seconds: Int, _ settings: UserSettings = TripHereTests.settings) throws -> (state: ClockState, found: TripHere) {
            time.now = screen.now.addingTimeInterval(Double(seconds))
            let usual = settings.usualTime(terminal: TripWiring.work, locationOn: true)
            let typed = try #require(
                ClockState.make(
                    settings: settings, store: screen.store, now: time.now, deviceTimeZone: DemoData.zone,
                    leg: TripLeg(at: time.now, from: TripWiring.work, to: TripWiring.home, minutes: usual.minutes, mode: usual.mode),
                    usual: usual))
            let found = try #require(
                controller.tripHere(
                    from: TripWiring.work, to: TripWiring.home, usualMinutes: usual.minutes, settings: settings,
                    near: Engine.near(board: typed.board, now: time.now, plan: typed.plan), now: time.now))
            return (typed.tripLocated(found, now: time.now, deviceTimeZone: DemoData.zone), found)
        }

        /// A new fix, `seconds` after the first.
        func take(north metres: Int, accuracy: Double = 10, speed: Double? = nil, after seconds: Int) async {
            time.now = screen.now.addingTimeInterval(Double(seconds))
            var fix = screen.fix(north: metres, accuracy: accuracy, age: -Double(seconds))
            fix.speedMps = speed
            fake.fixes = [fix]
            controller.refresh()
            await controller.settle()
        }

        func reopen(after seconds: Int) {
            controller.hide()
            time.now = screen.now.addingTimeInterval(Double(seconds))
            controller.show()
        }
    }

    /// Minutes counted for the first boat still to leave, and the footnote.
    private static func basis(_ state: ClockState) -> (minutes: Int?, words: String) {
        let minutes = state.answer.primary.map {
            Int($0.departure.timeIntervalSince($0.leaveBy) / 60) - state.plan.marginMinutes
        }
        return (minutes, state.answer.footnote.compactMap(\.text).joined(separator: " · "))
    }

    /// Once the band is past its 120 s the leave time stays, and says where it is from.
    @Test func aHeldWalkOutlivesItsBand() async throws {
        let walk = await HeldWalk()
        let first = try walk.answer(after: 0)
        let held = try #require(first.found.held)
        #expect(first.found.mode == .walk && held.source == .band && held.minutes > 10)
        #expect(Self.basis(first.state).minutes == held.minutes)
        let later = try walk.answer(after: 121)
        #expect(later.found.mode == nil && later.found.hereBand == nil, "the band is past its age")
        #expect(later.found.held == held)
        #expect(Self.basis(later.state).minutes == held.minutes)
        #expect(later.state.answer.primary?.leaveBy == first.state.answer.primary?.leaveBy)
        #expect(Self.basis(later.state).words.contains("\(held.minutes) min walk from where you were at 4:20"))
    }

    /// The reminder sheet counts the same minutes as the answer.
    @Test func theSheetKeepsAHeldWalk() async throws {
        let walk = await HeldWalk()
        let held = try #require(try walk.answer(after: 0).found.held)
        let later = try walk.answer(after: 121)
        let boat = try #require(later.state.answer.primary?.sailing.id)
        let sheet = ReminderPlanner.sheetAccessMinutes(
            board: later.state.board, sailingId: boat, plan: later.state.plan, here: later.state.here, armedMinutes: nil,
            now: walk.screen.now.addingTimeInterval(121), style: .h12)
        #expect(sheet.minutes == held.minutes)
    }

    /// Opened again within 15 minutes the hold stands; after that the usual time answers.
    @Test func aHeldWalkGoesAfterFifteenMinutes() async throws {
        let walk = await HeldWalk()
        let held = try #require(try walk.answer(after: 0).found.held)
        walk.reopen(after: 900)
        #expect(try walk.answer(after: 900).found.held == held)
        walk.reopen(after: 901)
        #expect(try walk.answer(after: 901).found.held == nil)
    }

    /// A fix too rough or too fast for a walk, no farther away, leaves it as it was.
    @Test func aFixWithNoBandLeavesAHeldWalk() async throws {
        for (accuracy, speed) in [(400.0, nil), (10.0, 6.0)] as [(Double, Double?)] {
            let walk = await HeldWalk()
            let held = try #require(try walk.answer(after: 0).found.held)
            await walk.take(north: 1600, accuracy: accuracy, speed: speed, after: 60)
            let next = try walk.answer(after: 60)
            #expect(next.found.hereBand == nil && next.found.held == held, "\(accuracy) m, \(speed ?? 0) m/s")
            #expect(Self.basis(next.state).minutes == held.minutes, "\(accuracy) m, \(speed ?? 0) m/s")
        }
    }

    /// A ride away from the terminal: the newer fix's longer figure replaces the walk held before it.
    @Test func aFartherFixBeatsAHeldWalk() async throws {
        let walk = await HeldWalk()
        let held = try #require(try walk.answer(after: 0).found.held)
        await walk.take(north: 8000, after: 60)
        let far = try walk.answer(after: 60)
        let drive = try #require(far.found.driveFloor)
        let line = far.found.straightFloor ?? 0
        let floor = max(Pace.pacedMinutes(drive, pace: "usual"), line)
        #expect(floor > held.minutes && far.found.held == held)
        let trip = try #require(far.state.plan.trip)
        let rows = Engine.tripRows(
            trip, board: far.state.board, now: walk.screen.now.addingTimeInterval(60), plan: far.state.plan, near: true, typed: [],
            departsToday: { _ in true })
        #expect(rows.basis.minutes == floor && rows.basis.driveFloor && !rows.basis.fromBand)
    }

    /// The buoy says the way the minutes come from, and none for the drive figure (track-continuum.md §3.4).
    @Test func theBuoyNamesTheWayItsMinutesComeFrom() async throws {
        func plan(_ run: (state: ClockState, found: TripHere), after seconds: Double, _ walk: HeldWalk) throws -> String {
            let mark = try #require(run.state.rail(now: walk.screen.now.addingTimeInterval(seconds)).marks.first { $0.id == "buoy" })
            return mark.status
        }
        let walk = await HeldWalk()
        let first = try walk.answer(after: 0)
        let held = try #require(first.found.held).minutes
        #expect(try plan(first, after: 0, walk) == "Walk \(held) min + 5 min margin")
        #expect(try plan(try walk.answer(after: 121), after: 121, walk) == "Walk \(held) min + 5 min margin")
        // Past the drive table, with a typed time shorter than the straight line at drive speed.
        let away = await HeldWalk()
        var drives = TripHereTests.settings
        drives.gettingThere = GettingThere.drive.rawValue
        drives.terminals = [TripWiring.work: TerminalTime(typedMinutes: 10)]
        await away.take(north: 60_000, after: 0)
        let far = try away.answer(after: 0, drives)
        let minutes = try #require(Self.basis(far.state).minutes)
        #expect(Self.basis(far.state).words.hasPrefix("at least \(minutes) min to the terminal"))
        #expect(try plan(far, after: 0, away) == "\(minutes) min to the terminal + 5 min margin")
        #expect(far.state.here?.demo == first.state.here?.demo, "the footnote keeps its demo markers")
        // A drive kept after its band is gone still says so.
        await away.take(north: 8000, after: 30)
        let drove = try #require(try away.answer(after: 30, drives).found.held).minutes
        let kept = try away.answer(after: 125, drives)
        #expect(kept.found.mode == nil && Self.basis(kept.state).words.hasPrefix("\(drove) min drive from where you were"))
        #expect(try plan(kept, after: 125, away) == "Drive \(drove) min + 5 min margin")
    }

    /// Precise location off for a moment: the hold counts for nothing, then stands again before the next fix lands.
    @Test func aHeldWalkComesBackWithLocation() async throws {
        let walk = await HeldWalk()
        let held = try #require(try walk.answer(after: 0).found.held)
        walk.fake.change(.granted(precise: false))
        #expect(
            walk.controller.tripHere(
                from: TripWiring.work, to: TripWiring.home, usualMinutes: 10, settings: TripHereTests.settings, near: true,
                now: walk.screen.now)
                == nil)
        walk.fake.change(.granted(precise: true))
        await walk.controller.settle()
        let back = try walk.answer(after: 30)
        #expect(back.found.held == held && Self.basis(back.state).minutes == held.minutes)
    }

    /// `Custom time` holds nothing, and the walk's hold is there again when the rider goes back to it.
    @Test func customTimeHoldsNothing() async throws {
        let walk = await HeldWalk()
        let held = try #require(try walk.answer(after: 0).found.held)
        var own = TripHereTests.settings
        own.gettingThere = GettingThere.other.rawValue
        own.gettingThereAsked = true
        #expect(try walk.answer(after: 30, own).found.held == nil)
        #expect(try walk.answer(after: 121).found.held == held)
    }

    /// With the walk held longer than the drive figure, the journey line counts the fix by the walk's limits.
    @Test func theJourneyLineTakesTheWalksLimitsWhileTheHoldWins() async throws {
        let walk = await HeldWalk()
        _ = try walk.answer(after: 0)
        await walk.take(north: 8000, after: 60)
        let now = walk.screen.now.addingTimeInterval(60)
        func until() throws -> TimeInterval? {
            try #require(
                walk.controller.tripHere(
                    from: TripWiring.work, to: TripWiring.home, usualMinutes: 10, settings: TripHereTests.settings, near: true, now: now)
            ).youUntil?.timeIntervalSince(now)
        }
        #expect(try until() == 90, "the drive figure is longer than the held walk")
        walk.controller.paceHold?.minutes = 200
        #expect(try until() == 120)
    }
}
