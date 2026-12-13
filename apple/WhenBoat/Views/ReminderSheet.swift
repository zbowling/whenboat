import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// "Remind me to leave" for one dated sailing. Works without a saved commute
/// and outside commute windows. Shows exactly what will happen before arming.
struct ReminderSheet: View {
    @Environment(AppModel.self) private var model
    private var dismiss = CloseSheet()
    private var show = ShowSheet()
    @Environment(\.terminalLabels) private var labels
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
                    // The alert card names the terminals as the From and To rows do (Woodstock's dock labels).
                    let plan = ReminderPlanner.plan(
                        board: s.board.named(labels), sailingId: sailingId, now: model.now, accessMinutes: access,
                        marginMinutes: margin, sound: sound, style: s.style, lang: s.lang)
                    let armed = model.armedReminders.first { $0.key == plan.key }
                    Section {
                        WBValueRow(String(localized: "From"), value: s.from.label(labels))
                            .accessibilityIdentifier("reminder-from")
                        WBValueRow(String(localized: "To"), value: s.to.label(labels))
                        WBValueRow(
                            String(localized: "Ferry"),
                            value: WBTime.full(WBTime.parse(sailing.scheduledDeparture)!, s.board.timeZone, s.style, lang: s.lang) + " · "
                                + WBTime.absoluteDate(sailing.serviceDate, lang: s.lang))
                    }
                    .listRowBackground(WB.panel)
                    let sheetDefault = ReminderPlanner.sheetAccessMinutes(
                        board: s.board, sailingId: sailingId, plan: s.plan, here: s.here, armedMinutes: armed?.accessMinutes,
                        now: model.now, style: s.style, lang: s.lang)
                    Section {
                        // Woodstock names the dock, as its settings do: `Time to Alameda Landing`.
                        // A number keeps its unit on one line (`31 分鐘`); VoiceOver reads the words as they are.
                        let travel =
                            labels[s.from.id].map { String(localized: "Time to \($0): \(access) min") }
                            ?? String(localized: "Travel to the terminal: \(access) min")
                        Stepper(value: $access, in: 0...180) {
                            Text(DotSeparatedText.keepingTogether(travel)).accessibilityLabel(travel)
                        }
                        let boarding = String(localized: "Boarding margin: \(margin) min")
                        Stepper(value: $margin, in: 0...60) {
                            Text(DotSeparatedText.keepingTogether(boarding)).accessibilityLabel(boarding)
                        }
                        Picker("Sound", selection: $sound) {
                            Text("Boat horn").tag(ReminderSound.horn)
                            Text("Quiet").tag(ReminderSound.quiet)
                        }
                    } header: {
                        Text("Your timing").wbFormNote()
                    } footer: {
                        // Why the travel minutes start where they do, while they still do:
                        // `22–38 min walk from here · © OpenStreetMap contributors`.
                        if !sheetDefault.caption.isEmpty, access == sheetDefault.minutes {
                            Footnote(
                                Footnote.Content(
                                    text: sheetDefault.caption.compactMap(\.text).joined(separator: DotSeparatedText.separator),
                                    spoken: sheetDefault.caption.compactMap(\.spoken).joined(separator: ". "),
                                    links: Footnote.links(sheetDefault.caption)))
                        }
                    }
                    .listRowBackground(WB.panel)
                    // The main screen's row says this boat can't be reached in time
                    // (travel-time.md, "Interactions"): the sheet keeps saying so, from the
                    // live clock and fix, never `Time to leave now`.
                    let cannot = ReminderPlanner.sheetCannotLine(
                        board: s.board, sailingId: sailingId, plan: s.plan, here: s.here, now: model.now, style: s.style, lang: s.lang)
                    Section {
                        // Inset from the section's own rounded clip so the block keeps radius 18.
                        AlertBlock(plan: plan, state: s, outcome: outcome, cannot: cannot)
                            .padding(.vertical, 6)
                            .listRowInsets(EdgeInsets())
                            .listRowBackground(Color.clear)
                    }
                    Section {
                        VStack(spacing: 6) {
                            if plan.result == .armed {
                                Button(armed == nil ? String(localized: "Set leave alert") : String(localized: "Update leave alert")) {
                                    working = true
                                    Task {
                                        outcome = await model.armReminder(
                                            sailingId: sailingId, access: access, margin: margin, sound: sound)
                                        working = false
                                    }
                                }
                                .buttonStyle(WBPrimaryButtonStyle())
                                .disabled(working)
                                .accessibilityIdentifier("reminder-set-alert")
                            }
                            if let armed {
                                Button("Remove reminder") {
                                    model.removeReminder(key: armed.key)
                                    outcome = nil
                                }
                                .buttonStyle(WBLinkButtonStyle())
                            }
                            // The Live Activity on its own, without an alert (iOS, boats within 8 hours).
                            // During a trip the sheet offers only `Stop` (as on Android).
                            if plan.result == .armed, !model.lockScreenTrips.contains(plan.key),
                                let departure = WBTime.parse(sailing.scheduledDeparture), model.canShowOnLockScreen(departure: departure)
                            {
                                if model.lockScreenKeys.contains(plan.key) {
                                    Button("Remove from Lock Screen") { model.removeFromLockScreen(key: plan.key) }
                                        .buttonStyle(WBLinkButtonStyle())
                                } else {
                                    Button("Show on Lock Screen") {
                                        Task { await model.showOnLockScreen(sailingId: sailingId, access: access, margin: margin) }
                                    }
                                    .buttonStyle(WBLinkButtonStyle())
                                    .accessibilityIdentifier("reminder-show-lock-screen")
                                }
                            }
                            #if os(iOS) && !WOODSTOCK
                            // On my way (docs/domain/live-activity.md): the trip on the Lock Screen, a tap only.
                            if model.lockScreenTrips.contains(plan.key) {
                                Button("Stop") { model.stopTrip(key: plan.key) }
                                    .buttonStyle(WBLinkButtonStyle())
                            } else if model.canStartTrip(sailingId: sailingId, access: access, margin: margin) {
                                Button("On my way") {
                                    working = true
                                    Task {
                                        await model.startTrip(sailingId: sailingId, access: access, margin: margin)
                                        working = false
                                    }
                                }
                                .buttonStyle(WBLinkButtonStyle())
                                .disabled(working)
                                .accessibilityIdentifier("reminder-on-my-way")
                            }
                            #endif
                        }
                        // Inset from the section's own rounded clip so the button keeps radius 14.
                        .padding(.vertical, 12)
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                    } footer: {
                        Text(
                            "\(model.config.appName) asks for notification permission the first time you set an alert. Alerts are scheduled on this device and work offline and with the app closed. Your Focus and sound settings still apply."
                        ).font(.wbZone).wbFormNote()
                    }
                    .onAppear {
                        if !loaded {
                            prefill(s, armed: armed)
                            loaded = true
                        }
                    }
                } else {
                    Text(Voice.sentences(model.lang).sailingGone)
                        .listRowBackground(WB.panel)
                }
            }
            .wbForm()
            // The app's own ground, as in the trip picker: the actions on it
            // (`Remove reminder`, `Show on Lock Screen`, `On my way`) are `blue`
            // on `bg`, 5.02:1, not on the grouped #F2F2F7, 4.50:1.
            .scrollContentBackground(.hidden)
            .background(WB.bg.ignoresSafeArea())
            .tint(WB.accent)
            .navigationTitle("Remind me to leave")
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } } }
        }
    }

    /// The direction's saved values when available; otherwise browsing
    /// defaults. The travel minutes are the engine's sheet default
    /// (`ReminderPlanner.sheetAccessMinutes`): the armed alert's, else the plan's.
    private func prefill(_ s: ClockState, armed: ArmedReminder?) {
        access =
            ReminderPlanner.sheetAccessMinutes(
                board: s.board, sailingId: sailingId, plan: s.plan, here: s.here, armedMinutes: armed?.accessMinutes, now: model.now,
                style: s.style, lang: s.lang
            ).minutes
        if let armed {
            margin = armed.marginMinutes
            sound = armed.sound
        } else {
            margin = s.plan.marginMinutes
            sound = model.settings.reminderSound
        }
    }
}

