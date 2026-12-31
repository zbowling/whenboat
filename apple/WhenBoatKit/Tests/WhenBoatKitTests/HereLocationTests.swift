import Foundation
import Testing

@testable import WhenBoatKit

// "From where you are" on iPhone and iPad (docs/domain/travel-time.md, build
// order step 7): the adapter's conversion on fixed clocks, the switch and the
// OS's answers through a fake provider, one-shot fixes, the hold in memory,
// demo mode's injected location and synthetic table, the bundled table's
// checks, and the typed-only surfaces. The engine rules themselves are
// pinned by the fixtures (TravelFixtureTests, ScenarioTests).

/// A provider whose answers a test sets: the permission, what the prompt
/// gives, and the fixes in turn (or, with `holds`, a fix that waits until
/// `deliver` or `cancel`).
@MainActor
final class FakeLocationProvider: LocationProvider {
    var permission: LocationPermission
    var injected = false
    var onPermissionChange: (@MainActor () -> Void)?
    /// What the OS prompt answers.
    var prompt: LocationPermission = .granted(precise: true)
    var fixes: [HereFix?] = []
    var holds = false
    private(set) var prompts = 0
    private(set) var requested: [LocationAccuracy] = []
    private(set) var cancels = 0
    private var waiting: CheckedContinuation<HereFix?, Never>?

    init(_ permission: LocationPermission) { self.permission = permission }

    func requestPermission() async -> LocationPermission {
        prompts += 1
        permission = prompt
        return permission
    }

    func fix(accuracy: LocationAccuracy, timeout: Duration) async -> HereFix? {
        requested.append(accuracy)
        if holds { return await withCheckedContinuation { waiting = $0 } }
        return fixes.isEmpty ? nil : fixes.removeFirst()
    }

    func cancel() {
        cancels += 1
        deliver(nil)
    }

    func deliver(_ fix: HereFix?) {
        let w = waiting
        waiting = nil
        w?.resume(returning: fix)
    }

    /// The OS's answer changed in iOS Settings.
    func change(_ p: LocationPermission) {
        permission = p
        onPermissionChange?()
    }
}

extension HereController {
    /// Waits for the attempt in flight, if any. Some tests leave a fix
    /// pending on purpose, so this can't await the attempt itself; counting
    /// yields alone lost the race once on a loaded CI runner, so it also
    /// gives the scheduler a few short real pauses.
    func settle() async {
        for _ in 0..<5 {
            for _ in 0..<20 { await Task.yield() }
            try? await Task.sleep(for: .milliseconds(2))
        }
        for _ in 0..<20 { await Task.yield() }
    }

    /// Settles, then keeps waiting (up to `limit`) until `done` holds: a busy CI
    /// runner can take far longer than `settle()` to deliver the request.
    func settle(until done: () -> Bool, limit: Duration = .seconds(5)) async {
        await settle()
        let clock = ContinuousClock()
        let deadline = clock.now + limit
        while !done(), clock.now < deadline {
            try? await Task.sleep(for: .milliseconds(10))
        }
    }
}

/// The main screen on the demo bay at the screenshot instant (Mon 4:48 PM):
/// SF → Alameda Seaplane with the default 10 minutes to the terminal and 5
/// early, or the demo's own typed times (`typed`: 15 to the Ferry Building).
@MainActor
struct DemoScreen {
    let now: Date
    let store: SnapshotStore
    let network: DemoData.Network
    var settings: UserSettings
    var from: String
    var to: String

    init(network: DemoData.Network = .bay, at: String = "2026-12-07T16:48:00-08:00", demoTimes: Bool = false) {
        now = WBTime.parse(at)!
        self.network = network
        store = SnapshotStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-here-\(UUID().uuidString)"))
        DemoData.install(into: store, now: now, network: network)
        var s = UserSettings()
        if network == .waterShuttle {
            s = DemoData.waterShuttleSettings(s)
        } else if demoTimes {
            s = DemoData.tripSettings(s)
        }
        s.clock = .h12
        s.useLocation = true
        settings = s
        let pair = network == .waterShuttle ? FixedPair.waterShuttle : nil
        from = pair?.a ?? DemoData.commute.work
        to = pair?.b ?? DemoData.commute.home
    }

