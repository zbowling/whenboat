// `Your timing` in Settings, with the time to the terminal, the pace, the buffer, location
// and the trips WhenBoat remembers (docs/domain/commute-model.md "Settings").

import SwiftUI
import WhenBoatKit
import WhenBoatUI

#if canImport(UIKit)
import UIKit
#endif

/// `Your timing` (docs/domain/commute-model.md "Settings"): `Your pace`,
/// `Arrive early`, `Getting there`, `Time to the terminal`, `Use my location`
/// and `Trips WhenBoat remembers`. With location off it is three rows, in
/// this order: one time, the buffer, and the switch with the memory. Labels are spec copy;
/// the pace's effect line is the engine's (`Pace.paceEffect`). Last, on iPhone
/// and iPad, `Directions open in` when another map app is installed
/// (docs/design/directions.md).
struct TimingSettingsSection: View {
    @Environment(AppModel.self) private var model
    @Environment(\.terminalLabels) private var labels
    @Environment(\.dynamicTypeSize) private var typeSize
    /// Woodstock's wording: the dock.
    var companion = false

    private var app: String { model.config.appName }

    var body: some View {
        @Bindable var model = model
        // The pace and `Getting there` scale an estimate: shown only while one
        // can be made (the wish, the grant and Precise Location), the main screen's mode row's rule too.
        let on = model.choosesGettingThere
        let from = model.state?.from
        // The way of getting to the trip's FROM (its own choice, else the default).
        let other = model.settingsGettingThere == .other
        let own = from.map { model.settings.terminals[$0.id]?.ownTime == true } ?? false
        if on {
            Section {
                Picker("Your pace", selection: $model.settings.pace) {
                    ForEach(Pace.paceSteps(model.lang), id: \.id) { step in
                        VStack(alignment: .leading, spacing: 2) {
                            Text(step.label)
                            if let line = step.line { Text(line).font(.wbZone).foregroundStyle(WB.ink2) }
                        }
                        .tag(step.id)
                    }
                }
                .pickerStyle(.inline)
                .accessibilityIdentifier("timing-pace")
            } header: {
                Text("Your timing").wbFormNote()
            } footer: {
                Text(paceFooter.text).font(.wbZone).wbFormNote()
            }
            .onChange(of: model.settings.pace) { _, _ in announcePaceFooter() }
        }
        // Location off: `Time to the terminal` first, then `Arrive early`, then the switch.
        if !on, let from { typedSection(from: from, on: on, own: own, other: other) }
        Section {
            bufferStepper
        } footer: {
            Text(
                companion
                    ? String(localized: "Extra minutes at the dock, in case the line gets long.")
                    : String(localized: "Extra minutes at the terminal, in case the line gets long.")
            )
            .font(.wbZone).wbFormNote()
        }
        // The installed map apps are read again whenever Settings shows (`Directions open in`).
        .onAppear { model.directions.refresh() }
        if on {
            Section {
                // The same choice as the main screen's mode row: a change in either shows in the other.
                Picker(
                    "Getting there",
                    selection: Binding(
                        get: { model.settingsGettingThere.rawValue }, set: { model.answerGettingThere(GettingThere(setting: $0)) })
                ) {
                    ForEach(Pace.gettingThereChoices(model.lang), id: \.id) { option in
                        Label {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(option.label)
                                if let line = option.line { Text(line).font(.wbZone).foregroundStyle(WB.ink2) }
                            }
                        } icon: {
                            Image(systemName: Self.symbol(option.id)).foregroundStyle(WB.ink2).accessibilityHidden(true)
                        }
                        .tag(option.id.rawValue)
                    }
                }
                .pickerStyle(.inline)
                .accessibilityIdentifier("timing-getting-there")
            } footer: {
                // Remembered per terminal: the choice is the trip's FROM's, and this says which.
                if let name = model.gettingThereFromName {
                    Text(Pace.gettingThereFrom(name, lang: model.lang)).font(.wbZone).wbFormNote()
                        .accessibilityIdentifier("timing-getting-there-from")
                }
            }
        }
        // With location on, only when there's no estimate to use: another way, or this terminal's own time.
        if on, let from, other || own { typedSection(from: from, on: on, own: own, other: other) }
        if model.location.available {
            Section {
                Toggle("Use my location", isOn: Binding(get: { model.locationOn }, set: { model.setUseLocation($0) }))
                    .accessibilityIdentifier("timing-use-location")
                #if os(iOS)
                if model.settings.useLocation {
                    switch model.location.statusRow {
                    case .locationOff: statusRow(String(localized: "Location is off for \(app)"))
                    case .preciseOff: statusRow(String(localized: "Precise Location is off"))
                    case .none: EmptyView()
                    }
                }
                #endif
                ExactSwitch()
                memoryLink
                // A row, a whole tap target tall and `blue` on the row (5.02:1); as a footer
                // line it was 15 pt tall and 4.50:1 on the grouped ground (A11Y-IOS-02).
                Link("About this data", destination: Self.travelDataURL(model.config))
            } footer: {
                VStack(alignment: .leading, spacing: 6) {
                    Text(Self.locationFooter(app: app, companion: companion)).wbFormNote()
                    // The travel table's attribution beside the feature that uses it, as on Android.
                    Text(Self.travelDataLine).wbFormNote()
                }
                .font(.wbZone)
            }
        } else {
            Section { memoryLink }
        }
        #if os(iOS)
        directionsSection
        #endif
    }

    #if os(iOS)
    /// `Directions open in`: `Ask next time`, then the installed map apps;
    /// hidden when Apple Maps is the only one (`DirectionsFlow.settingsChoices`).
    /// The words are the engine's. Shown with location on or off.
    @ViewBuilder private var directionsSection: some View {
        let lang = model.lang
        if let apps = model.directions.settingsChoices {
            Section {
                Picker(
                    L10n.tr(lang, "directions.setting"),
                    selection: Binding<String?>(
                        // A saved app that's gone reads as `Ask next time`, as a tap does.
                        get: { model.settings.directionsApp.flatMap { saved in apps.contains { $0.rawValue == saved } ? saved : nil } },
                        set: { model.settings.directionsApp = $0 })
                ) {
                    Text(L10n.tr(lang, "directions.settingAsk")).tag(String?.none)
                    ForEach(apps, id: \.self) { app in
                        Text(Directions.appName(app, lang: lang) ?? app.rawValue).tag(String?.some(app.rawValue))
                    }
                }
                .accessibilityIdentifier("timing-directions")
            } footer: {
                Text(L10n.tr(lang, "directions.settingLine")).font(.wbZone).wbFormNote()
            }
        }
    }
    #endif

    /// `Time to the terminal`: the rider's own minutes. A companion's two
    /// docks are both listed; WhenBoat lists the terminal on screen.
    private func typedSection(from: TerminalRef, on: Bool, own: Bool, other: Bool) -> some View {
        let ids = model.config.fixedPair.map { [$0.a, $0.b] } ?? [from.id]
        return Section {
            ForEach(ids, id: \.self) { id in
                typedRow(id, name: labels[id] ?? model.store.terminal(id)?.name ?? id)
                    .accessibilityIdentifier(ids.count == 1 ? "timing-typed" : "timing-typed-\(id)")
            }
            if own, on, !other {
                Button("Use \(app)'s estimate") { model.settings.terminals[from.id]?.ownTime = false }
            }
        } header: {
            Text(companion ? String(localized: "Time to the dock") : String(localized: "Time to the terminal")).wbFormNote()
        }
    }

    /// One terminal's minutes: the name wraps on the left and the value
    /// stays at the trailing edge (stacked at accessibility text sizes).
    /// VoiceOver reads `Time to San Francisco Ferry Building`, `10 minutes`.
    private func typedRow(_ id: String, name: String) -> some View {
        let minutes = typedMinutes(id)
        let notSet = L10n.tr(model.lang, "location.notSet")
        let picker = Picker("Time to \(name)", selection: typed(id)) {
            if minutes == nil { Text(notSet).tag(Int?.none) }
            ForEach(choices(id), id: \.self) { Text("\($0) min").tag(Optional($0)) }
        }
        .labelsHidden()
        .fixedSize()
        .accessibilityLabel("Time to \(name)")
        .accessibilityValue(minutes.map { $0 == 1 ? String(localized: "1 minute") : String(localized: "\($0) minutes") } ?? notSet)
        let label = Text(name).fixedSize(horizontal: false, vertical: true).accessibilityHidden(true)
        return Group {
            if typeSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 6) {
                    label
                    picker
                }
            } else {
                HStack(alignment: .firstTextBaseline) {
                    label.frame(maxWidth: .infinity, alignment: .leading)
                    picker
                }
            }
        }
    }

    /// Each `Getting there` choice's glyph: the mode row's (`TravelModeRow.symbol`), so the two never differ.
    static func symbol(_ way: GettingThere) -> String { TravelModeRow.symbol(way) }

    private var memoryLink: some View {
        SettingsPageLink(title: String(localized: "Trips \(app) remembers"), identifier: "timing-memory") { TripMemoryView() }
    }

    /// `How fast you get to the terminal. From here now: 21 min → 17 min.`
    private var paceFooter: (text: String, spoken: String?) {
        let lead =
            companion ? String(localized: "How fast you get to the dock.") : String(localized: "How fast you get to the terminal.")
        if let effect = Pace.paceEffect(band: model.tripHere?.hereBand?.minutes, pace: model.settings.pace, lang: model.lang) {
            return ("\(lead) \(effect.text)", effect.spoken)
        }
        return (lead + " " + String(localized: "\(app) scales its estimate from where you are."), nil)
    }

    /// The footer is re-announced, politely, when a choice changes it: `From here now: 21 minutes, now 17 minutes.`
    private func announcePaceFooter() {
        #if canImport(UIKit)
        guard let spoken = paceFooter.spoken else { return }
        var text = AttributedString(spoken)
        text.accessibilitySpeechAnnouncementPriority = .default
        AccessibilityNotification.Announcement(text).post()
        #endif
    }

    /// `Arrive early`: one adjustable, named `Arrive early at the terminal`,
    /// valued `None`, `1 minute`, `5 minutes`. At accessibility text sizes the
    /// label stacks above the stepper. A migrated margin above 30 is kept and
    /// the stepper reaches it.
    private var bufferStepper: some View {
        let minutes = model.settings.bufferMinutes
        let label = String(localized: "Arrive early: \(minutes) min")
        let value = Binding(get: { model.settings.bufferMinutes }, set: { model.settings.bufferMinutes = $0 })
        let range = PaceConstants.bufferMinMinutes...max(PaceConstants.bufferMaxMinutes, minutes)
        // The name goes on the label itself: on the Stepper SwiftUI would append it to the visible words.
        let stepper = Stepper(value: value, in: range) {
            // A number keeps its unit on one line (`5 分鐘`).
            Text(DotSeparatedText.keepingTogether(label)).accessibilityLabel(
                companion ? String(localized: "Arrive early at the dock") : String(localized: "Arrive early at the terminal"))
        }
        .accessibilityValue(
            minutes == 0
                ? String(localized: "None") : minutes == 1 ? String(localized: "1 minute") : String(localized: "\(minutes) minutes")
        )
        .accessibilityIdentifier("timing-buffer")
        return Group {
            if typeSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 6) {
                    Text(DotSeparatedText.keepingTogether(label)).fixedSize(horizontal: false, vertical: true).accessibilityHidden(true)
                    stepper.labelsHidden()
                }
            } else {
                stepper
            }
        }
    }

    private func choices(_ terminal: String) -> [Int] { Self.typedChoices(model.settings, terminal: terminal) }

    /// The short list (5, 10, 15, 20, 30, 45, 60), with the rider's own number when it isn't one of them
    /// (here and in the mode row's `Time to {FROM}`).
    static func typedChoices(_ settings: UserSettings, terminal: String) -> [Int] {
        choices(including: settings.typedTime(terminal)?.typedMinutes ?? PaceConstants.defaultMinutes)
    }

    static func choices(including current: Int?) -> [Int] {
        Array(Set(PaceConstants.typedChoices + [current].compactMap { $0 })).sorted()
    }

    /// The rider's minutes, or with none the default the answer uses; nil
    /// (`Not set`) with location off, when the answer uses none.
    private func typedMinutes(_ terminal: String) -> Int? {
        model.settings.typedTime(terminal)?.typedMinutes ?? (model.locationOff ? nil : PaceConstants.defaultMinutes)
    }

    private func typed(_ terminal: String) -> Binding<Int?> {
        Binding(
            get: { typedMinutes(terminal) },
            set: { if let minutes = $0 { model.setTypedMinutes(minutes, terminal: terminal) } })
    }

    #if os(iOS)
    /// The same pattern as the notifications row: the sentence, then `Open Settings`.
    private func statusRow(_ text: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(text)
            Button("Open Settings") {
                if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            }
        }
    }
    #endif

    /// The data source line under the privacy copy (Android's `trip_privacy_data`).
    static var travelDataLine: String { String(localized: "Travel times come from OpenStreetMap data.") }

    /// `About this data`: the travel section of Licenses & data sources (Android's `TRAVEL_DATA_URL`).
    static func travelDataURL(_ config: AppConfig) -> URL {
        URL(string: config.site("licenses").absoluteString + "#travel") ?? config.site("licenses")
    }

    /// The privacy copy under `Use my location` (spec copy; commute-model.md
    /// "Trip memory"). It never says the location isn't saved: the memory
    /// keeps which terminal was nearest and how many minutes away.
    static func locationFooter(app: String, companion: Bool) -> String {
        // WhenBoat only: a trip the rider starts with On my way.
        // Whole sentences per app (docs/localization.md): no English fragments glued together.
        companion
            ? String(
                localized:
                    "\(app) uses your location on this device while it's open, to tell which dock you're closer to and work out when you need to leave. To guess your next trip it remembers which docks you travel between, roughly when, which dock you were nearest and about how many minutes away you were. It keeps no coordinates and sends your location nowhere, unless you turn on More exact times. The trip it picks is shown on your widgets."
            )
            : String(
                localized:
                    "\(app) uses your location on this device while it's open and during a trip you start with On my way, to find your closest terminal and work out when you need to leave. To guess your next trip it remembers which terminals you travel between, roughly when, which terminal you were nearest and about how many minutes away you were. It keeps no coordinates and sends your location nowhere, unless you turn on More exact times. The trip it picks is shown on your widgets and your Apple Watch."
            )
    }
}

