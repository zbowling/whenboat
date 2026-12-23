import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// Woodstock (decision 13a, docs/domain/live-activity.md "Woodstock: the next
/// shuttle"): `Show on Lock Screen` under the answer, for the next shuttle
/// with the answer's own minutes; the activity then follows each next
/// shuttle. UI labels; the activity's words are the engine's.
struct WoodstockLockScreenLink: View {
    @Environment(AppModel.self) private var model
    let state: ClockState
    let sailing: Sailing

    var body: some View {
        let key = model.lockScreenKey(sailing.id)
        if let key, model.lockScreenKeys.contains(key) {
            link(String(localized: "Remove from Lock Screen")) { model.removeFromLockScreen(key: key) }
        } else if let departure = WBTime.parse(sailing.scheduledDeparture), model.canShowOnLockScreen(departure: departure) {
            link(String(localized: "Show on Lock Screen")) {
                Task {
                    await model.showOnLockScreen(
                        sailingId: sailing.id, access: state.leavePlan.accessMinutes, margin: state.leavePlan.marginMinutes)
                }
            }
        }
    }

    private func link(_ title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Image(systemName: "lock.iphone").accessibilityHidden(true)
                Text(title).fixedSize(horizontal: false, vertical: true)
            }
        }
        .buttonStyle(WBLinkButtonStyle(font: .wbAction))
        .accessibilityLabel(title)
    }
}
