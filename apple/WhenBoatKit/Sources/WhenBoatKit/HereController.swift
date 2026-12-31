import Foundation
import Observation

// "From where you are" in the iPhone and iPad apps (docs/domain/travel-time.md,
// "Opt-in and permissions" and "In memory only"): the switch, the OS's answer,
// and one-shot fixes on show, pull to refresh and before a band expires. The
// closest terminal and the main screen's estimate are in
// HereController+Trip.swift. Everything location-derived (the fix, the bands,
// the hold) lives in this object's memory only: it is never stored, restored,
// logged or handed to any other surface, and process death drops it. Only the
// app's main screen reads `tripHere`; widgets, the watch, the Mac menu bar, App
// Intents, Siri, Shortcuts and the Live Activity plan from settings with typed
// minutes (`TripSurface.state` takes no location).

/// What Settings shows under the switch: nothing, `Location is off for {app}`
/// or `Precise Location is off`, each with `Open Settings`. The main screen
/// never nags.
public enum HereStatusRow: Hashable, Sendable { case none, locationOff, preciseOff }

@MainActor
@Observable
public final class HereController {
    /// A one-shot fix gives up after this.
    public static let fixTimeout: Duration = .seconds(15)
    /// While visible, a new fix is taken this long before the band expires
    /// (`observedAt + maxAge − 45 s`: 75 s for walk, 45 s for drive), so a new
    /// band normally lands before the old one goes.
    public static let refixLeadSeconds = 45

    /// The Settings switch, as the app last set it.
    public private(set) var enabled = false
    /// The OS's answer, read again whenever it may have changed.
    public private(set) var permission: LocationPermission = .notDetermined
    /// The switch's own OS prompt is up.
    public private(set) var asking = false

    /// `More exact times`: the router's answers for where the rider is.
    @ObservationIgnored public let exact = ExactTimes()
    @ObservationIgnored let provider: (any LocationProvider)?
    @ObservationIgnored let clock: WBClock
    @ObservationIgnored let loadTable: () -> TravelTable?
    @ObservationIgnored var tableLoaded = false
    /// The wait before a confirming fix (`NearConstants.holdConfirmSeconds`); tests that drive the
    /// confirming fix themselves set it long, so a slow runner's real 20 s can't fire it mid-test.
    @ObservationIgnored var confirmDelay: Duration = .seconds(NearConstants.holdConfirmSeconds)
    /// The soonest a re-fix runs (`fixTimeout`). Tests raise it so a slow
    /// runner's wall clock can't fire one mid-test.
    @ObservationIgnored var refixFloor: Duration = HereController.fixTimeout
    @ObservationIgnored var table: TravelTable?
    /// The latest fix (in memory only).
    @ObservationIgnored var fix: HereFix?
    /// While `fix` is an early reading of the ask in flight: the fix and
    /// lookups from before it. The ask's end puts them back, so an early
    /// reading changes no terminal, trip, hold or remembered look.
    @ObservationIgnored var beforeEarly: BeforeEarly?
    /// The rider's way to the terminal on screen, as last asked for (`tripHere`); walk for `Custom time`.
    @ObservationIgnored var riderWay = TravelMode.walk
    /// A fix request is in flight.
    @ObservationIgnored private(set) var pending = false
    /// The last attempt gave no fix.
    @ObservationIgnored var failed = false
    @ObservationIgnored var attempt: Task<Void, Never>?
    @ObservationIgnored var refix: Task<Void, Never>?
    /// Each terminal and mode's lookup of the latest fix, and the band before it (`previous`, for `confident`).
    @ObservationIgnored var lookups: [Route: LookupEntry] = [:]
    @ObservationIgnored var visible = false
    /// This process has seen a grant: a later "not determined" is a lapsed Allow Once.
    @ObservationIgnored var sawGrant = false
    /// What the main screen last asked an estimate for (`tripHere`); nil
    /// before it has, and for a trip with none. A fix is taken whenever the
    /// switch is on, whatever the trip: each one also finds the closest
    /// terminal (`locate`).
    @ObservationIgnored var route: Route?
    // The commute model (docs/domain/commute-model.md): the closest terminal
    // and the pace hold, in memory only like the fix they come from.
    /// A single-route companion's two docks (`nearerEnd`), else nil (`nearestTerminal`).
    @ObservationIgnored public var onlyBetween: FixedPair?
    @ObservationIgnored var nearHold: NearHold?
    @ObservationIgnored var lastNearest: Nearest?
    /// The last fix `nearHold` acted on (its result named a terminal or
    /// candidates and wasn't close and imprecise), and when it was read: the
    /// picker's `Near you` rows come from it (`nearYou(listed:)`). In memory only.
    @ObservationIgnored var nearFix: (fix: HereFix, now: Date)?
    @ObservationIgnored var atTerminalId: String?
    /// The trip's `refixAt` inputs as `tripHere` last saw them (in memory only).
    @ObservationIgnored var tripRefix: TripRefix?
    /// `tripFix` for the latest fix (in memory only).
    @ObservationIgnored var tripFixCache: (fix: HereFix, value: TripChooser.Fix)?
    /// The hold (commute-model.md "The candidate, the hold and the basis"):
    /// across hide and show, never across process death.
    @ObservationIgnored var paceHold: PaceHold?
    @ObservationIgnored var confirms = 0
    @ObservationIgnored var confirming = false
    /// Something the answer reads changed (a fix landed or failed, the OS's
    /// answer): the app recomputes.
    @ObservationIgnored public var onChange: (() -> Void)?
    /// An Allow Once grant lapsed while the switch was on: the app turns the
    /// switch off. It never prompts again by itself.
    @ObservationIgnored public var onLapse: (() -> Void)?