    /// Woodstock's one route; nil in WhenBoat.
    var pair: FixedPair? { network == .waterShuttle ? .waterShuttle : nil }

    /// A controller as the app makes one (`AppModel.makeLocation`), with the
    /// switch still off. No later fix is asked for by itself mid-test,
    /// however slow the runner: a test sends its own.
    func controller(_ provider: (any LocationProvider)?, clock: WBClock? = nil) -> HereController {
        controller(provider, clock: clock, table: DemoTravel.table(network))
    }

    func controller(_ provider: (any LocationProvider)?, clock: WBClock? = nil, table: TravelTable?) -> HereController {
        let c = HereController(provider: provider, clock: clock ?? .fixed(now), loadTable: { table })
        c.findsTerminal = true
        c.onlyBetween = pair
        c.confirmDelay = .seconds(3600)
        c.refixFloor = .seconds(3600)
        return c
    }

    /// The trip before any location, as `AppModel.tripState` makes it.
    var typed: ClockState {
        let usual = settings.usualTime(terminal: from, locationOn: true)
        return ClockState.make(
            settings: settings, store: store, now: now, deviceTimeZone: DemoData.zone,
            leg: TripLeg(at: now, from: from, to: to, minutes: usual.minutes, mode: usual.mode), usual: usual,
            accessTo: pair == nil ? .terminal : .dock)!
    }

    /// What the controller says about the trip on screen, as `AppModel.tripState` asks it.
    func found(_ c: HereController, now: Date? = nil) -> TripHere? {
        let t = typed
        let now = now ?? self.now
        return c.tripHere(
            from: from, to: to, usualMinutes: t.plan.accessMinutes, settings: settings,
            near: Engine.near(board: t.board, now: now, plan: t.plan), now: now)
    }

    /// The main screen's state with the controller's memory.
    func located(_ c: HereController) -> ClockState { typed.tripLocated(found(c), now: now, deviceTimeZone: DemoData.zone) }

    /// A fix `metres` north of the demo San Francisco terminal (accuracy 10 m).
    func fix(north metres: Int, accuracy: Double = 10, age: TimeInterval = 0) -> HereFix {
        HereFix(
            latE6: 37_795_500 + metres * 8994 / 1000, lonE6: -122_393_700, accuracyMeters: accuracy, speedMps: nil,
            observedAt: now.addingTimeInterval(-age), injected: false)
    }
}

@Suite("From where you are: the platform side")
@MainActor
struct HereLocationTests {
    // MARK: The adapter's conversion (fixed clocks)

    @Test func theAdapterStampsTheRealAgeOnTheInjectedClock() throws {
        let system = WBTime.parse("2026-12-06T10:00:00Z")!
        let pinned = WBTime.parse("2026-12-07T16:48:00-08:00")!
        func at(_ timestamp: Date, now: Date) -> HereFix? {
            HereFix.reading(
                latitude: 37.812345, longitude: -122.276543, horizontalAccuracy: 12, speed: 1.2, timestamp: timestamp, now: now,
                system: system)
        }
        // A normal age: 5 s on the real clock, stamped 5 s before the injected now.
        let normal = try #require(at(system.addingTimeInterval(-5), now: system))
        #expect(normal.observedAt == system.addingTimeInterval(-5))
        #expect(normal.latE6 == 37_812_345 && normal.lonE6 == -122_276_543)
        #expect(normal.accuracyMeters == 12 && normal.speedMps == 1.2 && !normal.injected)
        // Zero age.
        #expect(at(system, now: system)?.observedAt == system)
        // A negative age (a timestamp ahead of the real clock) is passed unclamped: the engine decides.
        #expect(at(system.addingTimeInterval(3), now: system)?.observedAt == system.addingTimeInterval(3))
        // `-WBFixedNow`: the injected now is pinned, the age is still the real age.
        #expect(at(system.addingTimeInterval(-7), now: pinned)?.observedAt == pinned.addingTimeInterval(-7))
    }