/// `Trips WhenBoat remembers`: everything the memory holds, in words, with
/// `Forget my trips`.
struct TripMemoryView: View {
    @Environment(AppModel.self) private var model
    @State private var confirm = false

    var body: some View {
        let app = model.config.appName
        let zone = model.store.manifest?.timeZone ?? TimeZone.current.identifier
        let words = TripMemoryWords.localized(lang: model.lang)
        let rows = model.rememberedTrips.enumerated().map { index, entry in
            TripMemoryText.row(
                entry, index: index, name: { model.store.terminal($0)?.name ?? $0 }, appName: app, timeZone: zone,
                style: model.settings.clockStyle, words: words)
        }
        let localDates = model.rememberedTrips.reduce(into: [String]()) { if !$0.contains($1.date) { $0.append($1.date) } }
        // Each day is a heading: `Today`, `Yesterday`, else the date.
        let today = WBTime.localDate(model.now, zone)
        let pick = model.tripDevice.pick.map {
            TripMemoryText.pickRow(
                $0, name: { model.store.terminal($0)?.name ?? $0 }, timeZone: zone, style: model.settings.clockStyle, words: words)
        }
        Form {
            if let pick {
                Section {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(pick.title).foregroundStyle(WB.ink)
                        Text(pick.detail).font(.wbZone).foregroundStyle(WB.ink2)
                    }
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(pick.spoken)
                } header: {
                    Text("Your choice now").wbFormNote()
                }
            }
            if rows.isEmpty, pick == nil {
                Section { Text("No trips remembered.").foregroundStyle(WB.ink2) }
            }
            ForEach(localDates, id: \.self) { local in
                let date = WBTime.longDate(local)
                Section {
                    ForEach(rows.filter { $0.date == date }) { row in
                        VStack(alignment: .leading, spacing: 3) {
                            Text(row.title).foregroundStyle(WB.ink)
                            Text(row.detail).font(.wbZone).foregroundStyle(WB.ink2)
                            if let kind = row.kind { Text(kind).font(.wbZone).foregroundStyle(WB.ink2) }
                        }
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel(row.spoken)
                    }
                } header: {
                    Text(TripMemoryText.heading(local, today: today, words: words)).wbFormNote()
                }
            }
            Section {
                // In the tint, as on Android: the system red is 3.57:1 on a light row (A11Y-IOS-04); the confirmation is the guard.
                Button("Forget my trips") { confirm = true }
                    .disabled(rows.isEmpty && pick == nil)
                    .accessibilityIdentifier("memory-forget")
            } footer: {
                Text(Self.footer(app: app, companion: model.config.fixedPair != nil)).font(.wbZone).wbFormNote()
            }
        }
        .wbForm()
        .tint(WB.accent)
        .navigationTitle("Trips \(app) remembers")
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        #endif
        .confirmationDialog("Forget every trip?", isPresented: $confirm, titleVisibility: .visible) {
            Button("Forget", role: .destructive) { model.forgetTrips() }
            Button("Cancel", role: .cancel) {}
        }
    }

    /// The memory list's footer (spec copy).
    static func footer(app: String, companion: Bool) -> String {
        let device = TripSetupView.device
        return companion
            ? String(
                localized:
                    "Kept on this \(device) for 8 weeks. Not in your backups. Never sent to WhenBoat or anyone else. The next trip \(app) picks from these is shown on your widgets."
            )
            : String(
                localized:
                    "Kept on this \(device) for 8 weeks. Not in your backups. Never sent to WhenBoat or anyone else. The next trip \(app) picks from these is shown on your widgets and your Apple Watch."
            )
    }
}

