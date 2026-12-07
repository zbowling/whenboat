import Foundation
import Observation

// "From where you are" in the iPhone and iPad apps (docs/domain/travel-time.md,
// "Opt-in and permissions" and "In memory only"): the switch, the OS's answer,
// one-shot fixes on show, pull to refresh and before a band expires, and the
// engine's `here` input for the main screen. Everything location-derived (the
// fix, the bands, the hold) lives in this object's memory only: it is never
// stored, restored, logged or handed to any other surface, and process death
// drops it. Only the app's main screen reads `here(for:)`; widgets, the watch,
// the Mac menu bar, App Intents, Siri, Shortcuts and the Live Activity plan
// from settings with typed minutes (`ClockState.make` takes no `here`).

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

    @ObservationIgnored private let provider: (any LocationProvider)?
    @ObservationIgnored private let clock: WBClock
    @ObservationIgnored private let loadTable: () -> TravelTable?
    @ObservationIgnored private var tableLoaded = false
    @ObservationIgnored private var table: TravelTable?
    /// The latest fix (in memory only).
    @ObservationIgnored private var fix: HereFix?
    /// A fix request is in flight.
    @ObservationIgnored private(set) var pending = false
    /// The last attempt gave no fix.
    @ObservationIgnored private var failed = false
    @ObservationIgnored private var attempt: Task<Void, Never>?
    @ObservationIgnored private var refix: Task<Void, Never>?
    /// Each terminal and mode's lookup of the latest fix, and the band before it (`previous`, for `confident`).
    @ObservationIgnored private var lookups: [LookupKey: LookupEntry] = [:]
    /// The hold (travel-time.md "The basis and the hold"): across hide and
    /// show, never across process death.
    @ObservationIgnored private(set) var held: HereHold?
    @ObservationIgnored private var visible = false
    /// This process has seen a grant: a later "not determined" is a lapsed Allow Once.
    @ObservationIgnored private var sawGrant = false
    /// The way of getting there the screen last used (it picks the accuracy and the re-fix time).
    @ObservationIgnored private(set) var mode: TravelMode = .walk
    /// Something the answer reads changed (a fix landed or failed, the OS's
    /// answer): the app recomputes.
    @ObservationIgnored public var onChange: (() -> Void)?
    /// An Allow Once grant lapsed while the switch was on: the app turns the
    /// switch off. It never prompts again by itself.
    @ObservationIgnored public var onLapse: (() -> Void)?

    private struct LookupKey: Hashable {
        var terminal: String
        var mode: TravelMode
        var parking: Int?
    }

    private struct LookupEntry {
        var fix: HereFix
        var result: TravelLookup
        var previous: TravelBand?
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
    /// and no band is usable.
    public func show() {
        visible = true
        guard available, enabled else { return }
        readPermission()
        if let h = held {
            held = Travel.holdBasis(h, band: nil, key: h.key, ownMinutes: false, near: false, now: clock.now(), event: .show)
        }
        if hasUsableFix {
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
        onChange?()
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
        forget()
    }

    // MARK: The engine's input

    /// The engine's `here` for what the main screen shows, or nil (every
    /// rule is today's): the switch off, this device without location, or a
    /// commute window that bikes, takes transit or says other (typed minutes,
    /// no table). Runs the hold's `lookup` event with the current band, so a
    /// hold starts or rises only near departure and never falls.
    public func here(for state: ClockState, settings: UserSettings, now: Date) -> Here? {
        guard available, enabled else { return nil }
        let mode: TravelMode
        var parking: Int?
        if let commuteMode = state.plan.mode {
            // A commute window's own way of getting there; its minutes may
            // include parking, so a drive takes the table's park-and-walk.
            guard let m = TravelMode(commuteMode) else { return nil }
            mode = m
        } else {
            // Browsing, and Woodstock: `Getting there (when browsing)`.
            mode = settings.browseTravelMode
            parking = mode == .drive ? settings.parkAndWalkMinutes : nil
        }
        self.mode = mode
        let demo = TravelDemo(table: table?.synthetic == true, location: provider?.injected == true)
        func off(_ reason: TravelOffReason) -> Here {
            Here(mode: mode, status: pending ? .pending : .off, offReason: pending ? nil : reason, held: held, demo: demo)
        }
        switch permission {
        case .granted(precise: true): break
        case .granted(precise: false): return Here(mode: mode, status: .off, offReason: .approximate, held: held, demo: demo)
        case .denied, .notDetermined: return Here(mode: mode, status: .off, offReason: .denied, held: held, demo: demo)
        }
        guard let table = currentTable() else { return off(.noTable) }
        guard let fix else { return off(.noFix) }
        let found = lookup(table, terminal: state.from.id, mode: mode, parking: parking, fix: fix, now: now)
        let other = lookup(table, terminal: state.to.id, mode: mode, parking: parking, fix: fix, now: now).band
        let key = HereHoldKey(terminal: state.from.id, mode: mode, typedMinutes: state.plan.accessMinutes)
        held = Travel.holdBasis(
            held, band: found.band, key: key, ownMinutes: state.plan.ownMinutes,
            near: Engine.near(board: state.board, now: now, plan: state.plan), now: now, event: .lookup)
        guard case .band(let band, let bandDemo) = found else { return off(found.offReason ?? .noFix) }
        return Here(mode: mode, status: .band, band: band, other: other, held: held, demo: bandDemo)
    }

    // MARK: Internals

    private func currentTable() -> TravelTable? {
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
    private func lookup(_ table: TravelTable, terminal: String, mode: TravelMode, parking: Int?, fix: HereFix, now: Date) -> TravelLookup {
        let key = LookupKey(terminal: terminal, mode: mode, parking: parking)
        let result: TravelLookup
        if let e = lookups[key], e.fix == fix, e.result.offReason != .future {
            result = e.result
        } else {
            let entry = lookups[key]
            let last = entry.flatMap { $0.fix == fix ? $0.previous : ($0.result.band ?? $0.previous) }
            let previous = last.flatMap { $0.usable(mode, now: now) ? $0 : nil }
            result = Travel.band(
                table: table, terminal: terminal, mode: mode.accessMode, fix: fix, now: now, parking: parking, previous: previous)
            lookups[key] = LookupEntry(fix: fix, result: result, previous: previous)
        }
        if let b = result.band, !b.usable(mode, now: now) { return .off(.stale) }
        return result
    }

    private var hasUsableFix: Bool {
        guard let fix else { return false }
        let now = clock.now()
        let age = WBTime.millis(now) - WBTime.millis(min(fix.observedAt, now))
        return age <= Int64(TravelConstants.layer(mode).maxAgeSeconds) * 1000
    }

    private func readPermission() {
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
            fix = nil
            lookups = [:]
        }
    }

    private func permissionChanged() {
        readPermission()
        if enabled, visible, !hasUsableFix { requestFix() }
        onChange?()
    }

    /// One attempt at a time, only while visible, with the switch on, a
    /// precise grant and a table to look up. A `rough` fix gets one retry at
    /// the best accuracy.
    private func requestFix() {
        guard let provider, enabled, visible, attempt == nil, permission == .granted(precise: true), currentTable() != nil else {
            return
        }
        let mode = self.mode
        pending = true
        refix?.cancel()
        refix = nil
        attempt = Task { [weak self] in
            var got = await provider.fix(accuracy: .first(mode), timeout: Self.fixTimeout)
            if let first = got, Self.rough(first, mode), !Task.isCancelled {
                got = await provider.fix(accuracy: .best, timeout: Self.fixTimeout) ?? first
            }
            guard let self, !Task.isCancelled else { return }
            self.attempt = nil
            self.landed(got)
        }
        onChange?()
    }

    private func landed(_ got: HereFix?) {
        pending = false
        if let got {
            fix = got
            failed = false
        } else {
            // An older fix stays until its band expires.
            failed = true
        }
        scheduleRefix()
        onChange?()
    }

    /// While visible, the next fix at `observedAt + maxAge − 45 s` (never
    /// sooner than the timeout, so fixes that arrive old can't loop).
    private func scheduleRefix() {
        refix?.cancel()
        refix = nil
        guard visible, enabled, !failed, let fix else { return }
        let due = fix.observedAt.addingTimeInterval(Double(TravelConstants.layer(mode).maxAgeSeconds - Self.refixLeadSeconds))
        let delay = max(due.timeIntervalSince(clock.now()), Double(Self.fixTimeout.components.seconds))
        refix = Task { [weak self] in
            try? await Task.sleep(for: .seconds(delay))
            guard !Task.isCancelled, let self else { return }
            self.refix = nil
            self.requestFix()
        }
    }

    /// When the next re-fix is due, for tests: nil when none waits.
    var refixScheduled: Bool { refix != nil }

    /// `⌈2 × accuracy⌉` over the mode's radius cap.
    static func rough(_ fix: HereFix, _ mode: TravelMode) -> Bool {
        (2 * fix.accuracyMeters).rounded(.up) > Double(TravelConstants.layer(mode).maxRadiusMeters)
    }

    private func forget() {
        attempt?.cancel()
        attempt = nil
        refix?.cancel()
        refix = nil
        provider?.cancel()
        pending = false
        failed = false
        fix = nil
        lookups = [:]
        held = nil
    }
}

extension HereController: CustomStringConvertible, CustomDebugStringConvertible, CustomReflectable {
    nonisolated public var description: String { "HereController(redacted)" }
    nonisolated public var debugDescription: String { description }
    nonisolated public var customMirror: Mirror { Mirror(self, children: [], displayStyle: .class) }
}

extension TravelMode {
    /// The commute window's way of getting there with this name.
    public var accessMode: AccessMode { self == .walk ? .walk : .drive }
}

extension Engine {
    /// `near` (travel-time.md "Near departure"): the typed answer's boat
    /// departs today and within the 90 min horizon. A from-here basis, and a
    /// new or raised hold, apply only then.
    public static func near(board: DepartureBoard, now: Date, plan: Plan) -> Bool {
        Context(board: board, now: now, plan: plan, here: Here(mode: .walk, status: .pending), style: .h24).near
    }
}

extension ClockState {
    /// This state with the main screen's in-memory location state (`here`):
    /// the answer, its next change and the rows. Only the iPhone and iPad
    /// app's main screen calls it. Every other surface (widgets, complications,
    /// the watch, the Mac menu bar, App Intents, Siri, Shortcuts, the Live
    /// Activity) plans from settings with typed minutes through `make`, which
    /// takes no `here`.
    public func located(_ here: Here?, now: Date, deviceTimeZone: String = TimeZone.current.identifier) -> Self {
        guard let here else { return self }
        var s = self
        s.here = here
        s.answer = Engine.answer(board: board, now: now, plan: plan, here: here, deviceTimeZone: deviceTimeZone, style: style)
        s.nextChange = Engine.nextTextChange(s.answer, now: now)
        return s
    }
}
