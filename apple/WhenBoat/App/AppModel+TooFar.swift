import Foundation
import WhenBoatKit

// The too-far flag (docs/domain/travel-time.md "The too-far flag"): when the
// main screen's answer is `Too far to walk from here`, the app saves one
// short value (terminal, way, time) where the widgets, the watch, the Live
// Activity and the intents read it, so they say the same for ten minutes.
// It never holds a position or a distance, and the app never reads it back
// for its own answer.

extension AppModel {
    /// Saves, refreshes or clears the flag after the main screen's answer for `state`.
    func syncTooFarFlag(_ state: ClockState, locationOn: Bool, now: Date) {
        guard !config.demo else { return }
        let far = state.answer.state == .tooFar ? state.plan.tooFar : nil
        let from = state.from.id
        let action = TooFarFlag.next(
            tooFarFlagNow, locationOn: locationOn, terminal: from, mode: far?.mode ?? TooFarFlag.way(settings: settings, from: from),
            tooFar: far != nil, now: now)
        switch action {
        case .keep:
            return
        case .clear:
            tooFarFlagStore.remove()
            savedTooFarFlag = nil
        case .write(let flag):
            tooFarFlagStore.save(flag)
            savedTooFarFlag = flag
        }
        reloadWidgets()
        #if os(iOS) && !WOODSTOCK
        WatchBridge.shared.push(tooFarFlag: savedTooFarFlag)
        #endif
        #if os(iOS)
        // A countdown for this terminal and way ends (or is left alone once the flag is cleared).
        Task { await reconcileLiveActivities() }
        #endif
    }

    /// The saved flag, read once and kept.
    var tooFarFlagNow: TooFarFlag? {
        if savedTooFarFlag == nil { savedTooFarFlag = tooFarFlagStore.load() }
        return savedTooFarFlag
    }
}