    /// A terminal and a way there: what the main screen estimates for, and
    /// what a lookup of the fix answers.
    struct Route: Hashable {
        var terminal: String
        var mode: TravelMode
    }

    struct LookupEntry {
        var fix: HereFix
        var result: TravelLookup
        var previous: TravelBand?
    }

    struct BeforeEarly {
        var fix: HereFix?
        var lookups: [Route: LookupEntry]
    }

    /// `provider` nil: this device never uses location (the Mac). `loadTable`
    /// runs once, the first time the switch is on (the bundled table, or demo
    /// mode's synthetic one); nil there means no estimate, never an error.
    public init(provider: (any LocationProvider)?, clock: WBClock, loadTable: @escaping () -> TravelTable?) {
        self.provider = provider
        self.clock = clock
        self.loadTable = loadTable
        if let provider {
            permission = provider.permission
            if case .granted = permission { sawGrant = true }
        }
        exact.onChange = { [weak self] in self?.exactChanged() }
        provider?.onPermissionChange = { [weak self] in self?.permissionChanged() }
    }

    /// Whether this device estimates from location at all (iPhone and iPad; never the Mac).
    public var available: Bool { provider != nil }

    /// Settings' status row.
    public var statusRow: HereStatusRow {
        guard available, enabled, !asking else { return .none }
        switch permission {
        case .denied, .notDetermined: return .locationOff
        case .granted(precise: false): return .preciseOff
        case .granted(precise: true): return .none
        }
    }

    /// The terminal's usual parking and walk to the gate (the table's), for
    /// the Settings stepper; nil without a table entry.
    public func parkAndWalkDefault(terminal: String) -> Int? {
        guard enabled else { return nil }
        return currentTable()?.terminals[terminal]?.parkAndWalkMinutes
    }

    // MARK: Events

    /// The switch changed (a tap, a restored setting, Reset). Off forgets
    /// everything in memory, the hold included.
    public func setEnabled(_ on: Bool) {
        guard on != enabled else { return }
        enabled = on
        if on {
            readPermission()
        } else {
            forget()
        }
    }