    /// A fix is a reading taken at or after its ask, never the OS's cached one (Android versionCode 3's `Couldn't find you`).
    @Test func aReadingFromBeforeTheAskIsNeverAFix() {
        let asked = WBTime.parse("2026-12-07T16:40:20-08:00")!
        #expect(HereFix.taken(at: asked, forAskAt: asked))
        #expect(HereFix.taken(at: asked.addingTimeInterval(1.5), forAskAt: asked))
        // The first fix's reading, 20 s before the confirming ask.
        #expect(!HereFix.taken(at: asked.addingTimeInterval(-20), forAskAt: asked))
        #expect(!HereFix.taken(at: asked.addingTimeInterval(-0.001), forAskAt: asked))
    }

    /// An error right after the prompt is asked again; one that comes with a refusal is final.
    @Test func anErrorIsAskedAgainOnlyWhileTheGrantIsPrecise() {
        #expect(LocationPermission.granted(precise: true).asksAgainAfterError)
        #expect(!LocationPermission.granted(precise: false).asksAgainAfterError)
        #expect(!LocationPermission.denied.asksAgainAfterError)
        #expect(!LocationPermission.notDetermined.asksAgainAfterError)
    }

    @Test func degreesBecomeMicrodegreesRoundedHalfUp() {
        #expect(HereFix.microdegrees(37.8123455) == 37_812_346)
        #expect(HereFix.microdegrees(-122.2765435) == -122_276_543)
        #expect(HereFix.microdegrees(-122.2765436) == -122_276_544)
        #expect(HereFix.microdegrees(0) == 0)
    }

    @Test func noFixWithoutAUsableAccuracyAndUnknownSpeedIsNil() {
        let t = Date(timeIntervalSince1970: 1_800_000_000)
        func reading(accuracy: Double, speed: Double = -1) -> HereFix? {
            HereFix.reading(
                latitude: 37.8, longitude: -122.3, horizontalAccuracy: accuracy, speed: speed, timestamp: t, now: t, system: t)
        }
        #expect(reading(accuracy: 0) == nil)
        #expect(reading(accuracy: -1) == nil, "Apple's negative accuracy: no fix")
        #expect(reading(accuracy: .nan) == nil)
        #expect(reading(accuracy: 5)?.speedMps == nil, "a negative speed is unknown")
        #expect(reading(accuracy: 5, speed: 0)?.speedMps == 0)
    }

