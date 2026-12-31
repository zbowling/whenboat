import AppIntents
import SwiftUI
import WhenBoatKit
import WhenBoatUI

struct SettingsView: View {
    @Environment(AppModel.self) private var model
    @State private var confirmReset = false
    /// The Siri tip until the rider closes it, then not until Reset (this device only).
    @AppStorage("siriTipShown") private var siriTip = true

    var body: some View {
        @Bindable var model = model
        NavigationStack {
            Form {
                // `Your timing` replaces the commutes and the browse steppers (commute-model.md "Settings").
                TimingSettingsSection()
                LeaveAlertsSection(soundTitle: "Default sound")
                RouteAlertsSection()
                #if os(iOS)
                // How riders find the phrases (HIG, App Shortcuts: tips). The Mac has the
                // shortcuts too (Spotlight, Shortcuts, Siri), but these two views are iOS-only API.
                Section {
                    if siriTip { SiriTipView(intent: WhenToLeaveIntent(), isVisible: $siriTip) }
                    ShortcutsLink()
                }
                #endif
                Section {
                    Picker("Clock", selection: $model.settings.clock) {
                        Text("Follow system").tag(UserSettings.ClockPreference.system)
                        Text("12-hour").tag(UserSettings.ClockPreference.h12)
                        Text("24-hour").tag(UserSettings.ClockPreference.h24)
                    }
                    MapLightPicker()
                    WaveMotionToggle()
                } header: {
                    Text("Display").wbFormNote()
                } footer: {
                    WaveMotionToggle.footer
                }
                LanguageSection()
                #if os(macOS)
                Section {
                    Toggle("Show in Dock", isOn: $model.settings.showInDock)
                    Toggle("Show in menu bar", isOn: $model.settings.showInMenuBar)
                        .disabled(!model.settings.showInDock)
                } header: {
                    Text("Menu bar").wbFormNote()
                } footer: {
                    if !model.settings.showInDock {
                        Text("WhenBoat lives in the menu bar. Turn on Show in Dock to use it as a regular windowed app.").font(.wbZone)
                            .wbFormNote()
                    }
                }
                #endif
                Section {
                    // Route counts are off in v1 (`Telemetry.available`); if they return, they are opt-in.
                    if Telemetry.available {
                        Toggle("Share anonymous route counts", isOn: $model.settings.shareRouteCounts)
                    }
                    SettingsPageLink(title: String(localized: "What stays on this device"), identifier: "settings-privacy") {
                        PrivacySummaryView()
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
                SharingSettingsSection()
                AuthorSection()
                Section {
                    WBValueRow(model.config.appName, value: model.config.appVersion)
                    if model.store.manifest?.schedule.synthetic != true { UpdateNowRow() }
                    Link("Terms", destination: model.config.site("terms"))
                    Link("Licenses & data sources", destination: model.config.site("licenses"))
                    Link("Support", destination: model.config.site("support"))
                    if let m = model.store.manifest {
                        // With several operators, each one's own last date in the engine's
                        // words (one can run out before another); the joined source name isn't shown.
                        let ranges = Labels.operatorRanges(
                            operators: m.schedule.operators, synthetic: m.schedule.synthetic, lang: model.lang)
                        if ranges.isEmpty {
                            WBValueRow(
                                String(localized: "Timetable"),
                                value: m.schedule.synthetic ? String(localized: "Demo (synthetic)") : m.schedule.source.name)
                            if let c = m.schedule.coverage {
                                WBValueRow(
                                    String(localized: "Verified through"),
                                    value: WBTime.absoluteDate(WBTime.addDays(c.end, -1), lang: model.lang))
                            }
                        } else {
                            ForEach(ranges, id: \.self) { Text($0) }
                        }
                        WBValueRow(String(localized: "Timetable version"), value: m.schedule.version)
                        ForEach(m.operators, id: \.id) { op in Text(op.attribution).font(.wbZone).foregroundStyle(WB.ink2) }
                    }
                    Text(
                        "WhenBoat is independent and not affiliated with or endorsed by any ferry operator. Always check official notices."
                    )
                    .font(.wbZone).foregroundStyle(WB.ink2)
                } header: {
                    Text("About").wbFormNote()
                }
                Section {
                    // In the tint, not the system red (3.57:1 on a light row, A11Y-IOS-04); the confirmation is the guard.
                    Button("Reset WhenBoat") { confirmReset = true }
                } footer: {
                    Text(
                        "Removes your timing, the trips WhenBoat remembers, reminders, preferences and the downloaded timetable from this device; the timetable that comes with WhenBoat is put back."
                    ).font(.wbZone).wbFormNote()
                }
            }
            .wbForm()
            .tint(WB.blue)
            .navigationTitle("Settings")
            .confirmationDialog("Reset everything on this device?", isPresented: $confirmReset) {
                Button("Reset", role: .destructive) { model.resetEverything() }
            }
        }
    }
}

/// Settings → About: asks for the timetable now, and says when it last came.
private struct UpdateNowRow: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        // The store is files, which SwiftUI can't observe: `syncing` and `now` change with every refresh.
        let status = model.store.syncStatus(syncing: model.syncing, now: model.now, style: model.settings.clockStyle, lang: model.lang)
        VStack(alignment: .leading, spacing: 4) {
            Button("Update now") { Task { await model.refresh() } }.disabled(model.syncing)
            if let status { words(status).font(.wbZone).foregroundStyle(WB.ink2) }
        }
    }

