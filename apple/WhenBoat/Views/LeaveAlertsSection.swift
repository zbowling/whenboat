import SwiftUI
import UserNotifications
import WhenBoatKit
import WhenBoatUI

/// `Leave alerts` in Settings, with the sound, what keeps an alert from
/// sounding, and the alerts still to come. WhenBoat and Woodstock share it.
/// Rules: docs/design/components.md "Settings".
struct LeaveAlertsSection: View {
    @Environment(AppModel.self) private var model
    @Environment(\.scenePhase) private var phase
    let soundTitle: LocalizedStringKey
    /// Read again each time the app comes back: it changes only in the system's settings.
    @State private var notificationsOff = false

    var body: some View {
        @Bindable var model = model
        Section {
            Picker(soundTitle, selection: $model.settings.reminderSound) {
                Text("Boat horn").tag(ReminderSound.horn)
                Text("Quiet").tag(ReminderSound.quiet)
            }
            // User-triggered only. Respects the Ring/Silent switch on iPhone; the
            // audio session work runs off the main thread (see `HornPreview`).
            Button("Preview boat horn") { HornPreview.shared.play() }
            if notificationsOff {
                // The same words as the reconcile notice on the main screen.
                VStack(alignment: .leading, spacing: 4) {
                    Text("Notifications are off for \(model.config.appName), so your leave alerts can't sound.")
                    Button("Turn on notifications") { Task { await model.turnOnNotifications() } }
                }
            }
            ForEach(model.waitingReminders) { LeaveAlertRow(alert: $0) }
        } header: {
            Text("Leave alerts").wbFormNote()
        }
        .task(id: phase) { notificationsOff = await model.scheduler.authorizationStatus() == .denied }
    }
}
