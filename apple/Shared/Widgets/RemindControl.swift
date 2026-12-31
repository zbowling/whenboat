#if os(iOS) || os(macOS)
import AppIntents
import SwiftUI
import WidgetKit

/// The `Remind me for the next boat` control (docs/surfaces.md "Control"), for
/// Control Center, the Lock Screen and the Action button (iOS 18), and
/// Control Center on the Mac (macOS 26). The intent runs in the app's process
/// (iOS: `LiveActivityIntent`; the Mac: it opens the menu-bar app), arms the
/// leave alert from local data and, on iOS, shows the Live Activity.
@available(iOS 18.0, macOS 26.0, *)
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
