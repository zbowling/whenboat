import Foundation
import Testing

@testable import WhenBoatKit
@testable import WhenBoatUI

// The commute model's answer on Apple: the usual time, the buffer, the pace,
// the line allowance, at the terminal, and the estimate from where the rider
// is (`TripWiringTests` has the storage and the surfaces).

@Suite("Commute model: the answer with the usual time, the buffer and the pace")
struct TripAnswerTests {
    static func state(
        _ s: UserSettings, from: String = TripWiring.home, to: String = TripWiring.work, now: Date = TripWiring.morning
    ) throws -> ClockState {
        let usual = s.usualTime(terminal: from, locationOn: false)
        return try #require(
            ClockState.make(
                settings: s, store: TripWiring.store(now: now), now: now, deviceTimeZone: TripWiring.zone,
                leg: TripLeg(at: now, from: from, to: to, minutes: usual.minutes, mode: usual.mode)))
    }

    static func footnote(_ s: ClockState) -> String { s.answer.footnote.compactMap(\.text).joined(separator: " · ") }

    @Test func thePanelAndSheetUseTheArmedTravelTimeAndMargin() throws {
        let now = try #require(WBTime.parse("2026-12-07T16:48:00-08:00"))
        let state = try Self.state(DemoData.tripSettings(UserSettings()), from: TripWiring.work, to: TripWiring.home, now: now)
        let sailing = try #require(state.answer.primary?.sailing)
        let usual = state.reminderTiming(sailingId: sailing.id, armed: nil, now: now)
        #expect(usual.access.minutes == state.plan.accessMinutes && usual.margin == state.plan.marginMinutes)
        var armed = ReminderQueueTests.reminder(sailing.tripId, departs: "17:20", fires: "16:51", minutes: 22)
        armed.marginMinutes = 7
        #expect(armed.sailingId == sailing.id)
        let saved = state.reminderTiming(sailingId: sailing.id, armed: armed, now: now)
        #expect(saved.access.minutes == 22 && saved.margin == 7)
    }

    /// The footnote is the engine's: the time to the terminal, then the buffer only when there is one.
    @Test func theFootnoteSaysTheTimeAndTheBuffer() throws {
        var s = DemoData.tripSettings(UserSettings())
        #expect(Self.footnote(try Self.state(s)).hasPrefix("12 min to the terminal + 5 min early"))
        s.bufferMinutes = 0
        let plain = Self.footnote(try Self.state(s))
        #expect(plain.hasPrefix("12 min to the terminal") && !plain.contains("early"))
        // A new install: the default 10 minutes and the default 5 early (2026-12-07).
        #expect(Self.footnote(try Self.state(UserSettings())).hasPrefix("10 min to the terminal + 5 min early"))
    }

    /// `Your usual` only once a date before today gives the learned minutes
    /// (pace/cases.json `usual` pastDate): a first run's look from today
    /// keeps its number with the terminal's words, on every surface that
    /// follows the decision too.
    @Test func yourUsualNeedsADateBeforeToday() throws {
        func footnote(pastDate: Bool) throws -> String {
            let leg = TripLeg(
                at: TripWiring.morning, from: TripWiring.home, to: TripWiring.work, minutes: 21, mode: .walk, pastDate: pastDate)
            let state = ClockState.make(
                settings: UserSettings(), store: TripWiring.store(now: TripWiring.morning), now: TripWiring.morning,
                deviceTimeZone: TripWiring.zone, leg: leg)
            return Self.footnote(try #require(state))
        }
        #expect(try footnote(pastDate: true).hasPrefix("Your usual 21 min walk"))
        #expect(try footnote(pastDate: false).hasPrefix("21 min to the terminal"))
        // A decision written before legs carried `pastDate`: the minutes stand, the words wait for the next decision.
        let json =
            #"{"madeAt":"2026-12-07T16:00:00Z","timeline":[{"at":"2026-12-07T16:00:00Z","from":"a","to":"b","minutes":21,"mode":"walk"}]}"#
        let usual = try #require(try JSONDecoder.wb.decode(TripDecision.self, from: Data(json.utf8)).timeline.first).usual
        #expect(usual.minutes == 21 && usual.source == .learned && usual.mode == .walk && !usual.pastDate)
    }

    /// Each leg dates the memory against its own start: a first day's looks
    /// are today's for this evening's leg and a date before the day of
    /// tomorrow's, so only tomorrow's says `Your usual` (pace `usual`
    /// pastDate). The minutes are the same either way.
    @Test func eachLegDatesTheMemoryAtItsStart() throws {
        let s = UserSettings()
        let store = TripWiring.store(now: TripWiring.evening)
        let scene = try #require(TripScene.make(store: store, now: TripWiring.evening))
        let today = WBTime.localDate(TripWiring.evening, scene.timeZone)
        func look(_ from: String, _ to: String, at minute: Int, hi: Int) -> TripEntry {
            TripEntry(
                date: today, near: from, from: from, to: to, firstAt: minute, lastAt: minute, boatAt: nil, picked: false,
                guessed: false, est: TripEstimate(mode: .walk, hi: hi, floor: hi - 5), seeded: false)
        }
        let memory = [
            look(TripWiring.home, TripWiring.work, at: 8 * 60, hi: 21), look(TripWiring.work, TripWiring.home, at: 16 * 60 + 45, hi: 18),
        ]
        let decision = TripChooser.decision(
            .init(
                scene: scene, now: TripWiring.evening, pick: nil, memory: memory, seed: nil,
                usual: { s.usualTime(terminal: $0, memory: memory, locationOn: false, now: $1, timeZone: scene.timeZone) }))
        let first = try #require(decision.timeline.first)
        #expect(first.from == TripWiring.work && first.minutes == 18 && first.pastDate == false)
        let later = decision.timeline.filter { WBTime.localDate($0.at, scene.timeZone) > today }
        #expect(!later.isEmpty, "the timeline reaches tomorrow")
        #expect(later.allSatisfy { $0.pastDate == true && $0.minutes == ($0.from == TripWiring.home ? 21 : 18) })
    }

    /// The buffer and the typed time each move the leave-by earlier, minute for minute.
    @Test func theBufferAndTheTimeMoveTheLeaveByEarlier() throws {
        var s = UserSettings()
        s.terminals = [TripWiring.home: TerminalTime(typedMinutes: 12)]
        s.bufferMinutes = 0
        let early7 = WBTime.parse("2026-12-07T07:30:00-08:00")!
        let base = try #require(try Self.state(s, now: early7).answer.primary)
        s.bufferMinutes = 5
        let early = try #require(try Self.state(s, now: early7).answer.primary)
        #expect(early.sailing.id == base.sailing.id)
        #expect(early.leaveBy == base.leaveBy.addingTimeInterval(-300))
        #expect(base.leaveBy == base.departure.addingTimeInterval(-12 * 60))
    }

    /// A boarding line is only ever an allowance: with it the leave-by is
    /// never later than without, for every boat of the day, for a driver.
    @Test func aLineNeverMakesALeaveByLater() throws {
        var s = DemoData.tripSettings(UserSettings())
        s.gettingThere = GettingThere.drive.rawValue
        s.terminals[TripWiring.home] = TerminalTime(typedMinutes: 12)
        let with = try Self.state(s)
        #expect(with.plan.trip?.line == true)
        var none = with.plan
        none.line = nil
        none.trip?.line = false
        for sailing in with.board.sailings {
            let a = Engine.evaluate(sailing, now: TripWiring.morning, plan: with.plan)
            let b = Engine.evaluate(sailing, now: TripWiring.morning, plan: none)
            #expect(a.leaveBy <= b.leaveBy, "\(sailing.id)")
        }
        // A walker, a terminal reached the rider's own way and a dock never take the line.
        s.gettingThere = GettingThere.walk.rawValue
        #expect(try Self.state(s).plan.trip?.line == false)
        s.gettingThere = GettingThere.drive.rawValue
        s.terminals[TripWiring.home] = TerminalTime(typedMinutes: 12, ownTime: true)
        #expect(try Self.state(s).plan.trip?.line == false)
        // A migrated commute keeps the line exactly where it had it: on the
        // leg that drove, whatever `Getting there` became (`walk` for a mixed
        // commute).
        s.gettingThere = GettingThere.walk.rawValue
        s.terminals[TripWiring.home] = TerminalTime(typedMinutes: 12, drove: true)
        #expect(try Self.state(s).plan.trip?.line == true)
        // pace/cases.json `usualLine` `typed-drive`: under `Drive` a typed time takes the line too.
        s.gettingThere = GettingThere.drive.rawValue
        s.terminals[TripWiring.home] = TerminalTime(typedMinutes: 12)
        #expect(try Self.state(s).plan.trip?.line == true)
    }

    /// At the terminal: the boat's departure, with no leave time to count down.
    @Test func atTheTerminalTheAnswerIsTheDeparture() throws {
        let typed = try Self.state(DemoData.tripSettings(UserSettings()))
        let here = TripHere(
            here: nil, mode: .walk, held: nil, hereBand: nil, driveFloor: nil, atFrom: true, suppressReach: true, est: nil)
        let at = typed.tripLocated(here, now: TripWiring.morning, deviceTimeZone: TripWiring.zone)
        #expect(at.answer.state == .atTerminal)
        #expect(at.answer.text.headline.hasPrefix("Departs"))
        #expect(at.answer.text.detail.contains("You're at the terminal"))
        #expect(at.answer.spoken.contains("at the terminal"))
        // No estimate in hand changes nothing.
        #expect(
            typed.tripLocated(nil, now: TripWiring.morning, deviceTimeZone: TripWiring.zone).answer.text.headline
                == typed.answer.text.headline)
    }

    /// At the terminal a later boat can still be shown in the panel, and the
    /// headline counts to its departure (docs/domain/leave-time.md "A picked sailing").
    @Test func atTheTerminalALaterBoatCanBeShown() throws {
        let here = TripHere(
            here: nil, mode: .walk, held: nil, hereBand: nil, driveFloor: nil, atFrom: true, suppressReach: true, est: nil)
        let at = try Self.state(DemoData.tripSettings(UserSettings()))
            .tripLocated(here, now: TripWiring.morning, deviceTimeZone: TripWiring.zone)
        let rows = at.rows(limit: nil, armed: [], now: TripWiring.morning).filter { $0.kind == .atTerminal }
        let next = try #require(rows.first { $0.sailing.id == at.answer.primary?.sailing.id })
        let later = try #require(rows.first { $0.sailing.id == at.answer.next?.sailing.id })
        #expect(at.canShow(next) && at.isShowing(next.sailing.id))
        #expect(at.canShow(later) && !at.isShowing(later.sailing.id))

        let picked = try #require(at.picking(later.sailing.id, now: TripWiring.morning, deviceTimeZone: TripWiring.zone))
        #expect(picked.answer.state == .atTerminal && picked.answer.picked)
        #expect(picked.answer.primary?.sailing.id == later.sailing.id)
        #expect(picked.answer.text.headline.hasPrefix("Departs"))
        #expect(picked.canShow(later) && picked.isShowing(later.sailing.id))
        #expect(picked.canShow(next) && !picked.isShowing(next.sailing.id))
    }

    /// `state` answered again at `now`, as the app does each minute.
    static func moved(_ state: ClockState, to now: Date) -> ClockState? {
        var s = state
        s.answer = Engine.answer(
            board: s.board, now: now, plan: s.plan, here: s.here, deviceTimeZone: TripWiring.zone, style: s.style, lang: s.lang)
        return s
    }

    /// Every boat that can be caught shows in the panel, the one already
    /// there included, and so does one past its leave time that hasn't left
    /// (docs/domain/leave-time.md "A picked sailing").
    @Test func aRowTapShowsEveryBoatThatMightBeCaughtAndNoOther() throws {
        let state = try Self.state(DemoData.tripSettings(UserSettings()))
        let rows = state.rows(limit: nil, armed: [], now: TripWiring.morning)
        #expect(rows.contains { state.isShowing($0.sailing.id) })
        for row in rows where row.kind == .leave { #expect(state.canShow(row), "\(row.departure)") }

        let first = try #require(rows.first { $0.kind == .leave })
        let leaveBy = try #require(state.answer.primary?.leaveBy)
        let past = try #require(
            state.rows(limit: nil, armed: [first.reminderKey], now: leaveBy.addingTimeInterval(60)).first { $0.id == first.id })
        #expect(past.armed && past.kind == .pastLeaveTime)
        let late = leaveBy.addingTimeInterval(60)
        let next = try #require(TripAnswerTests.moved(state, to: late))
        #expect(next.answer.primary?.sailing.id != past.id)
        #expect(next.canShow(past))
        let held = try #require(next.picking(past.id, now: late, deviceTimeZone: TripWiring.zone))
        #expect(held.answer.isPastLeaveTime && !next.answer.isPastLeaveTime, "nothing left to be reminded of")
        #expect(held.isShowing(past.id) && held.answer.text.headline == "Leave now")
        let gone = try #require(WBTime.parse(past.sailing.scheduledDeparture))
        #expect(next.picking(past.id, now: gone, deviceTimeZone: TripWiring.zone) == nil, "it has left")

        var cannot = past
        cannot.kind = .cannot
        #expect(!next.canShow(cannot))
    }

    /// Beyond the walk table at 8:00 PM, tomorrow's 7:10 is the next boat and
    /// the 8:10 is still in port: the footnote keeps the drive floor (18) its
    /// row used, as on Android and the web.
    @Test func theBoatStillInPortKeepsTheDriveFloor() throws {
        let board = Fixtures.decode(DepartureBoard.self, Fixtures.json("scenarios/here-browse-farther.json")["board"]!)
        let trip = TripPlan(
            usual: UsualTime(minutes: 10, source: .standard, mode: nil), pace: "usual",
            driveFloor: PaceMinutes(hiMinutes: 18, floorMinutes: 9))
        let plan = Plan(accessMinutes: 10, marginMinutes: 0, placeLabel: nil, trip: trip)
        let now = try #require(WBTime.parse("2026-12-07T20:00:00-08:00"))
        let a = Engine.answer(board: board, now: now, plan: plan, deviceTimeZone: board.timeZone, style: .h12)
        #expect(a.text.headline == "Past your leave time")
        #expect(a.footnote.first?.text == "at least 18 min to the terminal")
    }

    /// At FROM the boat still in port is right there: never out of reach by
    /// the table (the 8:10 delayed to 8:20 at 8:12, a confident walk band
    /// whose reach, 20, arrives after 8:20 plus the last boat's 5 minutes).
    @Test func atFromTheBoatStillInPortIsNeverOutOfReach() throws {
        var board = Fixtures.decode(DepartureBoard.self, Fixtures.json("scenarios/here-browse-farther.json")["board"]!)
        let i = try #require(board.sailings.firstIndex { $0.tripId == "T2010" })
        board.sailings[i].predictedDeparture = "2026-12-07T20:20:00-08:00"
        board.sailings[i].predictionObservedAt = "2026-12-07T20:08:00-08:00"
        let now = try #require(WBTime.parse("2026-12-07T20:12:00-08:00"))
        let here = Here(
            mode: .walk, status: .band, band: TravelBand(loMinutes: 15, hiMinutes: 20, reachMinutes: 20, observedAt: now, confident: true))
        func answer(atFrom: Bool) -> Answer {
            let trip = TripPlan(usual: UsualTime(minutes: 10, source: .typed, mode: nil), pace: "usual", atFrom: atFrom)
            let plan = Plan(accessMinutes: 10, marginMinutes: 0, placeLabel: nil, trip: trip)
            return Engine.answer(board: board, now: now, plan: plan, here: here, deviceTimeZone: board.timeZone, style: .h12)
        }
        #expect(answer(atFrom: false).text.headline == "Too late to walk")
        let at = answer(atFrom: true).text
        #expect(at.headline == "Leave now")
        #expect(at.detail == "Might make the 8:10 ferry · last boat today · est. 8:20")
    }

    /// A slower pace is never a later leave-by, and no pace changes a time the rider typed.
    @Test func paceNeverTouchesATypedTime() throws {
        var s = DemoData.tripSettings(UserSettings())
        var seen: [Date] = []
        for step in Pace.steps {
            s.pace = step.id
            seen.append(try #require(try Self.state(s).answer.primary).leaveBy)
        }
        #expect(Set(seen).count == 1)
    }
}

