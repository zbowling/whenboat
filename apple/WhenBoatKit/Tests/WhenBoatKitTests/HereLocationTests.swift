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
    /// Waits for the attempt in flight, if any.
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

/// The demo bay at the screenshot instant (Mon 4:48 PM): browsing SF →
/// Alameda Seaplane (10 + 5 min), or the demo commute (work, walk 15 + 5).
@MainActor
struct DemoScreen {
    let now: Date
    let store: SnapshotStore
    var settings: UserSettings

    init(network: DemoData.Network = .bay, at: String = "2026-12-07T16:48:00-08:00", commute: Bool = false) {
        now = WBTime.parse(at)!
        store = SnapshotStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-here-\(UUID().uuidString)"))
        DemoData.install(into: store, now: now, network: network)
        var s = UserSettings()
        if network == .waterShuttle {
            s = DemoData.waterShuttleSettings(s)
        } else if commute {
            s.commutes = [DemoData.commute]
            s.defaultCommuteId = DemoData.commute.id
        } else {
            s.browsing = true
        }
        s.clock = .h12
        s.estimateFromLocation = true
        settings = s
    }

    var pair: FixedPair? { settings.accessMinutesByTerminal == nil ? nil : .waterShuttle }

    /// What every typed surface computes: widgets, the watch, intents, the menu bar.
    var typed: ClockState { ClockState.make(settings: settings, store: store, now: now, deviceTimeZone: DemoData.zone, only: pair)! }

    /// The main screen's state with the controller's memory.
    func located(_ c: HereController) -> ClockState {
        let t = typed
        return t.located(c.here(for: t, settings: settings, now: now), now: now, deviceTimeZone: DemoData.zone)
    }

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
        #expect(UserSettings().estimateFromLocation == false)
        #expect(UserSettings().browseTravelMode == .walk)
        #expect(UserSettings().parkAndWalkMinutes == nil)
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        #expect(c.here(for: screen.typed, settings: screen.settings, now: screen.now) == nil)
        c.show()
        #expect(fake.requested.isEmpty, "no fix with the switch off")
        // The Mac: no provider, never an estimate, whatever the switch says.
        let mac = HereController(provider: nil, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        mac.setEnabled(true)
        mac.show()
        #expect(!mac.available && mac.here(for: screen.typed, settings: screen.settings, now: screen.now) == nil)
        #expect(mac.statusRow == .none)
    }

    @Test func onlyTheSwitchAsksAndThenAFixGivesABand() async throws {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.notDetermined)
        fake.fixes = [screen.fix(north: 1600)]
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.setEnabled(true)
        _ = c.here(for: screen.typed, settings: screen.settings, now: screen.now)
        c.show()
        await c.settle()
        #expect(fake.prompts == 0, "showing the screen never prompts")
        #expect(fake.requested.isEmpty)
        #expect(c.statusRow == .locationOff)
        await c.turnedOn()
        await c.settle()
        #expect(fake.prompts == 1)
        #expect(fake.requested == [.nearestTenMeters], "walk asks ten metres")
        let here = try #require(c.here(for: screen.typed, settings: screen.settings, now: screen.now))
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
            let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
            c.setEnabled(true)
            #expect(c.recentOnMap() == nil)
            _ = c.here(for: screen.typed, settings: screen.settings, now: screen.now)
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

    @Test func deniedAndApproximateShowTheirRowAndNeverAFix() async throws {
        let screen = DemoScreen()
        for (permission, row, reason) in [
            (LocationPermission.denied, HereStatusRow.locationOff, TravelOffReason.denied),
            (.granted(precise: false), .preciseOff, .approximate),
        ] {
            let fake = FakeLocationProvider(permission)
            let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
            c.setEnabled(true)
            await c.turnedOn()
            c.show()
            await c.settle()
            #expect(fake.prompts == 0 && fake.requested.isEmpty, "\(permission)")
            #expect(c.statusRow == row)
            let here = try #require(c.here(for: screen.typed, settings: screen.settings, now: screen.now))
            #expect(here.status == .off && here.offReason == reason)
            // The main screen never nags: today's answer and footnote.
            let s = screen.located(c)
            #expect(s.answer.text == screen.typed.answer.text)
            #expect(s.answer.footnote == screen.typed.answer.footnote)
        }
    }