/// The alert block on `panel`: `ALERT AT`, the time, the planner's summary,
/// and the outcome once the OS has accepted (or refused) the request. When
/// the sailing can't be armed it says why and offers the next sailings.
struct AlertBlock: View {
    @Environment(AppModel.self) private var model
    let plan: ReminderPlan
    let state: ClockState
    let outcome: ReminderScheduler.Outcome?
    /// The engine's cannot line for this sailing, or nil.
    var cannot: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            switch plan.result {
            case .armed:
                Text("Alert at").wbLabelStyle()
                Text(WBTime.full(plan.fireAt!, state.board.timeZone, state.style, lang: state.lang), innerTracking: -0.8)
                    .font(.wbAlertTime).foregroundStyle(WB.ink)
                    .padding(.top, 2)
                // `15 min travel + 5 min margin · alert at 5:00 PM`: breaks at the dot, never inside `15 min`.
                DotSeparatedText(plan.text.summary ?? "")
                    .font(.wbSummary).foregroundStyle(WB.ink2)
                    .padding(.top, 6)
                if let zone = state.answer.text.zoneNote {
                    Text(zone).font(.wbSummary).foregroundStyle(WB.ink2).padding(.top, 4)
                }
                // The rider's own minutes (a taxi) arm it; the explanation stays.
                if let cannot {
                    Text(cannot).font(.wbSummary).foregroundStyle(WB.ink).padding(.top, 8)
                        .accessibilityIdentifier("reminder.cannot")
                }
            case .tooLate, .cancelled, .unknownSailing:
                NoteLine(text: plan.result == .tooLate ? (cannot ?? plan.text.message ?? "") : (plan.text.message ?? "")) {
                    ForEach(plan.alternatives, id: \.self) { alt in
                        if let a = state.board.sailings.first(where: { $0.id == alt }), let dep = WBTime.parse(a.scheduledDeparture) {
                            // The engine's `Use the 6:05 PM ferry` (`… tomorrow`, `… on Mon`), under the sentence.
                            Button(
                                Labels.alternative(
                                    departure: dep, now: model.now, timeZone: state.board.timeZone, style: state.style, lang: state.lang)
                            ) {
                                show(.reminder(sailingId: alt))
                            }
                            .buttonStyle(WBLinkButtonStyle(font: .wbAction))
                        }
                    }
                }
            }
            if let outcome {
                OutcomeText(outcome: outcome).padding(.top, 14)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(20)
        .background(RoundedRectangle(cornerRadius: WB.Metric.alertBlockRadius, style: .continuous).fill(WB.panel))
    }
}