/// A settings row that opens a page of its own (`Trips WhenBoat remembers`,
/// `What stays on this device`). iPhone and iPad push it. The Mac shows it
/// as a sheet with Done: a page pushed inside the Mac Settings window, or a
/// Mac sheet, gets a round back chevron floating in the title bar.
struct SettingsPageLink<Page: View>: View {
    let title: String
    var identifier = ""
    @ViewBuilder let page: () -> Page
    #if os(macOS)
    @Environment(AppModel.self) private var model
    @State private var shown = false
    #endif

    var body: some View {
        #if os(macOS)
        LabeledContent(title) {
            Button("Show…") { shown = true }
                .accessibilityLabel(title)
                .accessibilityIdentifier(identifier)
        }
        .sheet(isPresented: $shown) {
            MacPageSheet(title: title, page: page).environment(model)
        }
        // `-WBOpen settings/<identifier>` opens Settings at this page (screenshots).
        .onAppear { if !identifier.isEmpty, model.config.openSheet == "settings/\(identifier)" { shown = true } }
        #else
        NavigationLink(title, destination: page).accessibilityIdentifier(identifier)
        #endif
    }
}

#if os(macOS)
/// The Mac's sheet for a settings page: its title on top, the page, and Done.
private struct MacPageSheet<Page: View>: View {
    @Environment(\.dismiss) private var dismiss
    let title: String
    let page: () -> Page

