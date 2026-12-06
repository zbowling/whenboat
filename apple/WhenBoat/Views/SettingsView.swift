import AVFoundation
import SwiftUI
import WhenBoatKit
import WhenBoatUI

struct SettingsView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var player: AVAudioPlayer?
    @State private var confirmReset = false

    var body: some View {
        @Bindable var model = model
        NavigationStack {
            Form {
                Section("Commutes") {
                    ForEach(model.settings.commutes) { c in
                        NavigationLink {
                            CommuteSetupView(editing: c)
                        } label: {
                            HStack {
                                VStack(alignment: .leading) {
                                    Text(c.name)
                                    Text(terminalName(c.home) + " ⇄ " + terminalName(c.work)).font(.footnote).foregroundStyle(.secondary)
                                }
                                Spacer()
                                if c.id == model.settings.defaultCommute?.id { Text("Default").font(.footnote).foregroundStyle(.secondary) }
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
                    Text("Used for routes you pick yourself. Your commute keeps its own minutes for each direction.")
                }
                Section {
                    Picker("Default sound", selection: $model.settings.reminderSound) {
                        Text("Boat horn").tag(ReminderSound.horn)
                        Text("Quiet").tag(ReminderSound.quiet)
                    }
                    Button("Preview boat horn", action: playHorn)
                    Toggle(
                        "Quiet heads-up before routine commutes",
                        isOn: Binding(get: { model.settings.routineHeadsUp }, set: { model.setRoutineHeadsUp($0) }))
                    if !model.scheduler.armed.isEmpty {
                        ForEach(model.scheduler.armed) { r in
                            HStack {
                                Image(systemName: "bell.fill").foregroundStyle(WB.accent)
                                Text(
                                    "\(r.from.shortName) → \(r.to.shortName), \(WBTime.full(r.scheduledDeparture, r.timeZone, model.settings.clockStyle)) ferry · alert \(WBTime.full(r.fireAt, r.timeZone, model.settings.clockStyle))"
                                )
                                .font(.footnote)
                            }
                            .swipeActions { Button("Remove", role: .destructive) { model.removeReminder(key: r.key) } }
                        }
                    }
                } header: {
                    Text("Leave alerts")
                } footer: {
                    Text(
                        "The heads-up is one silent notification per commute window on your commute days, 10 minutes before you'd leave for the first boat. It's skipped when you've set a leave alert for that boat."
                    )
                }
                Section("Display") {
                    Picker("Clock", selection: $model.settings.clock) {
                        Text("Follow system").tag(UserSettings.ClockPreference.system)
                        Text("12-hour").tag(UserSettings.ClockPreference.h12)
                        Text("24-hour").tag(UserSettings.ClockPreference.h24)
                    }
                    #if os(macOS)
                    Toggle("Show in Dock", isOn: $model.settings.showInDock)
                    Toggle("Show in menu bar", isOn: $model.settings.showInMenuBar)
                        .disabled(!model.settings.showInDock)
                    if !model.settings.showInDock {
                        Text("WhenBoat lives in the menu bar. Turn on Show in Dock to use it as a regular windowed app.")
                            .font(.footnote).foregroundStyle(.secondary)
                    }
                    #endif
                }
                Section {
                    Toggle("Share anonymous route counts", isOn: $model.settings.telemetryEnabled)
                } footer: {
                    Text(
                        "Once a day per route: which two terminals, the app version and platform. Our server adds an approximate area from the network address and doesn't store the address. No account, no ID, no precise location."
                    )
                }
                Section("About") {
                    Link("Privacy", destination: model.config.site("privacy"))
                    Link("Terms", destination: model.config.site("terms"))
                    Link("Licenses & data sources", destination: model.config.site("licenses"))
                    Link("Support", destination: model.config.site("support"))
                    NavigationLink("What stays on this device") { PrivacySummaryView() }
                    if let m = model.store.manifest {
                        LabeledContent("Timetable", value: m.schedule.synthetic ? "Demo (synthetic)" : m.schedule.source.name)
                        if let c = m.schedule.coverage {
                            LabeledContent("Verified through", value: WBTime.absoluteDate(WBTime.addDays(c.end, -1)))
                        }
                        LabeledContent("Version", value: m.schedule.version)
                        ForEach(m.operators, id: \.id) { op in Text(op.attribution).font(.footnote).foregroundStyle(.secondary) }
                    }
                    Text(
                        "WhenBoat is independent and not affiliated with or endorsed by any ferry operator. Always check official notices."
                    )
                    .font(.footnote).foregroundStyle(.secondary)
                }
                Section {
                    Button("Reset WhenBoat", role: .destructive) { confirmReset = true }
                } footer: {
                    Text(
                        "Removes commutes, reminders, stopwatch samples, preferences and the downloaded timetable from this device. Your choice about anonymous route counts is kept."
                    )
                }
            }
            .formStyle(.grouped)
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

    /// User-triggered only. Plays through the media channel (respects silent mode on iPhone).
    private func playHorn() {
        guard let url = Bundle.main.url(forResource: "horn", withExtension: "caf") else { return }
        #if os(iOS)
        try? AVAudioSession.sharedInstance().setCategory(.ambient)
        #endif
        player = try? AVAudioPlayer(contentsOf: url)
        player?.play()
    }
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
                Text("Requests for the public timetable (no personal data in them). If enabled, one anonymous count per route per day.")
            }
            Section("Never") {
                Text("No account, no advertising, no third-party analytics, no precise location, no tracking across apps.")
            }
            Section { Link("Read the full privacy policy", destination: model.config.site("privacy")) }
        }
        .formStyle(.grouped)
        .navigationTitle("Privacy summary")
    }
}