/// Shown only after the OS answered: armed, armed without sound, denied, or why not.
struct OutcomeText: View {
    @Environment(AppModel.self) private var model
    let outcome: ReminderScheduler.Outcome

    var body: some View {
        switch outcome {
        case .armed(let text): line(text, "bell.fill", .wbAction)
        case .armedSilently(let text): line(text, "bell.slash", .wbNote)
        case .denied:
            VStack(alignment: .leading, spacing: 4) {
                line(Voice.notificationsOff(appName: model.config.appName, lang: model.lang), "exclamationmark.triangle", .wbNote)
                #if os(iOS)
                Button("Open Settings") {
                    if let u = URL(string: UIApplication.openNotificationSettingsURLString) { UIApplication.shared.open(u) }
                }
                .buttonStyle(WBLinkButtonStyle(font: .wbAction))
                .padding(.leading, 25)
                #endif
            }
        case .tooLate(let text), .cancelled(let text), .failed(let text): line(text, "exclamationmark.triangle", .wbNote)
        }
    }

    private func line(_ text: String, _ symbol: String, _ font: Font) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Image(systemName: symbol).font(.wbNote).foregroundStyle(WB.accent).accessibilityHidden(true)
            Text(text).font(font).foregroundStyle(WB.ink).fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
    }
}
