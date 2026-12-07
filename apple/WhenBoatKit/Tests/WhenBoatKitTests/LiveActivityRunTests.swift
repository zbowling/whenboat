import Foundation
import Testing

@testable import WhenBoatKit

// The app's side of the Live Activity (docs/domain/live-activity.md): what it
// keeps in the activity, what it does with each result, the trip's gate and
// the scripted demo trips. ActivityKit itself is in the app.

@Suite("Live Activity wiring")
struct LiveActivityRunTests {
    static func result(_ group: String, _ id: String, _ style: ClockStyle = .h12) -> LiveResult {
        let c = LiveFixture.cases(group).first { $0["id"] as? String == id }!
        return run(c, style)
    }

    /// `LiveFixture.run`'s inputs, returning the engine's result itself.
    static func run(_ c: [String: Any], _ style: ClockStyle) -> LiveResult {
        let i = c["input"] as! [String: Any]
        let board = (i["board"] as? String).map {
            Fixtures.decode(DepartureBoard.self, (LiveFixture.doc["boards"] as! [String: Any])[$0]!)
        }
        let st = i["settings"] as! [String: Any]
        let plan = st["plan"] as! [String: Any]
        let settings = LiveSettings(
            accessMinutes: plan["accessMinutes"] as! Int, marginMinutes: plan["marginMinutes"] as! Int,
            mode: TravelMode(rawValue: plan["mode"] as! String)!, pace: st["pace"] as! String,
            variant: LiveVariant(rawValue: st["variant"] as! String)!, noun: st["noun"] as! String,
            deviceZone: st["deviceZone"] as! String, style: style)
        let alert = (i["alert"] as? [String: Any]).map {
            LiveAlert(
                sailingId: $0["sailingId"] as! String, fireAt: Fixtures.date($0["fireAt"])!, accessMinutes: $0["accessMinutes"] as! Int,
                marginMinutes: $0["marginMinutes"] as! Int)
        }
        let seen = ((i["memory"] as! [String: Any])["cannotSeen"] as? [String: Any]).map {
            LiveMemory.Seen(sailingId: $0["sailingId"] as! String, observedAt: Fixtures.date($0["observedAt"])!)
        }
        return LiveContent.make(
            board: board, follow: LiveFixture.followIn(i["follow"] as! [String: Any]), now: Fixtures.date(i["now"])!, settings: settings,
            alert: alert, here: LiveFixture.here(i["here"]), memory: LiveMemory(cannotSeen: seen))
    }

    static func state(_ r: LiveResult, offset: TimeInterval = 0) -> LiveActivityState? {
        switch LiveActivityRun.action(r, offset: offset, previous: nil) {
        case .update(let s, _, _), .end(let s, _): s
        default: nil
        }
    }

    // MARK: The content state

    /// ActivityKit refuses a content state over 4 KB: every fixture case,
    /// both clocks, with its follow state and a demo offset, fits.
    @Test func everyContentStateFitsIn4KB() throws {
        var largest = (0, "")
        for g in LiveFixture.groups {
            for c in LiveFixture.cases(g) {
                for style in ClockStyle.allCases {
                    guard let s = Self.state(Self.run(c, style), offset: 123_456.789) else { continue }
                    let bytes = try JSONEncoder().encode(s).count
                    if bytes > largest.0 { largest = (bytes, "\(c["id"]!) \(style)") }
                }
            }
        }
        #expect(largest.0 < 4096, "\(largest.1): \(largest.0) bytes")
        #expect(largest.0 > 1000, "the check measured something")
    }

    @Test func theStateRoundTripsAndDrawsTheFallbackWhenStale() throws {
        let s = try #require(Self.state(Self.result("countdown", "countdown")))
        #expect(try JSONDecoder().decode(LiveActivityState.self, from: JSONEncoder().encode(s)) == s)
        #expect(s.shown(stale: false) == s.face)
        #expect(s.shown(stale: true) == s.fallback)
        #expect(s.shown(stale: true).big != s.face.big, "the fallback counts to departure, never Leave in")
    }