    /// The switch was turned on by a tap: the only thing that can raise the
    /// OS prompt (When In Use). Then a fix, when the grant is precise.
    public func turnedOn() async {
        guard let provider, enabled else { return }
        if provider.permission == .notDetermined {
            asking = true
            _ = await provider.requestPermission()
            asking = false
        }
        readPermission()
        requestFix()
        onChange?()
    }

    /// The main screen became visible: a hold older than 15 minutes goes
    /// (`show`), and a fix is taken when the switch is on, the grant stands
    /// and no band to the route on screen is usable (a rough, stale or
    /// out-of-area reading is none, however fresh).
    public func show() {
        visible = true
        guard available, enabled else { return }
        readPermission()
        nearHold = NearHold.next(nearHold, .show(now: clock.now()))
        if let h = paceHold { paceHold = PaceHold.next(h, .show(key: h.key, now: clock.now())) }
        confirms = 0
        if hasUsableBand {
            scheduleRefix()
        } else {
            requestFix()
        }
        onChange?()
    }

    /// The main screen went away: a pending fix is cancelled and no re-fix
    /// waits. The hold stays in memory for the next show.
    public func hide() {
        visible = false
        refix?.cancel()
        refix = nil
        guard attempt != nil else { return }
        attempt?.cancel()
        attempt = nil
        provider?.cancel()
        pending = false
        dropEarly()
        onChange?()
    }

    /// One fix for the Live boats map, while it shows them. It is
    /// kept by the map in memory, and never becomes the answer's.
    public func onMap() async -> HereFix? {
        guard let provider, enabled, permission == .granted(precise: true) else { return nil }
        let got = await provider.fix(accuracy: .first(.walk), timeout: Self.fixTimeout)
        // Turned off or refused while the fix was on its way: dropped.
        guard enabled, permission == .granted(precise: true) else { return nil }
        return got
    }

    /// The answer's last fix, for the Live boats map to open on at once, while it still counts.
    public func recentOnMap() -> HereFix? {
        guard enabled, permission == .granted(precise: true), let fix else { return nil }
        return (0...Double(NearConstants.maxAgeSeconds)).contains(clock.now().timeIntervalSince(fix.observedAt)) ? fix : nil
    }

    /// The straight line from a fix that still counts to `terminal`, in whole meters.
    public func straightMeters(to terminal: String) -> Int64? {
        recentOnMap().flatMap { Journey.crowMm(table: table, terminal: terminal, fix: $0) }.map { $0 / 1000 }
    }

    /// Pull to refresh: a new fix.
    public func refresh() {
        guard visible else { return }
        refix?.cancel()
        refix = nil
        requestFix()
    }

    /// Reset: the switch is off and nothing is remembered.
    public func reset() {
        enabled = false
        exact.reset()
        forget()
    }

    // MARK: Internals

    /// The screen shows `new` (each recompute calls `tripHere`). While
    /// visible, a new route gets a fix when no band to it is usable, else its
    /// re-fix. One without an estimate stops nothing: finding the closest
    /// terminal goes on whatever the trip.
    func follow(_ new: Route?) {
        guard new != route else { return }
        route = new
        guard new != nil, available, enabled, visible else { return }
        // After this recompute: asking reports a change, which recomputes.
        Task { @MainActor [weak self] in self?.routeChanged() }
    }

    func routeChanged() {
        guard visible, enabled, route != nil else { return }
        if hasUsableBand {
            scheduleRefix()
        } else {
            requestFix()
        }
    }

    func currentTable() -> TravelTable? {
        if !tableLoaded {
            tableLoaded = true
            table = loadTable()
        }
        return table
    }