@Suite("Commute model: the estimate from where the rider is")
@MainActor
struct TripHereTests {
    /// The main screen's order: the fix, the terminal, the estimate to FROM, the answer.
    static func located(
        _ screen: DemoScreen, _ settings: UserSettings, north metres: Int, table: TravelTable? = DemoTravel.table(.bay)
    ) async throws -> (typed: ClockState, here: ClockState, found: TripHere?) {
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: metres), screen.fix(north: metres), screen.fix(north: metres)]
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { table })
        c.findsTerminal = true
        c.setEnabled(true)
        c.show()
        await c.settle()
        let usual = settings.usualTime(terminal: TripWiring.work, locationOn: true)
        let typed = try #require(
            ClockState.make(
                settings: settings, store: screen.store, now: screen.now, deviceTimeZone: DemoData.zone,
                leg: TripLeg(at: screen.now, from: TripWiring.work, to: TripWiring.home, minutes: usual.minutes, mode: usual.mode),
                usual: usual))
        let found = c.tripHere(
            from: TripWiring.work, to: TripWiring.home, usualMinutes: usual.minutes, settings: settings,
            near: Engine.near(board: typed.board, now: screen.now, plan: typed.plan), now: screen.now)
        return (typed, typed.tripLocated(found, now: screen.now, deviceTimeZone: DemoData.zone), found)
    }

    static var settings: UserSettings {
        var s = UserSettings()
        s.clock = .h12
        s.useLocation = true
        s.seed = TripPair(from: TripWiring.work, to: TripWiring.home)
        return s
    }

    /// Beyond the walk table, near departure: `Departs in …`, no leave time,
    /// `Too far to walk from here` in the footnote, and no directions button (travel-time.md "Too far from
    /// here"). Driving from there keeps a leave time, never below the
    /// straight line at 100 km/h.
    @Test func beyondTheWalkTableIsTooFarToWalk() async throws {
        let screen = DemoScreen(at: "2026-12-07T16:20:00-08:00")
        let r = try await Self.located(screen, Self.settings, north: 30_000)
        #expect(r.found?.tooFar?.mode == .walk)
        #expect(
            r.here.answer.state == .untimed && r.here.answer.tooFar,
            "never No more boats today, though 30 km at 6 km/h leaves no boat catchable")
        #expect(r.here.answer.text.headline.hasPrefix("Departs in "))
        #expect(r.here.answer.footnote.first?.text == "Too far to walk from here")
        #expect(r.here.answer.primary != nil)
        #expect(r.here.hidesDirections(gettingThere: "walk"))
        // Today's rows give the departure and the arrival; Woodstock, with no arrivals, the departure alone.
        let row = try #require(r.here.rows(limit: 1, armed: [], now: screen.now).first)
        #expect(row.kind == .noLeaveTime && r.here.canShow(row) && row.statusText.hasPrefix("arrives "))
        let dock = row.rowModel(day: nil, arrivals: false)
        #expect(dock.statusText.isEmpty && !dock.spokenLabel.contains("arrives") && dock.spokenLabel == "\(row.spokenDeparture) ferry")
        #expect(r.typed.answer.state == .leaveNow, "the same trip without the fix counts down as before")
        // A row's reminder sheet starts at the straight line, never the usual time's leave-by.
        let floor = try #require(r.found?.straightFloor)
        let sheet = ReminderPlanner.sheetAccessMinutes(
            board: r.here.board, sailingId: row.sailing.id, plan: r.here.plan, here: r.here.here, armedMinutes: nil,
            now: screen.now, style: .h12)
        #expect(floor > r.here.plan.accessMinutes && sheet.minutes == floor)
        var drive = Self.settings
        drive.gettingThere = GettingThere.drive.rawValue
        let d = try await Self.located(screen, drive, north: 30_000)
        #expect(d.found?.tooFar == nil)
        #expect(!d.here.answer.tooFar)
        #expect((d.found?.straightFloor ?? 0) > 0, "the straight line at 100 km/h")
    }

    /// Far from the terminal the walk from here is longer than the default
    /// 10 minutes: the leave-by moves earlier, never later, at every pace,
    /// and a slower pace is never later than a quicker one.
    @Test func aLongWalkMovesTheLeaveByEarlierAtEveryPace() async throws {
        let screen = DemoScreen(at: "2026-12-07T16:20:00-08:00")
        var byPace: [String: Date] = [:]
        for step in Pace.steps {
            var s = Self.settings
            s.pace = step.id
            let r = try await Self.located(screen, s, north: 1600)
            let typed = try #require(r.typed.answer.primary)
            let here = try #require(r.here.answer.primary)
            #expect(r.found?.hereBand != nil, "an estimate from here at \(step.id)")
            if here.sailing.id == typed.sailing.id { #expect(here.leaveBy <= typed.leaveBy, "\(step.id)") }
            #expect(here.departure >= typed.departure, "\(step.id): never an earlier boat than the usual time allows")
            byPace[step.id] = Engine.evaluateAll(board: r.here.board, now: screen.now, plan: r.here.plan, here: r.here.here).map(\.leaveBy)
                .min()
            #expect(r.here.answer.footnote.contains { ($0.text ?? "").contains("walk from here") }, "\(step.id)")
        }
        let quick = try #require(byPace["quick"])
        let usual = try #require(byPace["usual"])
        let slow = try #require(byPace["unhurried"])
        #expect(slow <= usual && usual <= quick)
    }

    /// A drive trip's band is the main screen's for the same fix: both plan
    /// with the table's park-and-walk, and a migrated rider's stored
    /// browse-era parking is never read (as Android's
    /// `LiveTripTest.aDriveTripPlansWithTheMainScreensParking`).
    @Test func aDriveTripPlansWithTheMainScreensParking() async throws {
        let screen = DemoScreen(at: "2026-12-07T16:20:00-08:00")
        var s = Self.settings
        s.gettingThere = GettingThere.drive.rawValue
        s.gettingThereAsked = true
        s.parkAndWalkMinutes = 3
        let r = try await Self.located(screen, s, north: 1600)
        #expect(r.found?.mode == .drive)
        let main = try #require(r.found?.hereBand)
        let table = try #require(DemoTravel.table(.bay))
        let fix = screen.fix(north: 1600)
        // The stored value would change the band: the check can't pass by accident.
        let stored = try #require(
            Travel.band(table: table, terminal: TripWiring.work, mode: .drive, fix: fix, now: screen.now, parking: 3, previous: nil).band)
        #expect(stored.hiMinutes != main.hiMinutes)
        var bands = LiveTripBands(from: TripWiring.work, to: TripWiring.home, mode: .drive)
        let trip = try #require(bands.here(table: table, fix: fix, now: screen.now).band)
        #expect(trip.loMinutes == main.loMinutes && trip.hiMinutes == main.hiMinutes)
        #expect(trip.floorMinutes == main.floorMinutes)
    }

    /// A long walk stays the walk: WhenBoat never switches to a drive by
    /// itself (`Walk or drive` was removed in 1.1, and a stored `auto` that
    /// hasn't migrated yet is the walk too).
    @Test func aLongWalkStaysTheWalk() async throws {
        let screen = DemoScreen(at: "2026-12-07T16:20:00-08:00")
        var s = Self.settings
        #expect(try await Self.located(screen, s, north: 1600).found?.mode == .walk)
        s.gettingThere = "auto"
        s.gettingThereAsked = true
        #expect(try await Self.located(screen, s, north: 1600).found?.mode == .walk)
    }

    /// At the terminal the controller says so, and the answer is the departure.
    @Test func atTheTerminalTheControllerSaysSo() async throws {
        let screen = DemoScreen(at: "2026-12-07T16:48:00-08:00")
        let r = try await Self.located(screen, Self.settings, north: 0)
        #expect(r.found?.atFrom == true)
        #expect(r.here.answer.state == .atTerminal)
    }

    /// The gate is read at the moment of the answer: once the fix that put
    /// the rider there is stale (120 s), the answer is a leave time again,
    /// and the answer says when that happens.
    @Test func atTheTerminalLapsesWithItsFix() async throws {
        let screen = DemoScreen(at: "2026-12-07T16:48:00-08:00")
        let r = try await Self.located(screen, Self.settings, north: 0)
        let until = try #require(r.found?.gateUntil)
        #expect(until == screen.now.addingTimeInterval(Double(NearConstants.maxAgeSeconds) + 0.001))
        #expect(r.here.answer.changes.contains(until), "the screen is worked out again when the gate goes stale")
        // The same controller, no new fix, two minutes and a bit later: no longer at the terminal.
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: 0)]
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.findsTerminal = true
        c.setEnabled(true)
        c.show()
        await c.settle()
        let later = until.addingTimeInterval(1)
        let found = c.tripHere(
            from: TripWiring.work, to: TripWiring.home, usualMinutes: 10, settings: Self.settings,
            near: true, now: later)
        #expect(found?.atFrom == false && found?.suppressReach == false && found?.gateUntil == nil)
    }

    /// `Finding your terminal…` says "a long way" only when a fix said so: a
    /// close pair still waiting for its confirming fix has a likely terminal.
    @Test func aWaitingFixIsNeverALongWay() async throws {
        let screen = DemoScreen(at: "2026-12-07T16:48:00-08:00")
        let fake = FakeLocationProvider(.granted(precise: true))
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.findsTerminal = true
        c.setEnabled(true)
        c.show()
        await c.settle()
        c.fix = screen.fix(north: 0)
        c.failed = false
        c.nearHold = NearHold(
            terminal: nil, candidates: [], lastAt: nil, confirmed: false,
            challenger: .init(terminal: TripWiring.work, at: screen.now), demo: TravelDemo(table: true, location: false))
        #expect(c.findOutcome == .likely)
        #expect(c.likely?.terminal == TripWiring.work)
        c.nearHold = nil
        #expect(c.likely == nil)
        for (off, outcome) in [(NearOff.far, FindOutcome.far), (.outOfArea, .far), (.onWater, .noFix), (.stale, .noFix)] {
            c.lastNearest = Nearest(
                terminal: nil, candidates: [], via: nil, off: off, close: false, precise: true, observedAt: screen.now,
                demo: TravelDemo(table: true, location: false))
            #expect(c.findOutcome == outcome, "\(off)")
        }
    }

    /// Bike (travel-time.md "Bike"): the ride from here, from the bike layer,
    /// with its own words; never the walk's or the drive's figure.
    @Test func aRideUsesTheBikeLayer() async throws {
        let screen = DemoScreen(at: "2026-12-07T16:20:00-08:00")
        var s = Self.settings
        s.gettingThere = GettingThere.bike.rawValue
        s.gettingThereAsked = true
        let r = try await Self.located(screen, s, north: 1600)
        #expect(r.found?.mode == .bike)
        let band = try #require(r.found?.hereBand)
        #expect(band.loMinutes >= 1, "the minute to wheel the bike aboard")
        let words = r.here.answer.footnote.compactMap(\.text)
        #expect(words.contains { $0.contains("bike ride from here") }, "\(words)")
        #expect(!words.contains { $0.contains("walk from here") || $0.contains("drive from here") }, "\(words)")
        // A ride is never longer than the same walk from the same place.
        var w = Self.settings
        w.gettingThereAsked = true
        let walk = try #require(try await Self.located(screen, w, north: 1600).found?.hereBand)
        #expect(band.hiMinutes < walk.hiMinutes)
    }

    /// Beyond the walk table the journey line counts the fix by the drive's
    /// limits only while the drive floor sets the leave time (labels
    /// `youLocations` `mode`, as on Android and the web): a usual time
    /// longer than the drive figure keeps the walk's (120 s, not 90 s).
    @Test func theJourneyLineTakesTheDrivesLimitsOnlyWhenTheFloorWins() async throws {
        let screen = DemoScreen(at: "2026-12-07T16:20:00-08:00")
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: 8000), screen.fix(north: 8000), screen.fix(north: 8000)]
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.findsTerminal = true
        c.setEnabled(true)
        c.show()
        await c.settle()
        var s = Self.settings
        s.gettingThereAsked = true
        func until(_ usual: Int) throws -> TimeInterval? {
            let found = try #require(
                c.tripHere(from: TripWiring.work, to: TripWiring.home, usualMinutes: usual, settings: s, near: true, now: screen.now))
            #expect(found.mode == nil && found.driveFloor != nil, "beyond the walk table, inside the drive's")
            return found.youUntil?.timeIntervalSince(screen.now)
        }
        #expect(try until(5) == 90, "the drive figure beats 5 min: the floor sets the leave time")
        #expect(try until(200) == 120, "200 min beats the drive figure: no floor, the walk's limits")
    }

    /// A table built before bike (no bike layer): Bike keeps the usual time,
    /// never the walk's or the drive's estimate.
    @Test func aTableWithoutBikeKeepsTheUsualTime() async throws {
        let screen = DemoScreen(at: "2026-12-07T16:20:00-08:00")
        var s = Self.settings
        s.gettingThere = GettingThere.bike.rawValue
        s.gettingThereAsked = true
        var old = try #require(DemoTravel.table(.bay))
        for id in old.terminals.keys {
            old.terminals[id]?.bike = nil
            old.terminals[id]?.bikeBoardingMinutes = nil
        }
        let r = try await Self.located(screen, s, north: 1600, table: old)
        #expect(r.found?.hereBand == nil)
        #expect(r.here.answer.primary?.leaveBy == r.typed.answer.primary?.leaveBy)
    }

    /// `Trips WhenBoat remembers`: a look kept by bike says so in the
    /// engine's words (`12 min bike ride away`), as on Android and the web.
    @Test func theMemoryListSaysBikeRide() {
        let entry = TripEntry(
            date: "2026-12-07", near: TripWiring.home, from: TripWiring.home, to: TripWiring.work, firstAt: 405, lastAt: 405,
            boatAt: nil, picked: false, guessed: false, est: TripEstimate(mode: .bike, hi: 9, floor: 9), seeded: false)
        let row = TripMemoryText.row(entry, index: 0, name: { $0 }, appName: "WhenBoat", timeZone: TripWiring.zone, style: .h12)
        #expect(row.detail.hasSuffix("9 min bike ride away"), "\(row.detail)")
        #expect(row.spoken.contains("9 minute bike ride away"), "\(row.spoken)")
    }

    // MARK: A held walk with no band (commute-model.md "The candidate, the hold and the basis")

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

    /// Precise location off for a moment: the hold counts for nothing, then stands again before the next fix lands.
    @Test func aHeldWalkComesBackWithLocation() async throws {
        let walk = await HeldWalk()
        let held = try #require(try walk.answer(after: 0).found.held)
        walk.fake.change(.granted(precise: false))
        #expect(
            walk.controller.tripHere(
                from: TripWiring.work, to: TripWiring.home, usualMinutes: 10, settings: Self.settings, near: true, now: walk.screen.now)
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
        var own = Self.settings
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
                    from: TripWiring.work, to: TripWiring.home, usualMinutes: 10, settings: Self.settings, near: true, now: now)
            ).youUntil?.timeIntervalSince(now)
        }
        #expect(try until() == 90, "the drive figure is longer than the held walk")
        walk.controller.paceHold?.minutes = 200
        #expect(try until() == 120)
    }

    /// A terminal the rider reaches their own way never takes an estimate.
    @Test func ownTimeNeverTakesAnEstimate() async throws {
        let screen = DemoScreen(at: "2026-12-07T16:20:00-08:00")
        var s = Self.settings
        s.terminals[TripWiring.work] = TerminalTime(typedMinutes: 15, ownTime: true)
        let r = try await Self.located(screen, s, north: 1600)
        #expect(r.found?.hereBand == nil)
        #expect(r.here.answer.primary?.leaveBy == r.typed.answer.primary?.leaveBy)
    }
}
