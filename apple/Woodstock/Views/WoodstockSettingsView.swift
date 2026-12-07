import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// Woodstock's settings (docs/design/woodstock.md, "Settings"): your timing
/// per dock, from where you are (docs/domain/travel-time.md), leave alerts,
/// display (Wave motion alone), privacy, about, reset. A plain grouped form
/// with `ink` as the tint. No commutes or Mac sections; the 24-hour clock
/// follows the system.
struct WoodstockSettingsView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @Environment(\.terminalLabels) private var labels
    @Environment(\.scenePhase) private var phase
    @State private var confirmReset = false
    /// The OS's notification permission is denied. It changes only in iOS
    /// Settings (this sheet's own `Turn on notifications` goes there), so it
    /// is read again each time the app comes back, with the sheet still open.
    @State private var notificationsOff = false

    private let pair = Woodstock.pair

    var body: some View {
        @Bindable var model = model
        NavigationStack {
            Form {
                Section("Your timing") {
                    ForEach([pair.a, pair.b], id: \.self) { dock in
                        Stepper(
                            "Time to \(labels[dock] ?? dock): \(pair.minutes(to: dock, in: model.settings)) min", value: minutes(to: dock),
                            in: 0...180)
                    }
                    Stepper("Margin: \(model.settings.browseMarginMinutes) min", value: $model.settings.browseMarginMinutes, in: 0...60)
                }
                HereSettingsSection(companion: true, terminal: model.state?.from.id ?? model.settings.browseRoute.from)
                Section("Leave alerts") {
                    Picker("Sound", selection: $model.settings.reminderSound) {
                        Text("Boat horn").tag(ReminderSound.horn)
                        Text("Quiet").tag(ReminderSound.quiet)
                    }
                    Button("Preview boat horn") { HornPreview.shared.play() }
                    if notificationsOff {
                        // The same words as the reconcile notice on the main screen.
                        VStack(alignment: .leading, spacing: 4) {
                            Text("Notifications are off for \(model.config.appName), so your leave alerts can't sound.")
                            Button("Turn on notifications") { Task { await model.turnOnNotifications() } }
                        }
                    }
                    ForEach(model.armedReminders) { r in
                        HStack {
                            Image(systemName: "bell.fill").foregroundStyle(WB.accent).accessibilityHidden(true)
                            Text(
                                "\(r.from.label(labels, short: true)) → \(r.to.label(labels, short: true)), \(WBTime.full(r.scheduledDeparture, r.timeZone, model.settings.clockStyle)) ferry · alert \(WBTime.full(r.fireAt, r.timeZone, model.settings.clockStyle))"
                            )
                            .font(.wbNote)
                        }
                        .swipeActions { Button("Remove", role: .destructive) { model.removeReminder(key: r.key) } }
                    }
                }
                Section {
                    WaveMotionToggle()
                } header: {
                    Text("Display")
                } footer: {
                    WaveMotionToggle.footer
                }
                Section {
                    // Route counts are off in v1 (`Telemetry.available`); a later build may offer them, opt-in.
                    if Telemetry.available {
                        Toggle("Share anonymous route counts", isOn: $model.settings.shareRouteCounts)
                    }
                    Link("Privacy policy", destination: model.config.site("privacy"))
                } header: {
                    Text("Privacy")
                } footer: {
                    if Telemetry.available {
                        Text(
                            "Off unless you turn it on. Once a day per route: which two terminals, the app version and platform. Our server adds an approximate area from the network address and doesn't store the address. No account, no ID, no precise location."
                        ).font(.wbZone)
                    }
                }
                Section("About") {
                    LabeledContent("\(Woodstock.name) \(Woodstock.byline)", value: model.config.appVersion)
                    // The timetable's attribution (the data's wording), then directly the disclaimer.
                    Text(([attribution] + ["Not affiliated with San Francisco Bay Ferry."]).compactMap { $0 }.joined(separator: " "))
                        .font(.wbZone).foregroundStyle(WB.ink2)
                    Link("Terms", destination: model.config.site("terms"))
                    Link("Licenses & data sources", destination: model.config.site("licenses"))
                    Link("Support", destination: model.config.site("support"))
                }
                Section {
                    Button("Reset \(model.config.appName)", role: .destructive) { confirmReset = true }
                } footer: {
                    Text(
                        "Removes reminders, your timing, the remembered direction, preferences and the downloaded timetable from this device; the timetable that comes with \(model.config.appName) is put back."
                    ).font(.wbZone)
                }
            }
            .formStyle(.grouped)
            .font(.wbBody)
            .tint(WB.accent)
            .navigationTitle("Settings")
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
            .confirmationDialog("Reset everything on this device?", isPresented: $confirmReset) {
                Button("Reset", role: .destructive) { model.resetEverything() }
            }
            .task(id: phase) {
                guard phase == .active else { return }
                notificationsOff = await model.scheduler.authorizationStatus() == .denied
            }
        }
    }

    /// `Timetable data from San Francisco Bay Ferry.` (the manifest's operator
    /// attribution); the demo timetable says it is synthetic.
    private var attribution: String? {
        guard let m = model.store.manifest else { return nil }
        // Only the operators that run the shuttle's docks: another operator's
        // data in the same region is not Woodstock's to credit.
        let docks = (model.store.terminals?.terminals ?? []).filter {
            [FixedPair.waterShuttle.a, FixedPair.waterShuttle.b].contains($0.id)
        }
        let served = Set(docks.flatMap { $0.operators ?? [$0.operator] })
        let credited = m.operators.filter { served.isEmpty || served.contains($0.id) }
        let words = credited.map(\.attribution).joined(separator: " ")
        return m.schedule.synthetic ? "Demo timetable (synthetic, not a real timetable)." : words
    }

    private func minutes(to dock: String) -> Binding<Int> {
        Binding(
            get: { pair.minutes(to: dock, in: model.settings) },
            set: { model.settings = pair.setting(minutes: $0, to: dock, in: model.settings) })
    }
}