    /// The lookup of `fix` for one terminal and mode, once per fix (so its
    /// `previous`, and with it `confident`, stays put between recomputes); a
    /// band past its age reads `stale`, and a fix from the future is looked
    /// up again as time catches up.
    func lookup(_ table: TravelTable, terminal: String, mode: TravelMode, fix: HereFix, now: Date) -> TravelLookup {
        let key = Route(terminal: terminal, mode: mode)
        let result: TravelLookup
        if let e = lookups[key], e.fix == fix, e.result.offReason != .future {
            result = e.result
        } else {
            let entry = lookups[key]
            let last = entry.flatMap { $0.fix == fix ? $0.previous : ($0.result.band ?? $0.previous) }
            let previous = last.flatMap { $0.usable(mode, now: now) ? $0 : nil }
            result = Travel.band(
                table: table, terminal: terminal, mode: mode.accessMode, fix: fix, now: now, parking: nil, previous: previous)
            lookups[key] = LookupEntry(fix: fix, result: result, previous: previous)
        }
        if let b = result.band, !b.usable(mode, now: now) { return .off(.stale) }
        return result
    }

    /// The fix in memory gives the route on screen a usable band: fresh,
    /// precise enough and inside the table's area (a rough, stale, future or
    /// out-of-area reading gives none).
    var hasUsableBand: Bool {
        guard let route, let fix, let table = currentTable() else { return false }
        return lookup(table, terminal: route.terminal, mode: route.mode, fix: fix, now: clock.now()).band != nil
    }

    func readPermission() {
        guard let provider else { return }
        let p = provider.permission
        if case .granted = p { sawGrant = true }
        if p == .notDetermined, sawGrant, enabled, !asking {
            // An Allow Once grant lapsed: the switch turns itself off (never re-prompt).
            sawGrant = false
            if p != permission { permission = p }
            onLapse?()
            return
        }
        if p != permission { permission = p }
        if p != .granted(precise: true) {
            // No position is kept once the OS stops allowing it; the hold stays (only ever earlier).
            attempt?.cancel()
            attempt = nil
            pending = false
            beforeEarly = nil
            fix = nil
            nearFix = nil
            lookups = [:]
        }
    }

    func permissionChanged() {
        readPermission()
        if enabled, visible, !hasUsableBand { requestFix() }
        onChange?()
    }

    /// One attempt at a time, only while visible, with the switch on and a
    /// precise grant, whatever the way there: finding the closest terminal
    /// wants a walk's accuracy. A `rough` fix gets one retry at the best
    /// accuracy, and so does a fix over 30 m near close terminals
    /// (`wantsPrecise`, which `nearHold` would count for nothing). The more
    /// accurate of the two is kept (the retry on
    /// a tie, the first when the retry is rougher or brings nothing). Each
    /// request has its own `fixTimeout`, so an ask with its retry can take
    /// twice that (`FindingWait.maxSeconds`).
    /// Flow: docs/flows/where-you-are.md#take-a-fix
    func requestFix() {
        guard let provider, enabled, visible, attempt == nil, permission == .granted(precise: true) else { return }
        pending = true
        refix?.cancel()
        refix = nil
        attempt = Task { [weak self] in
            let early: @MainActor (HereFix) -> Void = { [weak self] in self?.showEarly($0) }
            var got = await provider.fix(accuracy: .first(.walk), timeout: Self.fixTimeout, early: early)
            if let first = got, !Task.isCancelled, Self.rough(first) || self?.wantsPrecise(first) == true {
                self?.showEarly(first)
                let retried = await provider.fix(accuracy: .best, timeout: Self.fixTimeout)
                got = retried.map { $0.accuracyMeters <= first.accuracyMeters ? $0 : first } ?? first
            }
            guard let self, !Task.isCancelled else { return }
            self.attempt = nil
            self.landed(got)
        }
        onChange?()
    }

    /// The roughest reading worth showing while a sharper one is on its way, as on Android.
    static let earlyMeters: Double = 100

    /// With no fix that counts, the first reading of the ask in flight that
    /// counts in the rider's way (a drive has no speed limit) shows the
    /// distance and the time at once; the ask goes on for its fix.
    /// Flow: docs/flows/where-you-are.md#show-the-first-reading
    func showEarly(_ reading: HereFix) {
        guard attempt != nil, pending, beforeEarly == nil, recentOnMap() == nil, reading.accuracyMeters <= Self.earlyMeters,
            Journey.youLocation(grant: .precise, fix: reading, mode: riderWay, now: clock.now()).location == .fresh
        else { return }
        beforeEarly = BeforeEarly(fix: fix, lookups: lookups)
        fix = reading
        lookups = [:]
        onChange?()
    }

