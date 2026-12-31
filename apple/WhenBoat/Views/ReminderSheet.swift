import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// "Remind me to leave" for one dated sailing. Works without a saved commute
/// and outside commute windows. Shows exactly what will happen before arming.
struct ReminderSheet: View {
    @Environment(AppModel.self) private var model
    private var dismiss = CloseSheet()
    @Environment(\.terminalLabels) private var labels
    @Environment(\.inMenuBarPopover) private var inPopover
    let sailingId: String
    /// The screen the sheet is over: its minutes are the ones to start from.
    private var state: ClockState? { inPopover ? model.glance : model.shown }
    @State private var access = 15
    @State private var margin = 5
    @State private var sound = ReminderSound.horn
    @State private var outcome: ReminderScheduler.Outcome?
    @State private var working = false
    @State private var loaded = false
    /// The sailing as a timetable last listed it: it may be renamed or dropped while the sheet is open.
    @State private var seen: SeenSailing?

    /// The sailing as the sheet last showed it, or before that as its alert saved it: a sheet opened from an alert
    /// has its boat although the timetable doesn't list it.
    private var known: SeenSailing? {
        seen ?? model.armedReminders.first { $0.sailingId == sailingId }.map(SeenSailing.init)
    }

    /// The sheet's sailing as the newest timetable has it, under its new id after a rename; nil when it isn't there.
    private var listed: SeenSailing? {
        guard let s = state else { return nil }
        return ReminderPlanner.sameSailing(known ?? SeenSailing(sailingId: sailingId), board: s.board).map(SeenSailing.init)
    }

    /// The alert as it would be set now. For a sailing the timetable doesn't list, what the engine says and offers.
    private func plan(_ s: ClockState, _ boat: SeenSailing) -> ReminderPlan {
        // The alert card names the terminals as the From and To rows do (Woodstock's dock labels).
        var plan = ReminderPlanner.plan(
            board: s.board.named(labels), sailingId: boat.sailingId, now: model.now, accessMinutes: access,
            marginMinutes: margin, sound: sound, style: s.style, lang: s.lang)
        if plan.result == .unknownSailing {
            let minutes = Plan(accessMinutes: access, marginMinutes: margin, placeLabel: nil)
            (plan.text.message, plan.alternatives) = ReminderPlanner.unlisted(
                boat, board: s.board, now: model.now, plan: minutes, lang: s.lang)
        }
        return plan
    }

    /// What the OS answered, while it is still so: a confirmation goes when its alert is no longer the one set.
    private func said(_ plan: ReminderPlan, _ armed: ArmedReminder?) -> ReminderScheduler.Outcome? {
        switch outcome {
        case .armed, .armedSilently:
            guard plan.result == .armed, let armed, armed.accessMinutes == access, armed.marginMinutes == margin, armed.sound == sound
            else { return nil }
            return outcome
        // The sheet already says that the timetable doesn't list the boat.
        case .failed where plan.result == .unknownSailing: return nil
        default: return outcome
        }
    }

