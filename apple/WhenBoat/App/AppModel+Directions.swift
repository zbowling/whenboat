import SwiftUI
import WhenBoatKit
import WhenBoatUI

// Directions to the terminal (docs/design/directions.md): the main screen's
// button for the FROM terminal of the trip on screen (iPhone, iPad, the Mac
// window; Woodstock's iPhone and iPad), never a glance surface. The point is
// the travel table's access point for the way the rider gets there, read
// once off the main thread (the Mac reads the table it carries for this
// alone); a terminal the table lacks gets no button. iPhone and iPad open the
// one map app there is or the saved one, else ask `Open directions in`; the
// Mac opens Apple Maps. Nothing is sent to WhenBoat and the rider's position
// is never passed on.
extension AppModel {
    /// The tap's flow: Settings' `directionsApp` is the remembered pick.
    func makeDirections() -> DirectionsFlow {
        #if os(iOS)
        let asks = true
        #else
        let asks = false
        #endif
        return DirectionsFlow(
            asks: asks,
            probe: { Self.debugMapApps ?? MapAppAvailability.installed() },
            saved: { [weak self] in self?.settings.directionsApp },
            save: { [weak self] in self?.settings.directionsApp = $0.rawValue },
            open: { [weak self] in self?.openDirections($0) })
    }

    /// The main view showed: the table's points are read (once), and the installed apps again.
    func directionsVisible(_ visible: Bool) {
        guard visible else { return }
        directions.refresh()
        let config = config
        directions.loadLayers { Self.directionsTable(config).map(Directions.layers) ?? [:] }
    }

    /// The table the points come from: demo mode's synthetic one, a Debug
    /// acceptance run's `-WBTravelTable <folder>`, or the region pack's.
    nonisolated static func directionsTable(_ config: AppConfig) -> TravelTable? {
        if config.demo { return DemoTravel.table(config.demoNetwork) }
        return driverDefaultsTable(config)
    }

    /// The way of getting to `from` as the mode row shows it (`shownGettingThere`):
    /// `Custom time` where the rider reaches it their own way, else its
    /// own choice, else the default. Directions open the map app in this way.
    func shownGettingThere(from: String) -> GettingThere {
        if settings.terminals[from]?.ownTime == true { return .other }
        return settings.gettingThere(from: from)
    }

    /// The button for `state`'s FROM terminal, or nil: the table has no point for it (or isn't read yet), or a
    /// fresh fix gave no estimate in the rider's way (`ClockState.hidesDirections`).
    func directionsControl(_ state: ClockState) -> DirectionsControl? {
        var way = shownGettingThere(from: state.from.id).rawValue
        // From a saved place, the way chosen for it.
        if case .place(_, let mode, _)? = panelPick.ends?.from { way = mode.rawValue }
        guard
            !state.hidesDirections(gettingThere: way),
            let target = DirectionsTarget(
                terminalId: state.from.id, name: state.from.name, gettingThere: way, layers: directions.layers)
        else { return nil }
        let flow = directions
        let words = flow.words(target, lang: lang)
        let choices = (flow.asking ?? []).map {
            DirectionsControl.Choice(id: $0, name: Directions.appName($0, lang: lang) ?? $0.rawValue)
        }
        return DirectionsControl(
            label: words.label, hint: words.hint, sheetTitle: L10n.tr(lang, "directions.sheetTitle"), choices: choices,
            tap: { flow.tap(target) }, pick: { flow.pick($0) }, dismiss: { flow.dismiss() })
    }

    /// Opens the link, or (Debug, `-WBMapApps`) only notes it for the UI tests, which never open a real app.
    private func openDirections(_ link: DirectionsLink) {
        used(.directions)
        #if DEBUG
        if Self.debugMapApps != nil {
            let words = [link.app.rawValue, link.mode?.rawValue, link.url ?? link.coordinate].compactMap { $0 }
            directionsOpened = (directionsOpened.count + 1, words.joined(separator: " "))
            return
        }
        #endif
        DirectionsOpener.open(link)
    }

    /// Debug only: `-WBMapApps none|googleMaps|waze|googleMaps,waze` stands in
    /// for the installed map apps, and a tap notes its link instead of opening it.
    static var debugMapApps: InstalledMapApps? {
        #if DEBUG
        UserDefaults.standard.string(forKey: "WBMapApps").flatMap(InstalledMapApps.parse)
        #else
        nil
        #endif
    }
}

/// Debug only, under `-WBMapApps`: how many links a directions tap would have
/// opened and the last one (`2: googleMaps walking https://…`), as one
/// invisible element the UI tests read (`directions-opened`). Nothing otherwise.
struct DirectionsOpenedMarker: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        #if DEBUG
        if AppModel.debugMapApps != nil {
            Color.clear
                .frame(width: 1, height: 1)
                .accessibilityElement()
                .accessibilityLabel("\(model.directionsOpened.count): \(model.directionsOpened.last)")
                .accessibilityIdentifier("directions-opened")
        }
        #endif
    }
}