    @Test func theInjectedLocationParsesAndPrintsRedacted() async {
        let spec = InjectedLocationProvider.Spec.parse("37812345,-122276543,10")
        #expect(spec == .at(latE6: 37_812_345, lonE6: -122_276_543, accuracyMeters: 10))
        #expect(InjectedLocationProvider.Spec.parse("denied") == .denied)
        #expect(InjectedLocationProvider.Spec.parse("approximate") == .approximate)
        #expect(InjectedLocationProvider.Spec.parse("37.8,-122.2,10") == nil)
        #expect(InjectedLocationProvider.Spec.parse("37812345,-122276543,0") == nil)
        var dumped = ""
        dump(spec!, to: &dumped)
        let printed = ["\(spec!)", String(reflecting: spec!), dumped]
        for p in printed { #expect(!p.contains("37812345") && !p.contains("812345"), "\(p)") }
        let now = DemoData.screenshotInstant
        let p = InjectedLocationProvider(spec!, clock: .fixed(now))
        let fix = await p.fix(accuracy: .nearestTenMeters, timeout: .seconds(15))
        #expect(fix?.injected == true && fix?.observedAt == now)
        #expect(p.permission == .granted(precise: true))
        #expect(InjectedLocationProvider(.denied, clock: .fixed(now)).permission == .denied)
        #expect(InjectedLocationProvider(.approximate, clock: .fixed(now)).permission == .granted(precise: false))
    }

    // MARK: The switch and the OS's answers

    @Test func offByDefaultAndOffMeansTodaysAnswer() {
        #expect(!UserSettings().useLocation)
        #expect(UserSettings().gettingThere(from: DemoData.commute.work) == .walk)
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        let c = screen.controller(fake)
        #expect(screen.found(c) == nil)
        c.show()
        #expect(fake.requested.isEmpty, "no fix with the switch off")
        // The Mac: no provider, never an estimate, whatever the switch says.
        let mac = screen.controller(nil)
        mac.setEnabled(true)
        mac.show()
        #expect(!mac.available && screen.found(mac) == nil)
        #expect(mac.statusRow == .none)
    }

    @Test func onlyTheSwitchAsksAndThenAFixGivesABand() async throws {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.notDetermined)
        fake.fixes = [screen.fix(north: 1600)]
        let c = screen.controller(fake)
        c.setEnabled(true)
        _ = screen.found(c)
        c.show()
        await c.settle()
        #expect(fake.prompts == 0, "showing the screen never prompts")
        #expect(fake.requested.isEmpty)
        #expect(c.statusRow == .locationOff)
        await c.turnedOn()
        await c.settle()
        #expect(fake.prompts == 1)
        #expect(fake.requested == [.nearestTenMeters], "walk asks ten metres")
        let here = try #require(screen.found(c)?.here)
        #expect(here.status == .band && here.band != nil)
        #expect(c.statusRow == .none)
        let s = screen.located(c)
        #expect(s.answer.text.detail.hasPrefix("Leave here by"))
        #expect(s.answer.footnote.contains { $0.kind == .attribution && $0.url == "https://www.openstreetmap.org/copyright" })
    }

    @Test func theLiveMapOpensOnAFixOnlyWhileItCounts() async {
        let screen = DemoScreen()
        for (age, permission, kept) in [
            (30.0, LocationPermission.granted(precise: true), true), (121, .granted(precise: true), false),
            (-60, .granted(precise: true), false),
            (30, .granted(precise: false), false),
        ] {
            let fake = FakeLocationProvider(.granted(precise: true))
            fake.fixes = [screen.fix(north: 1600, age: age)]
            let c = screen.controller(fake)
            c.setEnabled(true)
            #expect(c.recentOnMap() == nil)
            c.show()
            await c.settle()
            if permission != .granted(precise: true) {
                fake.change(permission)
                await c.settle()
            }
            #expect((c.recentOnMap() != nil) == kept)
            c.setEnabled(false)
            #expect(c.recentOnMap() == nil)
            #expect(fake.prompts == 0)
        }
    }

    @Test func deniedAndApproximateShowTheirRowAndNeverAFix() async {
        let screen = DemoScreen()
        for (permission, row) in [
            (LocationPermission.denied, HereStatusRow.locationOff), (.granted(precise: false), .preciseOff),
        ] {
            let fake = FakeLocationProvider(permission)
            let c = screen.controller(fake)
            c.setEnabled(true)
            await c.turnedOn()
            c.show()
            await c.settle()
            #expect(fake.prompts == 0 && fake.requested.isEmpty, "\(permission)")
            #expect(c.statusRow == row)
            #expect(screen.found(c) == nil)
            // The main screen never nags: today's answer and footnote.
            let s = screen.located(c)
            #expect(s.answer.text == screen.typed.answer.text)
            #expect(s.answer.footnote == screen.typed.answer.footnote)
        }
    }

    @Test func aLapsedAllowOnceTurnsTheSwitchOffWithoutAsking() async {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        let c = screen.controller(fake)
        var lapsed = 0
        c.onLapse = {
            lapsed += 1
            c.setEnabled(false)
        }
        c.setEnabled(true)
        c.show()
        c.hide()
        fake.permission = .notDetermined
        c.show()
        await c.settle()
        #expect(lapsed == 1)
        #expect(!c.enabled)
        #expect(fake.prompts == 0)
    }