    // MARK: Actions

    @Test func showPostsWithTheStaleDateOnTheDeviceClock() throws {
        let r = Self.result("countdown", "countdown")
        guard case .update(let s, let stale, let alert) = LiveActivityRun.action(r, offset: 60, previous: nil) else {
            Issue.record("expected an update")
            return
        }
        #expect(stale == r.content!.face.staleAt!.addingTimeInterval(60))
        #expect(alert == nil)
        #expect(s.follow == r.follow)
        #expect(s.wall(s.face.leaveBy) == s.face.leaveBy.addingTimeInterval(60))
        #expect(s.engine(s.wall(s.face.leaveBy)) == s.face.leaveBy)
    }

    @Test func keepEndAndEndNow() throws {
        #expect(LiveActivityRun.action(Self.result("follow", "follow-no-board"), offset: 0, previous: nil) == .keep)
        #expect(LiveActivityRun.action(Self.result("follow", "follow-unverified-board"), offset: 0, previous: nil) == .keep)
        #expect(LiveActivityRun.action(Self.result("follow", "follow-gone-after-departure"), offset: 0, previous: nil) == .endNow)
        let gone = Self.result("follow", "follow-gone")
        guard case .end(let s, let dismiss) = LiveActivityRun.action(gone, offset: 5, previous: nil) else {
            Issue.record("expected final content")
            return
        }
        #expect(dismiss == gone.content!.face.dismissAt!.addingTimeInterval(5))
        #expect(s.fallback == nil && s.stopLocation)
    }

    @Test func theTripsOneAlertIsPassedOnOnce() throws {
        let first = Self.result("trip", "trip-cannot-next-boat")
        guard case .update(_, _, let alert) = LiveActivityRun.action(first, offset: 0, previous: nil) else {
            Issue.record("expected an update")
            return
        }
        #expect(alert != nil)
        let again = Self.result("trip", "trip-cannot-again")
        guard case .update(_, _, let none) = LiveActivityRun.action(again, offset: 0, previous: nil) else {
            Issue.record("expected an update")
            return
        }
        #expect(none == nil)
    }

    /// The minimal ring keeps its start while it counts to the same instant.
    @Test func theRingKeepsItsStart() throws {
        let earlier = try #require(Self.state(Self.result("countdown", "countdown")))
        let later = Self.result("countdown", "countdown-one-second-before-leave-by")
        guard case .update(let s, _, _) = LiveActivityRun.action(later, offset: 0, previous: earlier) else {
            Issue.record("expected an update")
            return
        }
        #expect(s.face.compact?.timer?.start == earlier.face.compact?.timer?.start)
        #expect(!LiveActivityRun.changes(s, from: earlier), "nothing a presentation draws changed")
    }

    @Test func aChangedClaimPostsAndARenewalPostsBeforeItGoesStale() throws {
        let onTrack = try #require(Self.state(Self.result("trip", "trip-on-track")))
        let close = try #require(Self.state(Self.result("trip", "trip-just-behind")))
        #expect(LiveActivityRun.changes(close, from: onTrack))
        // The same claim from a band 20 s newer: not a change, but a renewal once within 45 s of staleAt.
        var renewed = onTrack
        renewed.face.staleAt = onTrack.face.staleAt!.addingTimeInterval(20)
        #expect(!LiveActivityRun.changes(renewed, from: onTrack))
        let stale = onTrack.face.staleAt!
        #expect(!LiveActivityRun.needsRenewal(onTrack, next: renewed, now: stale.addingTimeInterval(-46)))
        #expect(LiveActivityRun.needsRenewal(onTrack, next: renewed, now: stale.addingTimeInterval(-44)))
        #expect(!LiveActivityRun.needsRenewal(onTrack, next: onTrack, now: stale.addingTimeInterval(-10)), "not without a newer band")
    }

