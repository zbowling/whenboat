import Foundation
import WhenBoatKit

/// The boat the rider picked from the rows, which the answer panel shows in
/// place of the next one (docs/domain/leave-time.md "A picked sailing"). In
/// memory only. `AppModel.state` stays the next boat: the menu bar, widgets,
/// Live Activities and Siri never follow a pick.
struct BoatPick {
    /// Away this long, and the panel is back to the next boat.
    static let away: TimeInterval = 5 * 60

    var from: String
    var to: String
    var sailingId: String
}

/// What the answer panel shows while a boat is picked.
struct PanelPick {
    var boat: BoatPick?
    /// The state with the picked boat's answer; nil while there is no pick, or it can't be caught.
    var state: ClockState?
    /// Taps on rows whose boat the panel shows: each brings the panel into view.
    var taps = 0
    /// When the last surface showing the answer went away.
    var hiddenAt: Date?
}

extension AppModel {
    /// What the main screen shows: the picked boat's state, else the next boat's.
    var shown: ClockState? { panelPick.state ?? state }

    /// The answer panel's rail (the track continuum) for `s` at `now`: the
    /// mode row's slowest way, and the route's vehicle in its captions.
    func rail(_ s: ClockState) -> Rail {
        s.rail(now: now, slowestMinutes: railSlowest, noun: config.fixedPair == nil ? .ferry : .shuttle)
    }

    /// The panel shows `sailingId` of the trip on screen, or the next boat again (nil).
    func showBoat(_ sailingId: String?) {
        panelPick.boat = sailingId.flatMap { id in state.map { BoatPick(from: $0.from.id, to: $0.to.id, sailingId: id) } }
        recompute()
    }

    /// A tap on a row the panel can show. The boat already there stays, and is no pick of its own.
    func tapBoat(_ sailingId: String) {
        if shown?.isShowing(sailingId) != true { showBoat(sailingId) }
        panelPick.taps += 1
    }

    /// The pick's state over the next boat's (`next`). The pick ends with its trip.
    func pickedState(over next: ClockState?) -> ClockState? {
        guard let pick = panelPick.boat, let next else { return nil }
        guard pick.from == next.from.id, pick.to == next.to.id else {
            panelPick.boat = nil
            return nil
        }
        return next.picking(pick.sailingId, now: now)
    }

    /// The first surface came back (`visible`) or the last one went away: a pick ends after `BoatPick.away`.
    func pickSeen(_ visible: Bool) {
        let at = config.clock.now()
        guard visible else { return panelPick.hiddenAt = at }
        if let hidden = panelPick.hiddenAt, at.timeIntervalSince(hidden) >= BoatPick.away, panelPick.boat != nil { showBoat(nil) }
        panelPick.hiddenAt = nil
    }

    /// Shows a pair (as the timetable names it now) without persisting
    /// anything (a reminder alternative): never a pick, never a look.
    func show(from: String, to: String) {
        let (from, to) = followedPair(from, to)
        if let s = state, s.from.id == from, s.to.id == to { return }
        transientRoute = .init(from: from, to: to)
        recompute()
    }
}