    private func dropEarly() {
        guard let before = beforeEarly else { return }
        beforeEarly = nil
        fix = before.fix
        lookups = before.lookups
    }

    func landed(_ got: HereFix?) {
        pending = false
        dropEarly()
        if let got {
            fix = got
            failed = false
            locate(got)
        } else {
            // An older fix stays until its band expires.
            failed = true
        }
        scheduleRefix()
        onChange?()
        // The recompute has read this fix: its own re-fix replaces the one the last fix gave.
        if !pending, !confirming { scheduleNextFix() }
    }

    /// While visible and the route on screen has a usable band, the next fix
    /// at `band.observedAt + maxAge − 45 s` (never sooner than the timeout, so
    /// fixes that arrive old can't loop). No band, no re-fix: the next show,
    /// pull to refresh or new route asks again.
    /// Flow: docs/flows/where-you-are.md#fix-again-before-it-expires
    func scheduleRefix() {
        refix?.cancel()
        refix = nil
        confirming = false
        if visible, enabled, !failed, fix != nil, needsConfirm, confirms < Self.maxConfirms {
            // A confirming fix 20 s after one whose terminal is waiting in
            // `nearHold`, or whose band is precise but not yet agreeing.
            confirms += 1
            confirming = true
            refix = Task { [weak self] in
                try? await Task.sleep(for: self?.confirmDelay ?? .seconds(NearConstants.holdConfirmSeconds))
                guard !Task.isCancelled, let self else { return }
                self.refix = nil
                self.confirming = false
                self.requestFix()
            }
            return
        }
        scheduleNextFix()
    }

    /// The re-fix alone, never a confirming one.
    private func scheduleNextFix() {
        refix?.cancel()
        refix = nil
        guard visible, enabled, !failed, let fix else { return }
        let due: Date
        if let r = tripRefix {
            // pace/cases.json `refixAt`, shared with Android and the web: the drive floor's band beyond the walk
            // table, and a gate fix with no band, are refreshed too; `Custom time` only at the gate.
            let next = Pace.refixAt(
                setting: r.setting, walkBand: r.walk, driveBand: r.drive, bikeBand: r.bike, gateFixAt: r.gateFixAt,
                straightAt: r.straightAt)
            guard let at = next else { return }
            due = at
        } else {
            // Before the first `tripHere` with a fix.
            guard let mode = route?.mode, hasUsableBand else { return }
            due = fix.observedAt.addingTimeInterval(Double(TravelConstants.layer(mode).maxAgeSeconds - Self.refixLeadSeconds))
        }
        let delay = max(due.timeIntervalSince(clock.now()), Double(refixFloor.components.seconds))
        refix = Task { [weak self] in
            try? await Task.sleep(for: .seconds(delay))
            guard !Task.isCancelled, let self else { return }
            self.refix = nil
            // A re-fix is a new trigger: it may take its own confirming fixes (as on Android and the web).
            self.confirms = 0
            self.requestFix()
        }
    }

    /// When the next re-fix is due, for tests: nil when none waits.
    var refixScheduled: Bool { refix != nil }

    /// `⌈2 × accuracy⌉` over the walk's radius cap.
    static func rough(_ fix: HereFix) -> Bool {
        (2 * fix.accuracyMeters).rounded(.up) > Double(TravelConstants.walk.maxRadiusMeters)
    }

    func forget() {
        attempt?.cancel()
        attempt = nil
        refix?.cancel()
        refix = nil
        provider?.cancel()
        pending = false
        failed = false
        beforeEarly = nil
        fix = nil
        lookups = [:]
        nearHold = nil
        lastNearest = nil
        nearFix = nil
        atTerminalId = nil
        tripRefix = nil
        tripFixCache = nil
        paceHold = nil
        confirms = 0
        confirming = false
    }
}

// MARK: The commute model