    var body: some View {
        VStack(spacing: 0) {
            Text(title)
                .font(.wbBody.weight(.semibold))
                .accessibilityAddTraits(.isHeader)
                .frame(maxWidth: .infinity)
                .padding(.top, 16)
            page()
            HStack {
                Spacer()
                Button("Done") { dismiss() }
                    .keyboardShortcut(.defaultAction)
            }
            .padding([.horizontal, .bottom], 20)
        }
        .frame(minWidth: 460, idealWidth: 480, minHeight: 440, idealHeight: 560)
    }
}
#endif

extension TripMemoryWords {
    /// The memory list's words from this target's String Catalog (WhenBoat's
    /// or Woodstock's), in the language the app's chrome resolved to; `lang`
    /// is the engine language for the times, dates and the way there.
    static func localized(lang: String) -> TripMemoryWords {
        var w = TripMemoryWords()
        w.lang = lang
        w.today = String(localized: "Today", comment: "Remembered trips: the heading over today's trips")
        w.yesterday = String(localized: "Yesterday", comment: "Remembered trips: the heading over yesterday's trips")
        // A translation that puts an article before a time says `{time|art}`
        // (Spanish `hacia la 1:00`, `hacia las 5:20`): the engine fills it.
        let timed: @Sendable (String, String) -> String = { s, time in L10n.fill(lang, s, ["time": time]) }
        w.around = { timed(String(localized: "around \($0)", comment: "Remembered trips: when the rider looked (a time)"), $0) }
        w.span = { String(localized: "\($0) to \($1)", comment: "Remembered trips: from one time to another (6:45 to 7:30 AM)") }
        w.boat = { timed(String(localized: "boat around \($0)", comment: "Remembered trips: the boat's time"), $0) }
        w.nearest = { String(localized: "nearest \($0)", comment: "Remembered trips: the terminal the rider was nearest") }
        w.away = { String(localized: "\($0) min \($1) away", comment: "Remembered trips: minutes and the way there (12 min walk away)") }
        w.awaySpoken = {
            String(localized: "\($0) minute \($1) away", comment: "Remembered trips, read aloud: minutes and the way there")
        }
        w.picked = String(localized: "you picked this", comment: "Remembered trips: the rider chose this route")
        w.guess = { String(localized: "\($0)'s guess", comment: "Remembered trips: the app's name, then guess") }
        w.seeded = String(localized: "from your old commute", comment: "Remembered trips: carried over from the old commute")
        w.pickAt = { timed(String(localized: "your choice at \($0)", comment: "Remembered trips: when the rider picked (a time)"), $0) }
        w.pickNear = { String(localized: "picked near \($0)", comment: "Remembered trips: terminal names joined by ' or '") }
        w.pickOr = String(localized: " or ", comment: "Remembered trips: between two terminal names")
        w.pickKept = String(localized: "kept for 2 hours after you last look", comment: "Remembered trips: how long a pick is kept")
        return w
    }
}