    @Test func aLapsedAllowOnceTurnsTheSwitchOffWithoutAsking() async {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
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
        fake.fixes = [screen.fix(north: 1600, accuracy: 400), screen.fix(north: 1600, accuracy: 400)]
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.setEnabled(true)
        _ = c.here(for: screen.typed, settings: screen.settings, now: screen.now)
        c.show()
        await c.settle(until: { fake.requested.count >= 2 })
        #expect(fake.requested == [.nearestTenMeters, .best])
        let here = try #require(c.here(for: screen.typed, settings: screen.settings, now: screen.now))
        #expect(here.offReason == .rough)
        // Near departure: `no estimate from here`.
        #expect(screen.located(c).answer.footnote.contains { $0.text == "no estimate from here" })
    }

    @Test func driveAsksAHundredMetres() async {
        var screen = DemoScreen()
        screen.settings.browseTravelMode = .drive
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: 1600)]
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.setEnabled(true)
        _ = c.here(for: screen.typed, settings: screen.settings, now: screen.now)
        c.show()
        await c.settle(until: { !fake.requested.isEmpty })
        // A slow runner can let the real-time refresh (`fixTimeout`, 15 s) fire before this check, so a
        // second request may follow: the first one, and every one, must still be at a hundred metres.
        #expect(fake.requested.first == .hundredMeters)
        #expect(fake.requested.allSatisfy { $0 == .hundredMeters })
        #expect(c.parkAndWalkDefault(terminal: "sf-ferry-building") == 8)
    }

    @Test func withoutATableTheEstimateIsOffAndNoFixIsTaken() async throws {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { nil })
        c.setEnabled(true)
        c.show()
        await c.settle()
        #expect(fake.requested.isEmpty)
        let here = try #require(c.here(for: screen.typed, settings: screen.settings, now: screen.now))
        #expect(here.status == .off && here.offReason == .noTable)
        let s = screen.located(c)
        #expect(s.answer.text == screen.typed.answer.text, "never an error, never a later answer")
        #expect(s.answer.footnote.contains { $0.text == "no estimate from here" })
    }

    @Test func noFixInTimeSaysNoEstimateNearDeparture() async throws {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [nil]
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.setEnabled(true)
        c.show()
        await c.settle()
        let here = try #require(c.here(for: screen.typed, settings: screen.settings, now: screen.now))
        #expect(here.status == .off && here.offReason == .noFix)
        #expect(!c.refixScheduled, "no loop after a failed attempt")
    }

    @Test func aPendingFixShowsNothingAndIsCancelledOnHide() async throws {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.holds = true
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.setEnabled(true)
        _ = c.here(for: screen.typed, settings: screen.settings, now: screen.now)
        c.show()
        await c.settle()
        let here = try #require(c.here(for: screen.typed, settings: screen.settings, now: screen.now))
        #expect(here.status == .pending && here.offReason == nil)
        #expect(screen.located(c).answer.footnote == screen.typed.answer.footnote, "pending: no segment")
        c.hide()
        await c.settle()
        #expect(fake.cancels == 1)
        #expect(c.here(for: screen.typed, settings: screen.settings, now: screen.now)?.offReason == .noFix)
    }

    @Test func whileVisibleANewFixWaitsForTheBandAndNotWhenHidden() async {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: 1600)]
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.refixFloor = .seconds(3600)  // no re-fix mid-test on a slow runner
        c.setEnabled(true)
        _ = c.here(for: screen.typed, settings: screen.settings, now: screen.now)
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

    @Test func aCommuteThatBikesKeepsTypedMinutes() async {
        let screen = DemoScreen(at: "2026-12-07T08:00:00-08:00", commute: true)
        let fake = FakeLocationProvider(.granted(precise: true))
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.setEnabled(true)
        // The demo morning window bikes from home.
        #expect(screen.typed.plan.mode == .bike)
        #expect(c.here(for: screen.typed, settings: screen.settings, now: screen.now) == nil)
    }

    // MARK: The hold, in memory only

    @Test func theHoldSurvivesAHideAndGoesWithTheSwitch() async throws {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: 1600)]
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.setEnabled(true)
        _ = c.here(for: screen.typed, settings: screen.settings, now: screen.now)
        c.show()
        await c.settle()
        _ = c.here(for: screen.typed, settings: screen.settings, now: screen.now)
        let held = try #require(c.held)
        #expect(held.basisMinutes > screen.typed.plan.accessMinutes)
        c.hide()
        c.show()
        await c.settle()
        #expect(c.held == held, "a quick reopen can't reset it")
        c.setEnabled(false)
        #expect(c.held == nil)
        #expect(c.here(for: screen.typed, settings: screen.settings, now: screen.now) == nil)
    }

    /// "Off and fallbacks": denied and approximate are the switch-off case.
    /// The hold stays in memory (it applies again once the grant is back),
    /// but the answer and footnote are today's while it isn't.
    @Test func aHoldInMemoryIsIgnoredWhileDeniedOrApproximate() async throws {
        let screen = DemoScreen()
        for permission in [LocationPermission.denied, .granted(precise: false)] {
            let fake = FakeLocationProvider(.granted(precise: true))
            fake.fixes = [screen.fix(north: 1600)]
            let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
            c.setEnabled(true)
            _ = c.here(for: screen.typed, settings: screen.settings, now: screen.now)
            c.show()
            await c.settle()
            _ = c.here(for: screen.typed, settings: screen.settings, now: screen.now)
            let held = try #require(c.held)
            #expect(held.basisMinutes > screen.typed.plan.accessMinutes)
            #expect(screen.located(c).answer.fromHere)
            fake.change(permission)
            let s = screen.located(c)
            #expect(c.held == held, "kept in memory: \(permission)")
            #expect(s.answer.text == screen.typed.answer.text, "\(permission)")
            #expect(s.answer.footnote == screen.typed.answer.footnote, "\(permission)")
            #expect(!s.answer.fromHere)
        }
    }

    /// travel-time.md "Inputs": a Woodstock dock time is the rider's own
    /// (`ownMinutes`), also on a fresh install before any is set (`T` is then
    /// the default 10). A band that brackets 10 keeps the typed answer.
    @Test func aFreshWoodstockDockTimeIsTheRidersOwn() async throws {
        var screen = DemoScreen(network: .waterShuttle, at: "2026-12-08T17:04:00-08:00")
        var s = screen.settings
        s.accessMinutesByTerminal = nil
        s.browseMarginMinutes = UserSettings().browseMarginMinutes
        s = FixedPair.waterShuttle.choosing(.outbound, in: s)
        screen.settings = s
        let typed = try #require(
            ClockState.make(settings: s, store: screen.store, now: screen.now, deviceTimeZone: DemoData.zone, only: .waterShuttle))
        #expect(typed.plan.accessMinutes == FixedPair.defaultMinutes && typed.plan.accessMinutes == 10)
        #expect(typed.plan.ownMinutes && typed.plan.accessTo == .dock)
        let c = HereController(
            provider: InjectedLocationProvider(DemoTravel.location(.waterShuttle), clock: .fixed(screen.now)),
            clock: .fixed(screen.now), loadTable: { DemoTravel.table(.waterShuttle) })
        c.setEnabled(true)
        _ = c.here(for: typed, settings: s, now: screen.now)
        c.show()
        await c.settle()
        let here = try #require(c.here(for: typed, settings: s, now: screen.now))
        let band = try #require(here.usableBand(now: screen.now))
        #expect(band.loMinutes <= 10 && 10 <= band.hiMinutes, "the demo band brackets the default 10")
        #expect(c.held?.basisMinutes == 10, "held at T: the band fits the rider's own minutes")
        let located = typed.located(here, now: screen.now, deviceTimeZone: DemoData.zone)
        #expect(located.answer.text == typed.answer.text)
        #expect(!located.answer.fromHere)
        #expect(located.answer.text.detail.hasPrefix("Leave by "))
    }

    @Test func aShowFifteenMinutesAfterTheBandReleasesTheHold() async throws {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: 1600)]
        let now = NowBox(screen.now)
        let c = HereController(provider: fake, clock: WBClock { now.value }, loadTable: { DemoTravel.table(.bay) })
        c.setEnabled(true)
        _ = c.here(for: screen.typed, settings: screen.settings, now: now.value)
        c.show()
        await c.settle()
        _ = c.here(for: screen.typed, settings: screen.settings, now: now.value)
        #expect(c.held != nil)
        c.hide()
        now.value = screen.now.addingTimeInterval(15 * 60 + 0.001)
        fake.holds = true
        c.show()
        #expect(c.held == nil)
    }

    @Test func theControllerPrintsRedacted() async {
        let screen = DemoScreen()
        let fake = FakeLocationProvider(.granted(precise: true))
        fake.fixes = [screen.fix(north: 1600)]
        let c = HereController(provider: fake, clock: .fixed(screen.now), loadTable: { DemoTravel.table(.bay) })
        c.setEnabled(true)
        c.show()
        await c.settle()
        let here = c.here(for: screen.typed, settings: screen.settings, now: screen.now)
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
