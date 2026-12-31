import Foundation
import WhenBoatKit

// From where you are (docs/domain/travel-time.md), iPhone and iPad only: the
// app model's side of `HereController`. The switch, the OS's answer, one-shot
// fixes while the main screen shows (on show, pull to refresh and before the
// band expires), and the engine's `here` for the main screen's state alone.
// The fix, bands and hold live in the controller's memory only: never stored,
// restored, logged or handed to widgets, the watch, the Mac menu bar, App
// Intents, Siri, Shortcuts or the Live Activity, which plan with typed minutes.
extension AppModel {
    /// `Getting there` shows, in Settings and as the main screen's mode row,
    /// exactly while an estimate can be made: the wish, the grant and Precise
    /// Location (docs/design/mode-picker.md "When it shows"). Never on the Mac
    /// or the watch, where location never runs.
    var choosesGettingThere: Bool { locationOn && location.permission == .granted(precise: true) }

    /// The controller, made on first use (the first recompute, once the
    /// settings are in): the switch as stored, and what it reports back.
    func makeLocation() -> HereController {
        let config = config
        let c = HereController(provider: Self.locationProvider(config), clock: config.clock, loadTable: { Self.loadTravelTable(config) })
        // The commute model: a fix whenever the switch is on, and each one finds the closest terminal.
        c.findsTerminal = true
        c.onlyBetween = config.fixedPair
        c.setEnabled(settings.useLocation && tripDevice.setup.askedAt != nil)
        // Before `onChange`: this may already report one.
        if c.available, !config.demo {
            c.exact.start(
                store: TripFiles.exactTimes(), now: { config.clock.now() },
                ask: { [weak self] in await self?.ask($0, still: $1) })
        }
        allowExactTimes(c)
        c.onChange = { [weak self] in
            self?.recompute()
            self?.locationChanged()
            self?.resolveFinding()
        }
        // A lapsed Allow Once: the app never asks again on its own. The wish
        // stays; the switch reads off (it needs the grant), and the picker's
        // `Closest to me` asks again when the rider taps it.
        c.onLapse = { [weak self] in
            self?.recompute()
            self?.locationChanged()
        }
        // Once per launch, here because this runs with the first recompute: the
        // same table's few driver defaults, for plans typed with location off.
        refreshDriverDefaults()
        return c
    }

    /// The main screen's state: the typed state from settings (Woodstock only
    /// its pair: none rather than another route, `only`), then the in-memory
    /// location state. Only this state takes `here`.
    func mainState() -> ClockState? { tripState() }

    /// The main view (the iPhone or iPad scene, the Mac window) appeared or
    /// went away: advisories are polled, and fixes taken, only while it shows.
    func mainViewVisible(_ visible: Bool) {
        advisoryModel.setPolling(visible)
        if visible { location.show() } else { location.hide() }
        // A first run taken up again waits as long as the first one did, from the moment it shows.
        if visible, setupStage == .finding { Task { await capFinding() } }
        tripVisible(visible)
        directionsVisible(visible)
        if visible { countWhatIsOn() }
    }

    /// Pull to refresh: a new fix when the switch is on, and the timetable.
    func pullToRefresh() async {
        location.refresh()
        await refresh()
    }

    /// `Estimate from my location`: turning it on is the only thing that can
    /// raise the OS's location prompt (When In Use); off forgets every fix,
    /// band and hold in memory (so does Reset, which turns it off).
    func setEstimateFromLocation(_ on: Bool) { setUseLocation(on) }

    /// `Want more exact times?` is on screen: unanswered, with location in use, once there was something to ask,
    /// and only while the answer starts from where the rider is.
    var asksExactTimes: Bool {
        offersExactTimes && location.exact.on == nil && location.exact.due && state.map { ends.startsHere($0.from.id) } != false
    }

    /// `More exact times` has a switch in Settings: with location in use, and never for a child, by the store's age.
    var offersExactTimes: Bool { choosesGettingThere && location.exact.allowed }

    /// Live data on a device with location, and not a child by the store's age.
    func allowExactTimes(_ c: HereController) { c.exact.allowed = c.available && !config.demo && asksAboutPins }

    /// Where fixes come from: the Debug-injected location, demo mode's demo
    /// location (demo mode never calls an OS location API), or CoreLocation on
    /// iPhone and iPad. None on the Mac, which never uses location.
    static func locationProvider(_ config: AppConfig) -> (any LocationProvider)? {
        #if os(iOS)
        if let spec = debugFixedLocation { return InjectedLocationProvider(spec, clock: config.clock) }
        if config.demo { return InjectedLocationProvider(DemoTravel.location(config.demoNetwork), clock: config.clock) }
        return CoreLocationProvider(clock: config.clock)
        #else
        return nil
        #endif
    }

    /// Debug only: `-WBFixedLocation <latE6>,<lonE6>,<accuracy>` (or `denied`,
    /// `approximate`) injects a `Demo location` in place of the OS's and, in
    /// demo mode, turns `Estimate from my location` on (screenshots); nil
    /// otherwise. App only: the widget extension never reads it.
    static var debugFixedLocation: InjectedLocationProvider.Spec? {
        #if DEBUG
        UserDefaults.standard.string(forKey: "WBFixedLocation").flatMap(InjectedLocationProvider.Spec.parse)
        #else
        nil
        #endif
    }