    var body: some View {
        NavigationStack {
            Form {
                if let s = state, let boat = listed ?? known, let departure = boat.scheduledDeparture, let date = boat.serviceDate {
                    let sailingId = boat.sailingId
                    let plan = plan(s, boat)
                    let armed = model.waitingReminders.first { $0.key == plan.key || $0.sailingId == sailingId }
                    Section {
                        WBValueRow(String(localized: "From"), value: s.from.label(labels))
                            .accessibilityIdentifier("reminder-from")
                        WBValueRow(String(localized: "To"), value: s.to.label(labels))
                        WBValueRow(
                            String(localized: "Ferry"),
                            value: WBTime.full(departure, s.board.timeZone, s.style, lang: s.lang) + " · "
                                + WBTime.absoluteDate(date, lang: s.lang))
                    }
                    .listRowBackground(WB.panel)
                    let sheetDefault = s.reminderTiming(sailingId: sailingId, armed: armed, now: model.now)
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
                        if !sheetDefault.access.caption.isEmpty, access == sheetDefault.access.minutes {
                            Footnote(
                                Footnote.Content(
                                    text: sheetDefault.access.caption.compactMap(\.text).joined(separator: DotSeparatedText.separator),
                                    spoken: sheetDefault.access.caption.compactMap(\.spoken)
                                        .joined(separator: L10n.tr(s.lang, "punct.sentenceJoin")),
                                    links: Footnote.links(sheetDefault.access.caption)))
                        }
                    }
                    .listRowBackground(WB.panel)
                    // The main screen's row says this boat can't be reached in time
                    // (travel-time.md, "Interactions"): the sheet keeps saying so, from the
                    // live clock and fix, never `Time to leave now`.
                    let cannot = ReminderPlanner.sheetCannotLine(
                        board: s.board, sailingId: sailingId, plan: s.leavePlan, here: s.here, now: model.now, style: s.style, lang: s.lang)
                    Section {
                        // Inset from the section's own rounded clip so the block keeps radius 18.
                        AlertBlock(plan: plan, state: s, outcome: said(plan, armed), cannot: cannot)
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
                            if !model.lockScreenTrips.contains(where: { $0.key == plan.key || $0.sailingId == sailingId }) {
                                // Also a countdown that moved on to this boat, and once it's too late to set an alert.
                                if let countdown = LiveActivityRun.countdown(
                                    model.lockScreenCountdowns, key: plan.key, sailingId: sailingId)
                                {
                                    Button("Remove from Lock Screen") { model.stopCountdown(countdown) }
                                        .buttonStyle(WBLinkButtonStyle())
                                        .accessibilityIdentifier("reminder-remove-lock-screen")
                                } else if plan.result == .armed, model.canShowOnLockScreen(departure: departure) {
                                    Button("Show on Lock Screen") {
                                        Task { await model.showOnLockScreen(sailingId: sailingId, access: access, margin: margin) }
                                    }
                                    .buttonStyle(WBLinkButtonStyle())
                                    .accessibilityIdentifier("reminder-show-lock-screen")
                                }
                            }
                            #if os(iOS) && !WOODSTOCK
                            // On my way (docs/domain/live-activity.md): the trip on the Lock Screen, a tap only.
                            if let trip = model.lockScreenTrips.first(where: { $0.sailingId == sailingId }) {
                                Button("Stop") { model.stopTrip(trip) }
                                    .buttonStyle(WBLinkButtonStyle())
                                    .accessibilityIdentifier("reminder-stop-trip")
                            } else if !model.locationOff, model.canStartTrip(sailingId: sailingId, access: access, margin: margin) {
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
                        // As wide without the primary button, so the links stay centered and whole.
                        .frame(maxWidth: .infinity)
                        // Inset from the section's own rounded clip so the button keeps radius 14.
                        .padding(.vertical, 12)
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                    } footer: {
                        Text(
                            "\(model.config.appName) asks for notification permission the first time you set an alert. Alerts are scheduled on this device and work offline and with the app closed. Your Focus and sound settings still apply."
                        ).font(.wbZone).wbFormNote()
                    }
                } else {
                    // A boat this sheet never showed, so only its id says which day it is.
                    Text(
                        state.map { Voice.missingSailing(sailingId, board: $0.board, now: model.now, lang: $0.lang) }
                            ?? Voice.sentences(model.lang).sailingGone
                    )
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
        // On the sheet itself, never on a section: a form's lower sections appear only once scrolled to.
        .onAppear(perform: start)
        .onChange(of: state == nil) { start() }
        .onChange(of: listed, initial: true) { _, now in seen = now ?? known }
        // The words are about the minutes and the sound that were set, not the ones on screen now.
        .onChange(of: access) { outcome = nil }
        .onChange(of: margin) { outcome = nil }
        .onChange(of: sound) { outcome = nil }
    }

    /// The rider's minutes and sound, once, as the sheet opens (or as soon as there is a timetable).
    private func start() {
        guard !loaded, let s = state, let id = (listed ?? known)?.sailingId, let boat = SailingAddress(sailingId: id) else { return }
        let key = ReminderPlanner.key(region: s.board.region, serviceDate: boat.serviceDate, tripId: boat.tripId, originId: s.from.id)
        let armed = model.waitingReminders.first { $0.key == key }
        let timing = s.reminderTiming(sailingId: id, armed: armed, now: model.now)
        access = timing.access.minutes
        margin = timing.margin
        sound = armed?.sound ?? model.settings.reminderSound
        loaded = true
    }
}

/// The alert block on `panel`: `ALERT AT`, the time, the planner's summary,
/// and the outcome once the OS has accepted (or refused) the request. When
/// the sailing can't be armed it says why and offers the next sailings.
struct AlertBlock: View {
    @Environment(AppModel.self) private var model
    private var show = ShowSheet()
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
                OutcomeText(outcome: outcome).padding(.top, 14).accessibilityIdentifier("reminder-outcome")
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

/// A leave alert still to come, in Settings: a tap opens its boat's sheet,
/// where it can be changed or removed.
struct LeaveAlertRow: View {
    @Environment(AppModel.self) private var model
    @Environment(\.terminalLabels) private var labels
    let alert: ArmedReminder

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Button {
                model.openAlert(alert)
            } label: {
                HStack {
                    Image(systemName: "bell.fill").foregroundStyle(WB.accent).accessibilityHidden(true)
                    // The engine's line (`reminder.line`), so each time carries its own article.
                    Text(
                        ReminderPlanner.line(
                            from: alert.from.label(labels, short: true), to: alert.to.label(labels, short: true),
                            departure: alert.scheduledDeparture, fireAt: alert.fireAt, timeZone: alert.timeZone,
                            style: model.settings.clockStyle, lang: model.lang)
                    )
                    .font(.wbNote).foregroundStyle(WB.ink)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("settings-alert")
            #if os(macOS)
            Button("Remove reminder", action: remove).buttonStyle(WBLinkButtonStyle())
            #endif
        }
        .swipeActions { Button("Remove", role: .destructive, action: remove) }
        .contextMenu { Button("Remove reminder", role: .destructive, action: remove) }
    }

    private func remove() { model.removeReminder(key: alert.key) }
}
