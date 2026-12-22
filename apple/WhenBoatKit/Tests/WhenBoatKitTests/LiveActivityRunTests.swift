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
                sailingId: $0["sailingId"] as! String, fireAt: Fixtures.date($0["fireAt"])!,
                leadMinutes: $0["leadMinutes"] as? Int ?? 0, accessMinutes: $0["accessMinutes"] as! Int,
                marginMinutes: $0["marginMinutes"] as! Int)
        }
        let seen = ((i["memory"] as! [String: Any])["cannotSeen"] as? [String: Any]).map {
            LiveMemory.Seen(sailingId: $0["sailingId"] as! String, observedAt: Fixtures.date($0["observedAt"])!)
        }
        return LiveContent.make(
            board: board, follow: LiveFixture.followIn(i["follow"] as! [String: Any]), now: Fixtures.date(i["now"])!, settings: settings,
            alert: alert, here: LiveFixture.here(i["here"]), memory: LiveMemory(cannotSeen: seen))
    }

    /// The instant a result was evaluated at: its compact timer's start is the post instant (Pinned 8), else its stale date.
    static func now(_ r: LiveResult) -> Date {
        r.content?.face.compact?.timer?.start ?? r.content?.fallback?.compact?.timer?.start ?? r.content?.face.staleAt ?? .distantPast
    }

    static func state(_ r: LiveResult, offset: TimeInterval = 0) -> LiveActivityState? {
        switch LiveActivityRun.action(r, now: Self.now(r), offset: offset, previous: nil) {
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
        #expect(s.shown(stale: true).big != s.face.big, "the fallback counts to departure, never Leave here in")
    }

    // MARK: Actions

    @Test func showPostsWithTheStaleDateOnTheDeviceClock() throws {
        let r = Self.result("countdown", "countdown")
        guard case .update(let s, let stale, let alert) = LiveActivityRun.action(r, now: Self.now(r), offset: 60, previous: nil) else {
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
        #expect(LiveActivityRun.action(Self.result("follow", "follow-no-board"), now: .distantPast, offset: 0, previous: nil) == .keep)
        #expect(
            LiveActivityRun.action(Self.result("follow", "follow-unverified-board"), now: .distantPast, offset: 0, previous: nil) == .keep)
        #expect(
            LiveActivityRun.action(Self.result("follow", "follow-gone-after-departure"), now: .distantPast, offset: 0, previous: nil)
                == .endNow)
        let gone = Self.result("follow", "follow-gone")
        guard case .end(let s, let dismiss) = LiveActivityRun.action(gone, now: Self.now(gone), offset: 5, previous: nil) else {
            Issue.record("expected final content")
            return
        }
        #expect(dismiss == gone.content!.face.dismissAt!.addingTimeInterval(5))
        #expect(s.fallback == nil && s.stopLocation)
    }

    @Test func theTripsOneAlertIsPassedOnOnce() throws {
        let first = Self.result("trip", "trip-cannot-next-boat")
        guard case .update(_, _, let alert) = LiveActivityRun.action(first, now: Self.now(first), offset: 0, previous: nil) else {
            Issue.record("expected an update")
            return
        }
        #expect(alert != nil)
        let again = Self.result("trip", "trip-cannot-again")
        guard case .update(_, _, let none) = LiveActivityRun.action(again, now: Self.now(again), offset: 0, previous: nil) else {
            Issue.record("expected an update")
            return
        }
        #expect(none == nil)
    }

    /// The minimal ring keeps its start while it counts to the same instant.
    @Test func theRingKeepsItsStart() throws {
        let earlier = try #require(Self.state(Self.result("countdown", "countdown")))
        let later = Self.result("countdown", "countdown-one-second-before-leave-by")
        guard case .update(let s, _, _) = LiveActivityRun.action(later, now: Self.now(later), offset: 0, previous: earlier) else {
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

    /// The floor is the armed alert for the boat followed now: after a
    /// next-boat switch, the new boat's own alert (as on Android), never the
    /// first boat's.
    @Test func theFloorComesFromTheFollowedBoatsAlert() {
        let r = ArmedReminder.sample
        #expect(LiveActivityRun.alert([r], sailingId: r.sailingId)?.fireAt == r.fireAt)
        #expect(LiveActivityRun.alert([r], sailingId: "other") == nil)
    }

    // MARK: Relaunches, renewals and refusals

    /// The input of one fixture case evaluated again at a later instant, with
    /// the follow and memory the first evaluation returned.
    static func again(_ id: String, after r: LiveResult, at now: Date, here: LiveHere?) -> LiveResult {
        let c = LiveFixture.cases("trip").first { $0["id"] as? String == id }!
        let i = c["input"] as! [String: Any]
        let board = Fixtures.decode(DepartureBoard.self, (LiveFixture.doc["boards"] as! [String: Any])[i["board"] as! String]!)
        let plan = (i["settings"] as! [String: Any])["plan"] as! [String: Any]
        let settings = LiveSettings(
            accessMinutes: plan["accessMinutes"] as! Int, marginMinutes: plan["marginMinutes"] as! Int, mode: .walk, pace: "usual",
            variant: .whenboat, noun: "ferry", deviceZone: board.timeZone, style: .h12)
        return LiveContent.make(board: board, follow: r.follow, now: now, settings: settings, here: here, memory: r.memory)
    }

    /// After the last boat's "can't" the engine stops location, but the band
    /// behind the claim stays with the trip: ten seconds later (a data
    /// refresh, the rider opening the app) it still says can't, never `Be
    /// there by 8:05` for that boat, until the band expires (`trip-last-boat-cannot`,
    /// then `-expired`).
    @Test func aLastBoatCantStandsUntilItsBandExpires() throws {
        let c = LiveFixture.cases("trip").first { $0["id"] as? String == "trip-last-boat-cannot" }!
        let here = try #require(LiveFixture.here((c["input"] as! [String: Any])["here"]))
        let first = Self.result("trip", "trip-last-boat-cannot")
        let content = try #require(first.content)
        #expect(content.stopLocation && content.face.claim == .cannot && first.follow.trip?.stopped == .lastBoat)

        var session = LiveTripSession(key: "k", bands: LiveTripBands(from: "a", to: "b", mode: .walk))
        session.inject(here, memory: first.memory)
        session.engineStopped()
        #expect(!session.locating, "the source stops")
        #expect(session.input == here, "the band stays")
        let fix = HereFix(latE6: 37_795_000, lonE6: -122_393_000, accuracyMeters: 5, speedMps: 1, observedAt: .now, injected: true)
        #expect(session.fix(table: nil, fix: fix, now: .now) == nil, "no fix is used once location stopped")

        let now = Fixtures.date((c["input"] as! [String: Any])["now"])!.addingTimeInterval(10)
        let kept = try #require(Self.again("trip-last-boat-cannot", after: first, at: now, here: session.input).content)
        #expect(kept.face.claim == .cannot)
        #expect(kept.face.lines.first??.text == content.face.lines.first??.text)
        // Without its band the same instant would read like the boat can still be made: what the session prevents.
        let bare = try #require(Self.again("trip-last-boat-cannot", after: first, at: now, here: nil).content)
        #expect(bare.face.claim == .none)
        // At the band's expiry the claim goes by the engine's own rule.
        let expired = try #require(
            Self.again("trip-last-boat-cannot", after: first, at: content.face.staleAt!, here: session.input).content)
        #expect(expired.face.claim == .none)
    }

    /// A gate stop (the switch, the grant, Live Activities, departure, the cap)
    /// posts the trip un-located, so a later launch never resumes location
    /// without a tap; the engine's own stop keeps the claim; a gone activity is forgotten.
    @Test func aGateStopUnlocatesTheTripSoNothingResumesIt() {
        for stop in LiveTripGate.Stop.allCases {
            let want: LiveTripSession.GateOutcome =
                switch stop {
                case .activityGone: .forget
                case .stopped: .keepClaim
                default: .withoutLocation
                }
            #expect(LiveTripSession.outcome(stop) == want, "\(stop)")
        }
        let follow = Self.open().follow!
        #expect(LiveTripSession.resumable(follow))
        let stopped = LiveTripSession.offLocation(follow)
        #expect(!LiveTripSession.resumable(stopped))
        var i = Self.open()
        i.follow = stopped
        #expect(LiveTripGate.check(i) == .notLocated, "the switch back on, a relaunch: still no location")
        var done = follow
        done.trip?.stopped = .arrived
        #expect(!LiveTripSession.resumable(done))
        #expect(!LiveTripSession.resumable(LiveFollow(picked: "s")))
    }

    /// Reduce Motion draws the bar still at the instant of the last update:
    /// at leave-by (`Leave now`) it's past the buoy, never empty.
    @Test func theStillBarIsAtTheLastUpdatesInstant() throws {
        let r = Self.result("countdown", "countdown-at-leave-by")
        let at = try #require(WBTime.parse("2026-12-07T17:00:00-08:00"))
        guard case .update(let s, _, _) = LiveActivityRun.action(r, now: at, offset: 0, previous: nil) else {
            Issue.record("expected an update")
            return
        }
        #expect(s.face.phase == .leaveNow)
        let p = try #require(s.face.progress)
        let want = at.timeIntervalSince(p.start) / p.end.timeIntervalSince(p.start)
        #expect(abs(s.stillFraction(p) - want) < 1e-9)
        #expect(s.stillFraction(p) > 0)
        let buoy = try #require(p.marks.first { $0.kind == .leaveBy })
        #expect(s.stillFraction(p) >= buoy.at.timeIntervalSince(p.start) / p.end.timeIntervalSince(p.start))
        // A later evaluation that changes nothing else isn't posted for its instant alone.
        var later = s
        later.postedAt = at.addingTimeInterval(30)
        #expect(LiveActivityRun.same(s, later))
        #expect(!LiveActivityRun.changes(later, from: s))
    }

    /// A trip's mode is the one chosen at the tap, kept with the activity
    /// while the trip lasts; a relaunch resumes location only with it (never
    /// the settings at relaunch), and a trip from an older build that didn't
    /// keep it goes on without location (a driver must never resume as a
    /// walk).
    @Test func aRelaunchResumesWithTheModeChosenAtTheTap() throws {
        let start = Self.result("trip", "trip-no-location")
        var located = start.follow
        located.trip = LiveTrip(startedAt: Self.gateNow, located: true)
        var r = start
        r.follow = located
        let at = Self.gateNow
        guard case .update(let first, _, _) = LiveActivityRun.action(r, now: at, offset: 0, previous: nil, tripMode: .drive) else {
            Issue.record("expected an update")
            return
        }
        #expect(first.tripMode == .drive)
        #expect(LiveTripSession.resume(first) == .locate(.drive))
        // Later evaluations (the trip's, a data refresh's) keep it.
        guard case .update(let later, _, _) = LiveActivityRun.action(r, now: at.addingTimeInterval(30), offset: 0, previous: first)
        else {
            Issue.record("expected an update")
            return
        }
        #expect(later.tripMode == .drive)
        // A state from an older build: located, with no mode kept.
        var old = later
        old.tripMode = nil
        #expect(LiveTripSession.resume(old) == .withoutLocation)
        // Un-located, stopped, or no trip: nothing to resume, and no mode outlives the trip.
        old.follow = LiveTripSession.offLocation(old.follow)
        #expect(LiveTripSession.resume(old) == .none)
        var plain = start
        plain.follow.trip = nil
        guard case .update(let countdown, _, _) = LiveActivityRun.action(plain, now: at, offset: 0, previous: first) else {
            Issue.record("expected an update")
            return
        }
        #expect(countdown.tripMode == nil)
        #expect(LiveTripSession.resume(countdown) == .none)
        // An older build's state decodes without the field.
        var json = try JSONSerialization.jsonObject(with: JSONEncoder().encode(first)) as! [String: Any]
        json.removeValue(forKey: "tripMode")
        let decoded = try JSONDecoder().decode(LiveActivityState.self, from: JSONSerialization.data(withJSONObject: json))
        #expect(decoded.tripMode == nil)
    }

    /// After a `cannot` move the arrival column (the island's trailing corner,
    /// the Lock Screen's column) switches to the next boat's `Arrives 6:30`
    /// while `lines[1]` says `Next: 6:05 ferry · arrives 6:30` under the
    /// claim (docs/domain/live-activity.md "Moving to the next boat"). Only a
    /// single text line (Android's notification text, the spoken sentence)
    /// leaves the second mention out.
    @Test(arguments: [ClockStyle.h12, .h24])
    func theArrivalColumnFollowsTheMoveToTheNextBoat(_ style: ClockStyle) throws {
        let moved = try #require(Self.result("trip", "trip-cannot-next-boat", style).content?.face)
        let arrival = try #require(moved.arrival)
        let next = try #require(moved.lines[1])
        #expect(next.text.contains(arrival.line.text.lowercased()), "the column names the boat the `Next:` line names")
        let views = HereSourceChecks.code(try HereSourceChecks.read("Shared/Widgets/CatchLiveActivity.swift"))
        #expect(views.components(separatedBy: "if let arrival = face.arrival {").count - 1 == 2, "the island corner and the column")
        let plain = try #require(Self.result("trip", "trip-no-location", style).content?.face)
        #expect(plain.arrival != nil)
        // A trip on track with no buffer has no `lines[1]` (the Lock Screen still draws the button's row then).
        let bare = try #require(Self.result("trip", "trip-buffer-0-on-track", style).content?.face)
        #expect(bare.lines.count < 2 || bare.lines[1] == nil)
        #expect(!bare.tags.isEmpty, "the button moves below the route row")
    }

    /// On my way checks the engine's offer with the tapped minutes before it
    /// touches anything: a refusal never replaces the running countdown (its
    /// minutes, alert floor and follow stay), and only an offered trip with
    /// other minutes starts a new activity.
    @Test func onMyWayIsRefusedBeforeACountdownIsReplaced() {
        // Refused: the running countdown, whatever its minutes, stays as it is.
        #expect(LiveActivityRun.onMyWayStart(running: (onTrip: false, sameMinutes: false), offered: false) == .refuse)
        #expect(LiveActivityRun.onMyWayStart(running: (onTrip: false, sameMinutes: true), offered: false) == .refuse)
        #expect(LiveActivityRun.onMyWayStart(running: nil, offered: false) == .refuse)
        // A trip already runs on that boat: never a second one.
        #expect(LiveActivityRun.onMyWayStart(running: (onTrip: true, sameMinutes: true), offered: true) == .refuse)
        #expect(LiveActivityRun.onMyWayStart(running: (onTrip: true, sameMinutes: false), offered: true) == .refuse)
        // Offered: the same minutes go on the running countdown; other minutes, or none running, start one.
        #expect(LiveActivityRun.onMyWayStart(running: (onTrip: false, sameMinutes: true), offered: true) == .reuse)
        #expect(LiveActivityRun.onMyWayStart(running: (onTrip: false, sameMinutes: false), offered: true) == .start)
        #expect(LiveActivityRun.onMyWayStart(running: nil, offered: true) == .start)
    }

    /// Removing a leave alert ends that boat's countdown, whichever started it,
    /// and after a next-boat switch also the countdown that now follows it (as
    /// Android's `reminderRemoved`); a trip goes on.
    @Test func removingAnAlertEndsTheCountdownThatFollowsItsBoat() {
        let switched = LiveFollow(picked: "s1", sailingId: "s2")
        #expect(LiveActivityRun.endsWithAlert(key: "k1", follow: switched, removedKey: "k1", sailingId: "s1"))
        #expect(LiveActivityRun.endsWithAlert(key: "k1", follow: switched, removedKey: "k2", sailingId: "s2"), "the boat it follows now")
        #expect(!LiveActivityRun.endsWithAlert(key: "k1", follow: switched, removedKey: "k3", sailingId: "s3"))
        #expect(!LiveActivityRun.endsWithAlert(key: "k1", follow: switched, removedKey: "k2", sailingId: nil))
        var trip = switched
        trip.trip = LiveTrip(startedAt: Self.gateNow, located: false)
        #expect(!LiveActivityRun.endsWithAlert(key: "k1", follow: trip, removedKey: "k1", sailingId: "s1"), "a trip goes on")
    }

    /// Woodstock's countdown (decision 13a) is off (docs/design/woodstock.md "Not in v1").
    @Test func woodstocksCountdownIsOffUntilApproved() {
        #expect(!LiveFeatures.woodstockCountdown)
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
        #expect(LiveTripMode.mode(gettingThere: "walk", ownTime: false) == .walk)
        #expect(LiveTripMode.mode(gettingThere: "drive", ownTime: false) == .drive)
        #expect(LiveTripMode.mode(gettingThere: "bike", ownTime: false) == .bike)
        // `Walk or drive` (`auto`) was removed in 1.1: a stored one that hasn't migrated yet is the walk, never a car.
        #expect(LiveTripMode.mode(gettingThere: "auto", ownTime: false) == .walk)
        #expect(LiveTripMode.mode(gettingThere: "other", ownTime: false) == nil)
        #expect(LiveTripMode.mode(gettingThere: "walk", ownTime: true) == nil)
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

    /// Each scripted trip gives its claim on the fixture board, tagged as a
    /// demo, on foot and by bike (a ride's words are the engine's `Can't bike …`).
    @Test(arguments: LiveDemoTrip.allCases, [TravelMode.walk, .bike])
    func scriptedTripsGiveTheirClaim(_ demo: LiveDemoTrip, _ mode: TravelMode) throws {
        let c = LiveFixture.cases("trip").first { $0["id"] as? String == "trip-no-location" }!
        let i = c["input"] as! [String: Any]
        let board = Fixtures.decode(DepartureBoard.self, (LiveFixture.doc["boards"] as! [String: Any])[i["board"] as! String]!)
        var follow = LiveFixture.followIn(i["follow"] as! [String: Any])
        follow.trip?.located = true
        let now = Fixtures.date(i["now"])!.addingTimeInterval(120)
        let settings = LiveSettings(
            accessMinutes: 15, marginMinutes: 5, mode: mode, pace: "usual", variant: .whenboat, noun: "ferry",
            deviceZone: board.timeZone, style: .h12)
        let plain = try #require(LiveContent.make(board: board, follow: follow, now: now, settings: settings).content)
        let (here, memory) = demo.scripted(face: plain.face, now: now, mode: mode)
        #expect(here.mode == mode)
        if mode == .bike { #expect((here.band?.loMinutes ?? 0) >= 1, "a ride's lo keeps the minute to wheel the bike aboard") }
        let r = LiveContent.make(board: board, follow: follow, now: now, settings: settings, here: here, memory: memory)
        let face = try #require(r.content?.face)
        // A bike never arrives from its band (its reach 0 is anything within about 500 m): On track.
        let want: [LiveDemoTrip: LiveClaim] = [
            .onTrack: .onTrack, .close: .close, .cannot: .cannot, .arrived: mode == .bike ? .onTrack : .arrived,
        ]
        #expect(face.claim == want[demo])
        #expect(face.tags.map(\.text).contains("Demo location"))
        if demo == .cannot {
            #expect(r.follow.rolls.last?.reason == .cannot && r.content?.alert != nil)
            let words = face.lines.compactMap { $0?.text }.joined(separator: " | ")
            #expect(words.contains(mode == .bike ? "Can't bike to" : "Can't walk to"), "\(words)")
        }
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

extension LiveActivityRunTests {
    @Test func thePanelChecksTheBoatATripWouldFollow() throws {
        let settings = LiveSettings(
            accessMinutes: 15, marginMinutes: 5, mode: .walk, pace: "usual", variant: .whenboat, noun: "ferry",
            deviceZone: "America/Los_Angeles", style: .h12)
        for (name, expected) in [("countdown-at-last-call", true), ("countdown-cancelled", false)] {
            let c = try #require(LiveFixture.cases("countdown").first { $0["id"] as? String == name })
            let input = c["input"] as! [String: Any]
            let board = Fixtures.decode(DepartureBoard.self, (LiveFixture.doc["boards"] as! [String: Any])[input["board"] as! String]!)
            let now = try #require(Fixtures.date(input["now"]))
            let result = Self.run(c, .h12)
            #expect(result.content?.face.onMyWay == true)
            #expect(result.follow.sailingId != result.follow.picked)
            let offered = LiveActivityRun.offersTrip(
                result, panelSailing: result.follow.picked, board: board, now: now, settings: settings, alert: nil)
            #expect(offered == expected)
        }
    }

    /// Two alerts can end up on one boat after a next-boat switch: `Stop` on
    /// either ends both, never another boat's countdown or another's trip.
    @Test func stopEndsEveryCountdownShowingThatBoat() {
        let switched = LiveFollow(picked: "s1", sailingId: "s2")
        let own = LiveFollow(picked: "s2")
        #expect(LiveActivityRun.stops(key: "k1", follow: switched, stoppedKey: "k1", sailingId: "s2"))
        #expect(LiveActivityRun.stops(key: "k2", follow: own, stoppedKey: "k1", sailingId: "s2"), "the same boat's other countdown")
        #expect(!LiveActivityRun.stops(key: "k3", follow: LiveFollow(picked: "s3"), stoppedKey: "k1", sailingId: "s2"))
        #expect(!LiveActivityRun.stops(key: "k2", follow: own, stoppedKey: "k1", sailingId: nil))
        var trip = own
        trip.trip = LiveTrip(startedAt: Self.gateNow, located: false)
        #expect(!LiveActivityRun.stops(key: "k2", follow: trip, stoppedKey: "k1", sailingId: "s2"), "a trip has its own Stop")
        #expect(LiveActivityRun.stops(key: "k2", follow: trip, stoppedKey: "k2", sailingId: "s2"))
    }

    /// The leave time says how it expects the rider to travel; a trip and an ended boat don't.
    @Test func theWayShowsOnlyBesideALeaveTime() {
        for way in GettingThere.allCases {
            #expect(LiveActivityRun.shownWay(way, phase: .leave) == way && LiveActivityRun.shownWay(way, phase: .leaveNow) == way)
            for phase in [LivePhase.pastLastCall, .onTheWay, .atTerminal, .departing, .ended] {
                #expect(LiveActivityRun.shownWay(way, phase: phase) == nil)
            }
        }
        #expect(LiveActivityRun.shownWay(nil, phase: .leave) == nil, "started by an older build")
        #expect(LiveActivityRun.keepsWay(.walk, .walk, onTrip: false) && LiveActivityRun.keepsWay(nil, .drive, onTrip: false))
        #expect(!LiveActivityRun.keepsWay(.walk, .drive, onTrip: false), "the symbol can't change on a running activity")
        #expect(LiveActivityRun.keepsWay(.walk, .drive, onTrip: true), "a trip goes on")
    }

    @Test func aCountdownThatMovedOnIsFoundByTheBoatItShows() throws {
        func countdown(_ key: String, _ follow: LiveFollow) throws -> LiveActivityRun.ActiveCountdown {
            try #require(LiveActivityRun.ActiveCountdown(activityId: key, key: key, follow: follow, ferry: LiveLine("a", "b")))
        }
        let moved = try countdown("k1", LiveFollow(picked: "s1", sailingId: "s2"))
        #expect(LiveActivityRun.countdown([moved], key: "k2", sailingId: "s2") == moved, "on the new boat's sheet")
        #expect(LiveActivityRun.countdown([moved], key: "k1", sailingId: "s1") == moved, "on the first boat's sheet")
        #expect(LiveActivityRun.countdown([moved], key: "k3", sailingId: "s3") == nil)
        let own = try countdown("k2", LiveFollow(picked: "s2"))
        #expect(LiveActivityRun.listed([own, moved]) == [moved], "each boat once")
        var trip = LiveFollow(picked: "s1")
        trip.trip = LiveTrip(startedAt: Self.gateNow, located: false)
        #expect(LiveActivityRun.ActiveCountdown(activityId: "A", key: "k1", follow: trip, ferry: LiveLine("a", "b")) == nil)
    }

    @Test func stopFollowsTheCurrentSailingAndKeepsTheActivityIdentity() throws {
        var follow = LiveFollow(picked: "first", sailingId: "second")
        let ferry = LiveLine("5:20 ferry", "The 5:20 PM ferry")
        #expect(LiveActivityRun.ActiveTrip(activityId: "A", key: "original", follow: follow, ferry: ferry) == nil)
        follow.trip = LiveTrip(startedAt: Self.gateNow, located: false)
        let trip = try #require(LiveActivityRun.ActiveTrip(activityId: "A", key: "original", follow: follow, ferry: ferry))
        #expect(trip.sailingId == "second" && trip.key == "original" && trip.ferry == ferry)
        #expect(trip != LiveActivityRun.ActiveTrip(activityId: "B", key: "original", follow: follow, ferry: ferry))
        follow.sailingId = "third"
        #expect(trip != LiveActivityRun.ActiveTrip(activityId: "A", key: "original", follow: follow, ferry: ferry))
    }
}