    private func words(_ status: SyncStatus) -> Text {
        switch status {
        case .updating: Text("Updating…")
        case .failed: Text("Couldn't update. The saved timetable still works.")
        case .updated(let day, let time): Text("Updated \(day ?? String(localized: "Today")), \(time)")
        }
    }
}

/// The accessible in-app summary of the privacy policy: every kind of data that
/// docs/privacy/inventory.md says the app stores or sends.
struct PrivacySummaryView: View {
    @Environment(AppModel.self) private var model
    var body: some View {
        Form {
            Section {
                Text(
                    "Your timing, reminders and preferences, which are included in your device backup. The trips WhenBoat remembers (which terminals, roughly when, which terminal you were nearest and about how many minutes away), the places you save and the downloaded timetable, which aren't."
                )
            } header: {
                Text("On this device only").wbFormNote()
            }
            Section {
                if Telemetry.available {
                    Text(
                        "Requests for the public timetable (no personal data in them). If you turn it on, one anonymous count per route per day."
                    )
                } else {
                    Text("Requests for the public timetable (no personal data in them).")
                }
                #if os(iOS)
                Text(
                    "To time the way to a place you save, its location, rounded to about 50 m. With More exact times on, the same for where you are. WhenBoat doesn't keep it."
                )
                #else
                Text("To time the way to a place you save, its location, rounded to about 50 m. WhenBoat doesn't keep it.")
                #endif
                if model.routeAlerts != nil { Text(RouteAlerts.Words(lang: model.lang).server) }
            } header: {
                Text("Sent to the WhenBoat service").wbFormNote()
            }
            if model.sharingOffered {
                Section {
                    ForEach(model.sharedKinds, id: \.self) { SharedKindLabel(kind: $0) }
                } header: {
                    Text("Sent only if you share it").wbFormNote()
                }
            }
            Section {
                Text(
                    "No account, no ads, no advertising or tracking SDKs. Your location stays on your device unless you turn on More exact times. The trip it picks is shown on your widgets and your Apple Watch."
                )
            } header: {
                Text("Never").wbFormNote()
            }
            Section { Link("Read the full privacy policy", destination: model.config.site("privacy")) }
        }
        .wbForm()
        .tint(WB.blue)
        .navigationTitle("Privacy summary")
    }
}