    /// The travel table for estimates, read once and only when the switch is on
    /// (its few driver defaults are copied apart, `refreshDriverDefaults`): demo
    /// mode's synthetic one (`Demo travel times`), or the region pack's. None means no estimate, never an error.
    static func loadTravelTable(_ config: AppConfig) -> TravelTable? {
        if config.demo { return DemoTravel.table(config.demoNetwork) }
        #if DEBUG
        // `-WBTravelTable <folder>`: an acceptance run on a freshly built table before it ships.
        if let dir = UserDefaults.standard.string(forKey: "WBTravelTable") {
            let folder = URL(fileURLWithPath: dir, isDirectory: true)
            return TravelTable.load(
                deflate: folder.appendingPathComponent("sfbay-travel.deflate"), sidecar: folder.appendingPathComponent("sfbay-travel.json"))
        }
        #endif
        return content?.travel()
    }

    // MARK: Finding the terminal on a first run (commute-model.md "What each answer does")

    /// What the trip starts from: the located terminal, or on a first run
    /// (no trip remembered, picked or set up) the terminal the first fix
    /// named, until a confirming fix decides (commute-model.md "What each
    /// answer does"). It is kept once taken, so a trip on screen never falls
    /// back to the region's default pair.
    /// Flow: docs/flows/trip.md#start-from-the-located-terminal
    var tripLocated: Located? {
        guard locationOn else { return nil }
        if let located = location.located {
            firstRunLocated = nil
            return located
        }
        return tripDevice.trips.isEmpty && settings.seed == nil ? firstRunLocated : nil
    }

    /// `Use my location`: the only thing in setup that can raise the OS prompt.
    /// A trip already known shows at once, whatever the answer, and the
    /// location updates it when it lands (commute-model.md "A trip already known").
    /// Flow: docs/flows/trip.md#start-from-the-located-terminal
    func setupUseLocation() {
        tripDevice.setup.askedAt = config.clock.now()
        saveDevice()
        setupStage = tripDevice.knowsTrip(seed: settings.seed) ? .none : .finding
        settings.useLocation = true
        location.setEnabled(true)
        recompute()
        Task {
            await location.turnedOn()
            location.show()
            resolveFinding()
            // `Couldn't find you just now` when the attempt itself ends with nothing (`findOutcome`, through
            // resolveFinding), never on a timer that can beat a fix still on its way; 55 s caps the whole wait.
            await capFinding()
        }
    }

    private func capFinding() async {
        try? await Task.sleep(for: .seconds(FindingWait.maxSeconds))
        if setupStage == .finding { finishFinding(.noFix) }
    }

    /// `Pick a terminal myself` while `Finding your terminal…` shows: the
    /// list, with location left on for the next visit.
    func setupStopFinding() {
        guard setupStage == .finding else { return }
        setupStage = tripDevice.knowsTrip(seed: settings.seed) || config.fixedPair != nil ? .none : .fallback(nil)
        recompute()
    }

    // MARK: Driver defaults (travel-time.md "Driver defaults")

    /// Copies the table's driver defaults (each terminal's usual parking and
    /// its boarding-line windows) into the settings, where the widgets, the
    /// watch, App Intents and the heads-up read them. Once per launch
    /// (`makeLocation`), off the main thread, and whether or not `Estimate
    /// from my location` is on: these are terminal facts from a bundled file,
    /// and a typed drive needs them with location off. Nothing here uses
    /// location. Woodstock keeps none (its minutes are the rider's own time
    /// to the dock).
    func refreshDriverDefaults() {
        #if !WOODSTOCK
        let config = config
        Task.detached(priority: .utility) { [weak self] in
            let found = DriverDefaults(table: Self.driverDefaultsTable(config))
            await self?.keepDriverDefaults(found)
        }
        #endif
    }

    /// Reset puts every choice back; these aren't choices, so they stay.
    func keepingDriverDefaults(_ fresh: UserSettings) -> UserSettings {
        var s = fresh
        s.driverDefaults = settings.driverDefaults
        return s
    }

    /// A table that went away, or lost a terminal's line, takes its numbers with it.
    /// A new table also drops the trips' old estimates, once (`TripDevice.keepEstimates`).
    private func keepDriverDefaults(_ found: DriverDefaults?) {
        if settings.driverDefaults != found { settings.driverDefaults = found }
        if let version = found?.tableVersion, tripDevice.keepEstimates(fromTable: version) { saveDevice() }
    }

    /// The table the driver defaults come from: the region pack's. Demo mode
    /// keeps none (its travel table is a made-up field), except a Debug
    /// acceptance run's `-WBTravelTable <folder>`.
    nonisolated static func driverDefaultsTable(_ config: AppConfig) -> TravelTable? {
        #if DEBUG
        if let dir = UserDefaults.standard.string(forKey: "WBTravelTable") {
            let folder = URL(fileURLWithPath: dir, isDirectory: true)
            return TravelTable.load(
                deflate: folder.appendingPathComponent("sfbay-travel.deflate"), sidecar: folder.appendingPathComponent("sfbay-travel.json"))
        }
        #endif
        return config.demo ? nil : content?.travel()
    }
}