    @Test func aRoughFixGetsOneRetryAtTheBestAccuracy() async throws {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: 1600, accuracy: 1000), screen.fix(north: 1600, accuracy: 1000)]
        let c = screen.controller(fake)
        c.setEnabled(true)
        _ = screen.found(c)
        c.show()
        await c.settle(until: { fake.requested.count >= 2 })
        #expect(fake.requested == [.nearestTenMeters, .best])
        let here = try #require(screen.found(c)?.here)
        #expect(here.offReason == .rough)
        // Near departure, with only the default 10 minutes: nothing says how long the rider takes.
        #expect(screen.located(c).answer.state == .untimed)
        #expect(screen.located(c).answer.footnote.first?.text == "No estimate from here")
    }

    /// Whatever the way there, a fix also finds the closest terminal, so a driver's is as precise as a walker's.
    @Test func aDriveAsksForAWalksAccuracyToo() async throws {
        var screen = DemoScreen()
        screen.settings.gettingThere = GettingThere.drive.rawValue
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: 1600)]
        let c = screen.controller(fake)
        c.setEnabled(true)
        _ = screen.found(c)
        c.show()
        await c.settle(until: { c.fix != nil })
        #expect(fake.requested == [.nearestTenMeters])
        #expect(try #require(screen.found(c)).mode == .drive)
    }

    @Test func withoutATableTheEstimateIsOff() async throws {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: 1600)]
        let c = screen.controller(fake, table: nil)
        c.setEnabled(true)
        c.show()
        await c.settle(until: { c.fix != nil })
        let here = try #require(screen.found(c)?.here)
        #expect(here.status == .off && here.offReason == .noTable)
        let s = screen.located(c)
        #expect(s.answer.text == screen.typed.answer.text, "never an error, never a later answer")
        #expect(s.answer.footnote == screen.typed.answer.footnote)
    }

    @Test func noFixInTimeSaysNoEstimateNearDeparture() async throws {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [nil]
        let c = screen.controller(fake)
        c.setEnabled(true)
        c.show()
        await c.settle()
        let here = try #require(screen.found(c)?.here)
        #expect(here.status == .off && here.offReason == .noFix)
        #expect(!c.refixScheduled, "no loop after a failed attempt")
    }

    @Test func aPendingFixShowsNothingAndIsCancelledOnHide() async throws {
        let screen = DemoScreen(demoTimes: true)
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.holds = true
        let c = screen.controller(fake)
        c.setEnabled(true)
        _ = screen.found(c)
        c.show()
        await c.settle()
        let here = try #require(screen.found(c)?.here)
        #expect(here.status == .pending && here.offReason == nil)
        #expect(screen.located(c).answer.footnote == screen.typed.answer.footnote, "pending: the rider's own time")
        c.hide()
        await c.settle()
        #expect(fake.cancels == 1)
        #expect(screen.found(c)?.here?.offReason == .noFix)
    }

    @Test func whileVisibleANewFixWaitsForTheBandAndNotWhenHidden() async {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: 1600)]
        let c = screen.controller(fake)
        c.setEnabled(true)
        _ = screen.found(c)
        c.show()
        await c.settle()
        #expect(c.refixScheduled)
        c.hide()
        #expect(!c.refixScheduled)
        // Back with a usable band: no new fix, the re-fix waits again.
        c.show()
        await c.settle()
        #expect(fake.requested.count == 1)
        #expect(c.refixScheduled)
        // Pull to refresh: a new fix now.
        fake.fixes = [screen.fix(north: 1600)]
        c.refresh()
        await c.settle()
        #expect(fake.requested.count == 2)
    }

    // MARK: The hold, in memory only

    @Test func theHoldSurvivesAHideAndGoesWithTheSwitch() async throws {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: 1600)]
        let c = screen.controller(fake)
        c.setEnabled(true)
        _ = screen.found(c)
        c.show()
        await c.settle()
        _ = screen.found(c)
        let held = try #require(c.paceHold)
        #expect(held.minutes > screen.typed.plan.accessMinutes)
        c.hide()
        c.show()
        await c.settle()
        #expect(c.paceHold == held, "a quick reopen can't reset it")
        c.setEnabled(false)
        #expect(c.paceHold == nil)
        #expect(screen.found(c) == nil)
    }

    /// "Off and fallbacks": denied and approximate are the switch-off case.
    /// The hold stays in memory (it applies again once the grant is back),
    /// but the answer and footnote are today's while it isn't.
    @Test func aHoldInMemoryIsIgnoredWhileDeniedOrApproximate() async throws {
        let screen = DemoScreen()
        for permission in [LocationPermission.denied, .granted(precise: false)] {
            let fake = FakeLocationProvider(.granted(precise: true))
            fake.fixes = [screen.fix(north: 1600)]
            let c = screen.controller(fake)
            c.setEnabled(true)
            _ = screen.found(c)
            c.show()
            await c.settle()
            _ = screen.found(c)
            let held = try #require(c.paceHold)
            #expect(held.minutes > screen.typed.plan.accessMinutes)
            #expect(screen.located(c).answer.fromHere)
            fake.change(permission)
            let s = screen.located(c)
            #expect(c.paceHold == held, "kept in memory: \(permission)")
            #expect(s.answer.text == screen.typed.answer.text, "\(permission)")
            #expect(s.answer.footnote == screen.typed.answer.footnote, "\(permission)")
            #expect(!s.answer.fromHere)
        }
    }

    /// A Woodstock dock time is the rider's own (`ownMinutes`), also on a
    /// fresh install before any is set (the default 10). Near departure the
    /// walk from here sets the leave time all the same.
    @Test func aFreshWoodstockDockTimeIsTheRidersOwn() async throws {
        var screen = DemoScreen(network: .waterShuttle, at: "2026-12-08T17:04:00-08:00")
        screen.settings.terminals = [:]
        let typed = screen.typed
        #expect(typed.plan.accessMinutes == FixedPair.defaultMinutes && typed.plan.accessMinutes == 10)
        #expect(typed.plan.ownMinutes && typed.plan.accessTo == .dock)
        #expect(typed.answer.text.detail.hasPrefix("Leave by "))
        let c = screen.controller(InjectedLocationProvider(DemoTravel.location(.waterShuttle), clock: .fixed(screen.now)))
        c.setEnabled(true)
        c.show()
        await c.settle(until: { c.fix != nil })
        let band = try #require(screen.found(c)?.hereBand)
        #expect(band.loMinutes <= 10 && 10 <= band.hiMinutes, "the demo band brackets the default 10")
        let located = screen.located(c)
        #expect(located.answer.fromHere && located.answer.text.detail.hasPrefix("Leave here by "))
        #expect(located.footnote(operatorWords: [])[0] == "27 min walk from here + 2 min early")
    }

    @Test func aShowFifteenMinutesAfterTheBandReleasesTheHold() async throws {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: 1600)]
        let now = NowBox(screen.now)
        let c = screen.controller(fake, clock: WBClock { now.value })
        c.setEnabled(true)
        _ = screen.found(c)
        c.show()
        await c.settle()
        _ = screen.found(c)
        #expect(c.paceHold != nil)
        c.hide()
        now.value = screen.now.addingTimeInterval(15 * 60 + 0.001)
        fake.holds = true
        c.show()
        #expect(c.paceHold == nil)
    }

    @Test func theControllerPrintsRedacted() async {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: 1600)]
        let c = screen.controller(fake)
        c.setEnabled(true)
        c.show()
        await c.settle()
        let here = screen.found(c)
        #expect(here?.here?.band != nil)
        var dumped = ""
        dump(c, to: &dumped)
        dump(here, to: &dumped)
        for p in ["\(c)", String(reflecting: c), dumped, "\(String(describing: here))"] {
            #expect(!p.contains("37809"), "\(p)")
            #expect(!p.contains("122393"), "\(p)")
        }
    }
}

/// A clock a test moves.
final class NowBox: @unchecked Sendable {
    var value: Date
    init(_ value: Date) { self.value = value }
}
