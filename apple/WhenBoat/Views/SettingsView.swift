import SwiftUI
import WhenBoatKit
import WhenBoatUI

struct SettingsView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var confirmReset = false

    var body: some View {
        @Bindable var model = model
        NavigationStack {
            Form {
                Section("Commutes") {
                    // Each commute's terminals as the timetable names them now (a rename).
                    ForEach(model.followedSettings.commutes) { c in
                        NavigationLink {
                            CommuteSetupView(editing: c)
                        } label: {
                            HStack {
                                VStack(alignment: .leading) {
                                    Text(c.name)
                                    Text(terminalName(c.home) + " ⇄ " + terminalName(c.work)).font(.wbZone).foregroundStyle(WB.ink2)
                                }
                                Spacer()
                                if c.id == model.settings.defaultCommute?.id { Text("Default").font(.wbZone).foregroundStyle(WB.ink2) }
                            }
                        }
                        .swipeActions {
                            Button("Delete", role: .destructive) { model.settings.commutes.removeAll { $0.id == c.id } }
                            Button("Make default") { model.settings.defaultCommuteId = c.id }
                        }
                    }
                    NavigationLink("Set up my commute") { CommuteSetupView() }
                }
                Section {
                    Stepper(
                        "Travel to the terminal: \(model.settings.browseAccessMinutes) min", value: $model.settings.browseAccessMinutes,
                        in: 0...180)
                    Stepper(
                        "Boarding margin: \(model.settings.browseMarginMinutes) min", value: $model.settings.browseMarginMinutes, in: 0...60
                    )
                } header: {
                    Text("Browsing other routes")
                } footer: {
                    Text("Used for routes you pick yourself. Your commute keeps its own minutes for each direction.").font(.wbZone)
                }
                #if os(iOS)
                // From where you are: iPhone and iPad only (never the Mac).
                HereSettingsSection(terminal: model.settings.browseRoute.from)
                #endif
                Section {
                    Picker("Default sound", selection: $model.settings.reminderSound) {
                        Text("Boat horn").tag(ReminderSound.horn)
                        Text("Quiet").tag(ReminderSound.quiet)
                    }
                    Button("Preview boat horn", action: playHorn)
                    Toggle(
                        "Quiet heads-up before routine commutes",
                        isOn: Binding(get: { model.settings.routineHeadsUp }, set: { model.setRoutineHeadsUp($0) }))
                    if !model.armedReminders.isEmpty {
                        ForEach(model.armedReminders) { r in
                            HStack {
                                Image(systemName: "bell.fill").foregroundStyle(WB.blue)
                                Text(
                                    "\(r.from.shortName) → \(r.to.shortName), \(WBTime.full(r.scheduledDeparture, r.timeZone, model.settings.clockStyle)) ferry · alert \(WBTime.full(r.fireAt, r.timeZone, model.settings.clockStyle))"
                                )
                                .font(.wbNote)
                            }
                            .swipeActions { Button("Remove", role: .destructive) { model.removeReminder(key: r.key) } }
                        }
                    }
                } header: {
                    Text("Leave alerts")
                } footer: {
                    Text(
                        "The heads-up is one silent notification per commute window on your commute days, 10 minutes before you'd leave for the first boat. It's skipped when you've set a leave alert for that boat."
                    ).font(.wbZone)
                }
                Section {
                    Picker("Clock", selection: $model.settings.clock) {
                        Text("Follow system").tag(UserSettings.ClockPreference.system)
                        Text("12-hour").tag(UserSettings.ClockPreference.h12)
                        Text("24-hour").tag(UserSettings.ClockPreference.h24)
                    }
                    WaveMotionToggle()
                } header: {
                    Text("Display")
                } footer: {
                    WaveMotionToggle.footer
                }
                #if os(macOS)
                Section {
                    Toggle("Show in Dock", isOn: $model.settings.showInDock)
                    Toggle("Show in menu bar", isOn: $model.settings.showInMenuBar)
                        .disabled(!model.settings.showInDock)
                } header: {
                    Text("Menu bar")
                } footer: {
                    if !model.settings.showInDock {
                        Text("WhenBoat lives in the menu bar. Turn on Show in Dock to use it as a regular windowed app.").font(.wbZone)
                    }
                }
                #endif
                Section {
                    // Route counts are off in v1 (`Telemetry.available`); a later build may offer them, opt-in.
                    if Telemetry.available {
                        Toggle("Share anonymous route counts", isOn: $model.settings.shareRouteCounts)
                    }
                    NavigationLink("What stays on this device") { PrivacySummaryView() }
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
                    Link("Terms", destination: model.config.site("terms"))
                    Link("Licenses & data sources", destination: model.config.site("licenses"))
                    Link("Support", destination: model.config.site("support"))
                    if let m = model.store.manifest {
                        // With several operators, each one's own last date in the engine's
                        // words (one can run out before another); the joined source name isn't shown.
                        let ranges = Labels.operatorRanges(operators: m.schedule.operators, synthetic: m.schedule.synthetic)
                        if ranges.isEmpty {
                            LabeledContent("Timetable", value: m.schedule.synthetic ? "Demo (synthetic)" : m.schedule.source.name)
                            if let c = m.schedule.coverage {
                                LabeledContent("Verified through", value: WBTime.absoluteDate(WBTime.addDays(c.end, -1)))
                            }
                        } else {
                            ForEach(ranges, id: \.self) { Text($0) }
                        }
                        LabeledContent("Version", value: m.schedule.version)
                        ForEach(m.operators, id: \.id) { op in Text(op.attribution).font(.wbZone).foregroundStyle(WB.ink2) }
                    }
                    Text(
                        "WhenBoat is independent and not affiliated with or endorsed by any ferry operator. Always check official notices."
                    )
                    .font(.wbZone).foregroundStyle(WB.ink2)
                }
                Section {
                    Button("Reset WhenBoat", role: .destructive) { confirmReset = true }
                } footer: {
                    Text(
                        "Removes commutes, reminders, stopwatch samples, preferences and the downloaded timetable from this device; the timetable that comes with WhenBoat is put back."
                    ).font(.wbZone)
                }
            }
            .formStyle(.grouped)
            .font(.wbBody)
            .tint(WB.blue)
            .navigationTitle("Settings")
            .toolbar {
                #if os(iOS)
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
                #endif
            }
            .confirmationDialog("Reset everything on this device?", isPresented: $confirmReset) {
                Button("Reset", role: .destructive) { model.resetEverything() }
            }
        }
    }

    private func terminalName(_ id: String) -> String { model.store.terminal(id)?.shortName ?? id }

    /// User-triggered only. Respects the Ring/Silent switch on iPhone; the
    /// audio session work runs off the main thread (see `HornPreview`).
    private func playHorn() { HornPreview.shared.play() }
}

/// The accessible in-app summary of the privacy policy.
struct PrivacySummaryView: View {
    @Environment(AppModel.self) private var model
    var body: some View {
        Form {
            Section("On this device only") {
                Text(
                    "Your commutes, travel times, stopwatch samples, reminders and preferences. They're included in your device backup; the downloaded timetable isn't."
                )
            }
            Section("Sent to the WhenBoat service") {
                Text(
                    Telemetry.available
                        ? "Requests for the public timetable (no personal data in them). If you turn it on, one anonymous count per route per day."
                        : "Requests for the public timetable (no personal data in them).")
            }
            Section("Never") {
                Text(
                    "No account, no advertising, no third-party analytics, no tracking across apps. WhenBoat never sends or saves your location."
                )
            }
            Section { Link("Read the full privacy policy", destination: model.config.site("privacy")) }
        }
        .formStyle(.grouped)
        .font(.wbBody)
        .tint(WB.blue)
        .navigationTitle("Privacy summary")
    }
}
