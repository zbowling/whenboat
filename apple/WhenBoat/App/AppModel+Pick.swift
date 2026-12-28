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
    /// The state with the picked boat's answer; nil while there is no pick, or its boat has left or can't be reached.
    var state: ClockState?
    /// The main screen with both ends of the trip (`AppModel+Ends.swift`); always nil in Woodstock.
    var ends: MainEnds?
    /// Sounded leave alerts whose boat the rider left for the next one: the panel no longer holds it.
    var released: Set<String> = []
    /// Taps on rows whose boat the panel shows: each brings the panel into view.
    var taps = 0
    /// When the last surface showing the answer went away.
    var hiddenAt: Date?

    var shown: ClockState? { ends?.state ?? state }
}

extension AppModel {
    /// What the main screen shows: both ends of the trip, the picked boat's state, else the next boat's.
    var shown: ClockState? { panelPick.shown ?? state }

    /// What the menu-bar popover shows: the picked boat's state, else the next boat's, never the ends.
    var glance: ClockState? { panelPick.state ?? state }

    /// The answer panel's rail (the track continuum) for `s` at `now`: the
    /// mode row's slowest way, and the route's vehicle in its captions.
    func rail(_ s: ClockState) -> Rail {
        var slowest = railSlowest
        if let from = panelPick.ends?.from, !from.countsFromHere {
            // The mode row's ways are the place's, not the fix's.
            slowest = nil
            if case .place(let place, _, let minutes) = from {
                let most = TripEnds.slowest(
                    from: place, inUse: minutes, terminal: s.from.id, table: placesTable(at: s.from.id), pace: settings.pace)
                slowest = most.map { $0 + s.leavePlan.marginMinutes }
            }
        }
        return s.rail(now: now, slowestMinutes: slowest, noun: config.fixedPair == nil ? .ferry : .shuttle)
    }

    /// The panel shows `sailingId` of the trip on screen, or the next boat again (nil).
    func showBoat(_ sailingId: String?) {
        if sailingId == nil { panelPick.released.formUnion(armedReminders.filter { $0.fireAt <= now }.map(\.key)) }
        panelPick.boat = sailingId.flatMap { id in state.map { BoatPick(from: $0.from.id, to: $0.to.id, sailingId: id) } }
        recompute()
    }

    /// A tap on a row the panel can show. The boat already there stays, and is no pick of its own.
    func tapBoat(_ sailingId: String, inPopover: Bool = false) {
        if (inPopover ? glance : shown)?.isShowing(sailingId) != true { showBoat(sailingId) }
        panelPick.taps += 1
    }

    /// The boat of a leave alert that has sounded stays in the panel past its
    /// leave time, until it leaves or the rider goes back to the next boat.
    /// Flow: docs/flows/answer.md#the-boat-of-a-leave-alert
    private func heldBoat(_ next: ClockState) -> String? {
        armedReminders
            .filter { $0.fireAt <= now && $0.from.id == next.from.id && $0.to.id == next.to.id && !panelPick.released.contains($0.key) }
            .max { $0.fireAt < $1.fireAt }?.sailingId
    }

    /// The boat the panel holds over the next one, if any.
    func pickedBoat(over next: ClockState) -> String? { panelPick.boat?.sailingId ?? heldBoat(next) }

    /// The rider opened this boat's leave alert: the panel holds it again.
    func holdBoat(_ sailingId: String) {
        let sounded = armedReminders.filter { $0.sailingId == sailingId && $0.fireAt <= now }
        guard !sounded.isEmpty else { return }
        panelPick.released.subtract(sounded.map(\.key))
        panelPick.boat = nil
        recompute()
    }

    /// The pick's state over the next boat's (`next`). The pick ends with its trip.
    func pickedState(over next: ClockState?) -> ClockState? {
        guard let next else { return nil }
        guard let pick = panelPick.boat else { return heldBoat(next).flatMap { next.picking($0, now: now) } }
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
        if let hidden = panelPick.hiddenAt, at.timeIntervalSince(hidden) >= BoatPick.away, panelPick.boat != nil {
            panelPick.boat = nil
            recompute()
        }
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
