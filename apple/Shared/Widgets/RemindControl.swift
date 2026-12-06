#if os(iOS)
import AppIntents
import SwiftUI
import WidgetKit

/// Control Center, the Lock Screen and the Action button (iOS 18):
/// "Remind me for the next boat". The intent runs in the app's process, arms
/// the leave alert from local data and shows the Live Activity.
struct RemindNextBoatControl: ControlWidget {
    static let kind = "com.whenboat.app.remind-next-boat"

    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: Self.kind) {
            ControlWidgetButton(action: RemindMeToLeaveIntent()) {
                Label("Remind me for the next boat", systemImage: "bell")
            }
        }
        .displayName("Remind me for the next boat")
        .description("Sets a leave alert for the next boat you can catch, from the timetable on this device.")
    }
}
#endif