    @Test func theAppLooksAgainAtTheNextChangeOrTheEnd() throws {
        let a = try #require(Self.state(Self.result("countdown", "countdown")))
        let b = try #require(Self.state(Self.result("countdown", "countdown-at-last-call")))
        #expect(LiveActivityRun.nextLook([a, b]) == a.face.nextChangeAt)
        let ended = try #require(Self.state(Self.result("trip", "trip-departed")))
        #expect(LiveActivityRun.nextLook([ended]) == ended.face.dismissAt)
        #expect(LiveActivityRun.nextLook([]) == nil)
    }

    @Test func theFloorComesOnlyFromThisActivitysAlert() {
        let r = ArmedReminder.sample
        #expect(LiveActivityRun.alert([r], key: r.key)?.fireAt == r.fireAt)
        #expect(LiveActivityRun.alert([r], key: "other") == nil)
    }

    // MARK: The gate

    static let gateNow = Date(timeIntervalSince1970: 1_796_000_000)
    static func open() -> LiveTripGate.Inputs {
        .init(
            activityRunning: true,
            follow: LiveFollow(picked: "s", trip: LiveTrip(startedAt: gateNow.addingTimeInterval(-60), located: true)),
            departure: gateNow.addingTimeInterval(600), now: gateNow, switchOn: true, precise: true, activitiesEnabled: true)
    }

    @Test func theGateOpensOnlyWhenEveryConditionHolds() {
        #expect(LiveTripGate.check(Self.open()) == nil)
        var i = Self.open()
        i.activityRunning = false
        #expect(LiveTripGate.check(i) == .activityGone)
        i = Self.open()
        i.follow?.trip?.located = false
        #expect(LiveTripGate.check(i) == .notLocated)
        i = Self.open()
        i.follow?.trip = nil
        #expect(LiveTripGate.check(i) == .notLocated)
        for stopped in [LiveTripStopped.arrived, .lastBoat, .cap] {
            i = Self.open()
            i.follow?.trip?.stopped = stopped
            #expect(LiveTripGate.check(i) == .stopped)
        }
        i = Self.open()
        i.now = i.departure!
        #expect(LiveTripGate.check(i) == .departed, "at P, exclusive")
        i = Self.open()
        i.departure = nil
        #expect(LiveTripGate.check(i) == .departed)
        i = Self.open()
        i.departure = Self.gateNow.addingTimeInterval(7200)
        i.now = i.follow!.trip!.startedAt.addingTimeInterval(90 * 60)
        #expect(LiveTripGate.check(i) == .cap, "90 minutes, inclusive")
        i.now = i.now.addingTimeInterval(-0.001)
        #expect(LiveTripGate.check(i) == nil)
        i = Self.open()
        i.switchOn = false
        #expect(LiveTripGate.check(i) == .switchOff)
        i = Self.open()
        i.precise = false
        #expect(LiveTripGate.check(i) == .notPrecise)
        i = Self.open()
        i.activitiesEnabled = false
        #expect(LiveTripGate.check(i) == .activitiesOff)
    }

    @Test func aTripReadsLocationOnlyWithEveryPrecondition() {
        #expect(LiveTripGate.canLocate(switchOn: true, precise: true, mode: .walk, phone: true))
        #expect(!LiveTripGate.canLocate(switchOn: false, precise: true, mode: .walk, phone: true))
        #expect(!LiveTripGate.canLocate(switchOn: true, precise: false, mode: .walk, phone: true))
        #expect(!LiveTripGate.canLocate(switchOn: true, precise: true, mode: nil, phone: true))
        #expect(!LiveTripGate.canLocate(switchOn: true, precise: true, mode: .drive, phone: false), "never on iPad")
        #expect(LiveTripMode.mode(gettingThere: "walk", ownTime: false, chosen: .drive) == .walk)
        #expect(LiveTripMode.mode(gettingThere: "drive", ownTime: false, chosen: nil) == .drive)
        #expect(LiveTripMode.mode(gettingThere: "auto", ownTime: false, chosen: .drive) == .drive)
        #expect(LiveTripMode.mode(gettingThere: "auto", ownTime: false, chosen: nil) == nil)
        #expect(LiveTripMode.mode(gettingThere: "other", ownTime: false, chosen: .walk) == nil)
        #expect(LiveTripMode.mode(gettingThere: "walk", ownTime: true, chosen: .walk) == nil)
    }

