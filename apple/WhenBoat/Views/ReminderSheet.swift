import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// "Remind me to leave" for one dated sailing. Works without a saved commute
/// and outside commute windows. Shows exactly what will happen before arming.
struct ReminderSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let sailingId: String
    @State private var access = 15
    @State private var margin = 5
    @State private var sound = ReminderSound.horn
    @State private var outcome: ReminderScheduler.Outcome?
    @State private var working = false
    @State private var loaded = false

    var body: some View {
        NavigationStack {
            Form {
                if let s = model.state, let sailing = s.board.sailings.first(where: { $0.id == sailingId }) {
                    let plan = ReminderPlanner.plan(
                        board: s.board, sailingId: sailingId, now: model.now, accessMinutes: access,
                        marginMinutes: margin, sound: sound, style: s.style)
                    let key = plan.key
                    let armed = model.scheduler.armed.first { $0.key == key }
                    Section {
                        LabeledContent("From", value: s.from.name)
                        LabeledContent("To", value: s.to.name)
                        LabeledContent(
                            "Ferry",
                            value: WBTime.full(WBTime.parse(sailing.scheduledDeparture)!, s.board.timeZone, s.style) + " · "
                                + WBTime.absoluteDate(sailing.serviceDate))
                    }
                    Section("Your timing") {
                        Stepper("Travel to the terminal: \(access) min", value: $access, in: 0...180)
                        Stepper("Boarding margin: \(margin) min", value: $margin, in: 0...60)
                        Picker("Sound", selection: $sound) {
                            Text("Boat horn").tag(ReminderSound.horn)
                            Text("Quiet").tag(ReminderSound.quiet)
                        }
                    }
                    Section {
                        switch plan.result {
                        case .armed:
                            LabeledContent("Alert at", value: WBTime.full(plan.fireAt!, s.board.timeZone, s.style))
                                .font(.headline)
                            Text(plan.text.summary ?? "").font(.footnote).foregroundStyle(.secondary)
                            if let zone = s.answer.text.zoneNote { Text(zone).font(.footnote).foregroundStyle(.secondary) }
                        case .tooLate, .cancelled, .unknownSailing:
                            Text(plan.text.message ?? "").font(.headline)
                            ForEach(plan.alternatives, id: \.self) { alt in
                                if let a = s.board.sailings.first(where: { $0.id == alt }) {
                                    Button(
                                        "Use the \(WBTime.full(WBTime.parse(a.scheduledDeparture)!, s.board.timeZone, s.style)) ferry instead"
                                    ) {
                                        model.presentedSheet = .reminder(sailingId: alt)
                                    }
                                }
                            }
                        }
                    }
                    if let outcome { Section { OutcomeText(outcome: outcome) } }
                    Section {
                        if plan.result == .armed {
                            Button(armed == nil ? "Set leave alert" : "Update leave alert") {
                                working = true
                                Task {
                                    outcome = await model.armReminder(sailingId: sailingId, access: access, margin: margin, sound: sound)
                                    working = false
                                }
                            }
                            .disabled(working)
                            .font(.headline)
                        }
                        if let armed {
                            Button("Remove reminder", role: .destructive) {
                                model.removeReminder(key: armed.key)
                                outcome = nil
                            }
                        }
                    } footer: {
                        Text(
                            "WhenBoat asks for notification permission the first time you set an alert. Alerts are scheduled on this device and work offline and with the app closed. Your Focus and sound settings still apply."
                        )
                    }
                    .onAppear { if !loaded { prefill(s, armed: armed); loaded = true } }
                } else {
                    Text("That sailing is no longer in the timetable.")
                }
            }
            .formStyle(.grouped)
            .scrollContentBackground(.hidden)
            .background(WB.paper)
            .navigationTitle("Remind me to leave")
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } } }
        }
    }

    /// The direction's saved values when available; otherwise browsing defaults.
    private func prefill(_ s: ClockState, armed: ArmedReminder?) {
        if let armed {
            access = armed.accessMinutes; margin = armed.marginMinutes; sound = armed.sound
        } else {
            access = s.plan.accessMinutes; margin = s.plan.marginMinutes; sound = model.settings.reminderSound
        }
    }
}

struct OutcomeText: View {
    let outcome: ReminderScheduler.Outcome
    var body: some View {
        switch outcome {
        case .armed(let text): Label(text, systemImage: "bell.fill").foregroundStyle(WB.ink).font(.headline)
        case .armedSilently(let text): Label(text, systemImage: "bell.slash").foregroundStyle(WB.ink)
        case .denied:
            VStack(alignment: .leading, spacing: 6) {
                Label("Notifications are off for WhenBoat, so no alert was set.", systemImage: "exclamationmark.triangle")
                #if os(iOS)
                Button("Open Settings") {
                    if let u = URL(string: UIApplication.openNotificationSettingsURLString) { UIApplication.shared.open(u) }
                }
                #endif
            }
        case .tooLate(let text), .cancelled(let text), .failed(let text): Label(text, systemImage: "exclamationmark.triangle")
        }
    }
}
