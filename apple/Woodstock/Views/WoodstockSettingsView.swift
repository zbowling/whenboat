import AppIntents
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
    /// The Siri tip until the rider closes it, then never again (this device only).
    @AppStorage("siriTipShown") private var siriTip = true

    private let pair = Woodstock.pair

    var body: some View {
        @Bindable var model = model
        NavigationStack {
            Form {
                TimingSettingsSection(companion: true)
                Section {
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
                            // The engine's line (`reminder.line`), so each time carries its own article.
                            Text(
                                ReminderPlanner.line(
                                    from: r.from.label(labels, short: true), to: r.to.label(labels, short: true),
                                    departure: r.scheduledDeparture, fireAt: r.fireAt, timeZone: r.timeZone,
                                    style: model.settings.clockStyle, lang: model.lang)
                            )
                            .font(.wbNote)
                        }
                        .swipeActions { Button("Remove", role: .destructive) { model.removeReminder(key: r.key) } }
                    }
                } header: {
                    Text("Leave alerts").wbFormNote()
                }
                if siriTip {
                    // How riders find "When's the next shuttle in Woodstock?" (HIG, App Shortcuts: tips).
                    Section { SiriTipView(intent: NextShuttleIntent(), isVisible: $siriTip) }
                }
                Section {
                    WaveMotionToggle()
                } header: {
                    Text("Display").wbFormNote()
                } footer: {
                    WaveMotionToggle.footer
                }
                LanguageSection()
                Section {
                    // Route counts are off in v1 (`Telemetry.available`); a later build may offer them, opt-in.
                    if Telemetry.available {
                        Toggle("Share anonymous route counts", isOn: $model.settings.shareRouteCounts)
                    }
                    Link("Privacy policy", destination: model.config.site("privacy"))
                } header: {
                    Text("Privacy").wbFormNote()
                } footer: {
                    if Telemetry.available {
                        Text(
                            "Off unless you turn it on. Once a day per route: which two terminals, the app version and platform. Our server adds an approximate area from the network address and doesn't store the address. No account, no ID, no precise location."
                        ).font(.wbZone).wbFormNote()
                    }
                }
                Section {
                    WBValueRow("\(Woodstock.name) \(Woodstock.byline)", value: model.config.appVersion)
                    // The timetable's attribution (the data's wording), then directly the disclaimer.
                    Text(
                        [attribution, String(localized: "Not affiliated with San Francisco Bay Ferry.")].compactMap { $0 }
                            .joined(separator: " ")
                    )
                    .font(.wbZone).foregroundStyle(WB.ink2)
                    Link("Terms", destination: model.config.site("terms"))
                    Link("Licenses & data sources", destination: model.config.site("licenses"))
                    Link("Support", destination: model.config.site("support"))
                } header: {
                    Text("About").wbFormNote()
                }
                Section {
                    // In the tint, not the system red (3.57:1 on a light row, A11Y-IOS-04); the confirmation is the guard.
                    Button("Reset \(model.config.appName)") { confirmReset = true }
                } footer: {
                    Text(
                        "Removes reminders, your timing, the remembered direction, preferences and the downloaded timetable from this device; the timetable that comes with \(model.config.appName) is put back."
                    ).font(.wbZone).wbFormNote()
                }
            }
            .wbForm()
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
        return m.schedule.synthetic ? String(localized: "Demo timetable (synthetic, not a real timetable).") : words
    }
}
