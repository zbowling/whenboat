import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// Nothing cached and the bundled timetable couldn't be installed: say so in
/// the panel (no wave), with the honest error and a way to try again
/// (docs/platforms/apple.md).
struct EmptyClock: View {
    @Environment(AppModel.self) private var model
    @ScaledMetric(relativeTo: .largeTitle) private var headline: CGFloat = WBType.headline

    var body: some View {
        SkyPanel(showsWave: false) {
            VStack(alignment: .leading, spacing: 10) {
                Text(String(localized: "Getting the timetable…"), innerTracking: -0.8)
                    .font(.wbHeadline(min(headline, WBType.headlineCap)))
                    .foregroundStyle(WB.ink)
                    .fixedSize(horizontal: false, vertical: true)
                if let n = model.notice, !model.syncing {
                    Text(n).font(.wbNext).foregroundStyle(WB.ink2).fixedSize(horizontal: false, vertical: true)
                    Button("Try again") { Task { await model.refresh() } }
                        .buttonStyle(WBLinkButtonStyle())
                }
            }
        }
    }
}
