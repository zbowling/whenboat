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
    /// The controller, made on first use (the first recompute, once the
    /// settings are in): the switch as stored, and what it reports back.
    func makeLocation() -> HereController {
        let config = config
        let c = HereController(provider: Self.locationProvider(config), clock: config.clock, loadTable: { Self.loadTravelTable(config) })
        c.setEnabled(settings.estimateFromLocation)
        c.onChange = { [weak self] in self?.recompute() }
        // A lapsed Allow Once turns the switch off; it never prompts again by itself.
        c.onLapse = { [weak self] in self?.setEstimateFromLocation(false) }
        // Once per launch, here because this runs with the first recompute: the
        // same table's few driver defaults, for plans typed with location off.
        refreshDriverDefaults()
        return c
    }

    /// The main screen's state: the typed state from settings (Woodstock only
    /// its pair: none rather than another route, `only`), then the in-memory
    /// location state. Only this state takes `here`.
    func mainState() -> ClockState? {
        let shown = shownSettings
        location.setEnabled(shown.estimateFromLocation)
        return ClockState.make(settings: shown, store: store, now: now, routeOverride: transientRoute, only: config.fixedPair)
            .map { state in
                // A pair whose boats leave from other gates than the travel table
                // holds has no table (`Here.forPair`): the typed plan answers and,
                // near departure, the footnote reads `no estimate from here`.
                var applies = true
                if let a = store.terminal(state.from.id), let b = store.terminal(state.to.id) {
                    applies = BoardBuilder.locationApplies(.init(a), .init(b))
                }
                return state.located(Here.forPair(location.here(for: state, settings: shown, now: now), applies: applies), now: now)
            }
    }

    /// The main view (the iPhone or iPad scene, the Mac window) appeared or
    /// went away: advisories are polled, and fixes taken, only while it shows.
    func mainViewVisible(_ visible: Bool) {
        advisoryModel.setPolling(visible)
        if visible { location.show() } else { location.hide() }
    }

    /// Pull to refresh: a new fix when the switch is on, and the timetable.
    func pullToRefresh() async {
        location.refresh()
        await refresh()
    }

    /// `Estimate from my location`: turning it on is the only thing that can
    /// raise the OS's location prompt (When In Use); off forgets every fix,
    /// band and hold in memory (so does Reset, which turns it off).
    func setEstimateFromLocation(_ on: Bool) {
        settings.estimateFromLocation = on
        location.setEnabled(on)
        if on { Task { await location.turnedOn() } }
    }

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
    /// mode's synthetic one (`Demo travel times`), or the one bundled in
    /// `Resources/Travel` when it ships. None means no estimate, never an error.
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
        return TravelTable.bundled(in: .main)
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
    private func keepDriverDefaults(_ found: DriverDefaults?) {
        if settings.driverDefaults != found { settings.driverDefaults = found }
    }

    /// The table the driver defaults come from: the bundled one. Demo mode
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
        return config.demo ? nil : TravelTable.bundled(in: .main)
    }
}
