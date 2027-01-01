// With location off, the mode row and On my way stay in view, greyed, and open
// the location sheet (docs/design/mode-picker.md "With location off"). A custom
// time still works.

import Foundation
import WhenBoatKit

#if os(iOS)
import UIKit
#endif

/// What the rider tapped to get to the location sheet: its reason is about that.
enum LocationReason: Hashable {
    case distance, onMyWay
}

/// The location sheet's `Set a custom time`: the mode row or `Leaving from` asks once the sheet has closed.
enum CustomTimeAsk {
    case none, afterSheet, now
}

extension AppModel {
    /// This device can use location and it's off: the switch, the grant, or
    /// Precise Location. False in demo mode, whose location is made up, unless
    /// a debug launch injects a refusal (`-WBFixedLocation denied`).
    var locationOff: Bool {
        location.available && !locationOn && (!config.demo || Self.debugFixedLocation != nil)
    }

    /// The location sheet's `Open Settings`: the app's page in the Settings
    /// app. The switch goes on too, so allowing location there is enough.
    /// Flow: docs/flows/time-to-terminal.md#invite-the-rider-to-turn-location-on
    func openLocationSettings() {
        #if os(iOS)
        if !settings.useLocation { setUseLocation(true) }
        if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
        #endif
    }

    /// Location went on or off (a grant in the Settings app, a lapsed Allow
    /// Once): the widgets and the watch follow at once, not at the next look.
    func locationChanged() {
        guard tripsStarted, let last = lastDecision, (last.locationOff ?? false) != locationOff else { return }
        writeDecision()
    }

    /// The mode row is on the main screen, with its own `Time to {FROM}` list: with location on or off, in WhenBoat
    /// once FROM has a time from here. A saved place has a row of its own.
    var showsModeRow: Bool {
        (choosesGettingThere || locationOff) && (config.fixedPair != nil || panelPick.ends?.from.countsFromHere == true)
    }

    /// A sheet over the main screen has closed.
    func sheetClosed() {
        // Beside the answer the timetable stays, without the mark (`openSailing`).
        if presentedSheet != .timetable { focusedSailingId = nil }
        guard customTimeAsk == .afterSheet else { return }
        // The mode row opens its list; with none, `Leaving from` opens on the minutes. Woodstock has no such sheet.
        customTimeAsk = showsModeRow || config.fixedPair == nil ? .now : .none
        if customTimeAsk == .now, !showsModeRow { presentedSheet = .leavingFrom }
    }
}