    // MARK: Bands

    @Test func bandsAreEvaluatedTwentySecondsApartAndPrintRedacted() {
        var bands = LiveTripBands(from: "a", to: "b", mode: .walk)
        let t = Self.gateNow
        #expect(bands.due(t))
        let fix = HereFix(latE6: 37_795_000, lonE6: -122_393_000, accuracyMeters: 10, speedMps: 1, observedAt: t, injected: true)
        let here = bands.here(table: nil, fix: fix, now: t)
        #expect(here.status == .off && here.offReason == .noTable)
        #expect(!bands.due(t.addingTimeInterval(19.999)))
        #expect(bands.due(t.addingTimeInterval(20)))
        #expect("\(bands)" == "LiveTripBands(redacted)")
        #expect("\(here)" == "LiveHere(redacted)")
        #expect(bands.pending.status == .pending)
    }

    // MARK: Demo trips

    /// Each scripted trip gives its claim on the fixture board, tagged as a demo.
    @Test(arguments: LiveDemoTrip.allCases)
    func scriptedTripsGiveTheirClaim(_ demo: LiveDemoTrip) throws {
        let c = LiveFixture.cases("trip").first { $0["id"] as? String == "trip-no-location" }!
        let i = c["input"] as! [String: Any]
        let board = Fixtures.decode(DepartureBoard.self, (LiveFixture.doc["boards"] as! [String: Any])[i["board"] as! String]!)
        var follow = LiveFixture.followIn(i["follow"] as! [String: Any])
        follow.trip?.located = true
        let now = Fixtures.date(i["now"])!.addingTimeInterval(120)
        let settings = LiveSettings(
            accessMinutes: 15, marginMinutes: 5, mode: .walk, pace: "usual", variant: .whenboat, noun: "ferry",
            deviceZone: board.timeZone, style: .h12)
        let plain = try #require(LiveContent.make(board: board, follow: follow, now: now, settings: settings).content)
        let (here, memory) = demo.scripted(face: plain.face, now: now)
        let r = LiveContent.make(board: board, follow: follow, now: now, settings: settings, here: here, memory: memory)
        let face = try #require(r.content?.face)
        let want: [LiveDemoTrip: LiveClaim] = [.onTrack: .onTrack, .close: .close, .cannot: .cannot, .arrived: .arrived]
        #expect(face.claim == want[demo])
        #expect(face.tags.map(\.text).contains("Demo location"))
        if demo == .cannot { #expect(r.follow.rolls.last?.reason == .cannot && r.content?.alert != nil) }
    }
}

extension ArmedReminder {
    static var sample: ArmedReminder {
        let c = LiveFixture.cases("countdown").first { $0["id"] as? String == "countdown-alert-moved-earlier" }!
        let a = (c["input"] as! [String: Any])["alert"] as! [String: Any]
        let id = a["sailingId"] as! String
        let address = SailingAddress(sailingId: id)!
        let key = ReminderPlanner.key(
            region: address.region, serviceDate: address.serviceDate, tripId: address.tripId, originId: address.from)
        return ArmedReminder(
            key: key, region: address.region, sailingId: id, serviceDate: address.serviceDate, tripId: address.tripId,
            from: TerminalRef(id: address.from, name: "From", shortName: "From"),
            to: TerminalRef(id: address.to, name: "To", shortName: "To"),
            scheduledDeparture: Fixtures.date(a["fireAt"])!.addingTimeInterval(1380), fireAt: Fixtures.date(a["fireAt"])!,
            accessMinutes: 15, marginMinutes: 5, sound: .horn, timeZone: "America/Los_Angeles")
    }
}
