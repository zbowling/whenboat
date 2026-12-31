import Foundation
import WhenBoatKit

// The parking line under the answer (docs/flows/parking.md): WhenBoat's main
// screen only. `parking.saved` and `parking.listed` are the document, when it
// was last confirmed, and whether the manifest still lists parking.

extension AppModel {
    func makeParking() -> ParkingModel {
        let model = ParkingModel(store: store, clock: config.clock) { [sync] link, etag in await sync.document(link, etag: etag) }
        model.onChange = { [weak self] in self?.recompute() }
        return model
    }

    /// The answer or the full timetable is on the main screen: not under
    /// Settings, the first run's setup, or a picker, a reminder or the notices.
    var mainShowsRows: Bool {
        visibleSurfaces.contains(Self.sceneSurface) && mainTab == .next && setupStage == .none
            && (presentedSheet == nil || presentedSheet == .timetable)
    }

    /// Asks for the document while the main screen shows rows and the manifest
    /// lists it, whether or not the rider drives, and makes the line for the
    /// boat on the panel. Never in Woodstock, and no request in demo mode.
    func followParking() {
        guard config.fixedPair == nil else { return }
        let link = parkingLink
        parking.update(state: shown, settings: lotSettings(shown?.from.id), listed: link != nil, now: now)
        parking.ask(from: mainShowsRows && !config.demo ? link : nil)
        followBusy()
    }

    /// Where the manifest lists parking, unless it is switched off.
    var parkingLink: String? { AppContent.settings.parking ? store.manifest?.links.parking : nil }

    /// How full the lot usually is for each of one day's boats on the full timetable, or nil.
    func lot(_ rows: [SailingRowData], _ s: ClockState) -> ParkingRows? {
        guard config.fixedPair == nil, parking.listed, let saved = parking.saved else { return nil }
        return Parking.timetable(rows, s, settings: lotSettings(s.from.id), saved: saved, now: now)
    }

    /// The timetable lists the trip on the main screen, so its bars and the line go by one way of getting there.
    private func lotSettings(_ terminal: String?) -> UserSettings {
        Parking.settings(settings, from: panelPick.ends?.from, terminal: terminal)
    }
}
