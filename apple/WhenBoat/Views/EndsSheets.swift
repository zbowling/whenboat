import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// `Leaving from` (docs/design/arrive-by.md "The sheets"): each tap counts at
/// once, and the answer behind the sheet follows.
struct LeavingFromSheet: View {
    @Environment(AppModel.self) private var model
    private var dismiss = CloseSheet()
    @State private var pinning = false

    private func tr(_ key: String, _ params: [String: String] = [:]) -> String { L10n.tr(model.lang, key, params) }

    var body: some View {
        let from = model.panelPick.ends?.from ?? .unset
        NavigationStack {
            Form {
                Section {
                    PinRow(places: model.ends) { pinning = true }
                    if model.location.available {
                        EndChoiceRow(
                            title: tr("ends.here"), detail: model.locationOn ? nil : tr("ends.hereTurnsOn"), symbol: "location.fill",
                            selected: from == .here
                        ) {
                            model.leaveFromHere()
                        }
                        .accessibilityIdentifier("ends-here")
                    }
                    ForEach(model.ends.places) { place in
                        PlaceRow(place: place, detail: time(place, from), selected: placeId(from) == place.id) { choose(place) }
                    }
                }
                .listRowBackground(WB.panel)
                Section {
                    if case .place(let place, let mode, let minutes) = from {
                        ways(mode) { way in choose(place, way) }
                        if minutes == nil { EndQuestion(tr("ends.howLongTo", ["place": place.label(model.lang)])) }
                    } else if model.choosesGettingThere, from != .unset {
                        ways(model.shownGettingThere) { model.chooseGettingThere($0) }
                    }
                    MinuteChips(selected: ownMinutes(from)) { n in
                        if case .place(let place, _, _) = from { choose(place, .other, n) } else { model.leaveInOwnTime(n) }
                    }
                } header: {
                    Text(tr("ends.gettingThere")).wbFormNote()
                }
                .listRowBackground(WB.panel)
            }
            .endsForm(title: tr("ends.from"))
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button(tr("ends.done")) { dismiss() } } }
            .navigationDestination(isPresented: $pinning) {
                if let terminal = model.state?.from {
                    PinScreen(leg: .to, terminal: terminal) { place, mode in
                        model.save(place)
                        choose(place, mode)
                        pinning = false
                    }
                }
            }
        }
    }

    private func ways(_ mode: GettingThere, _ choose: @escaping (GettingThere) -> Void) -> some View {
        TravelModeRow(options: Pace.gettingThereChoices(model.lang), selected: mode, label: tr("ends.gettingThere"), onChoose: choose)
    }

    /// The minutes in use for the place chosen, else the likely ones.
    private func time(_ place: SavedPlace, _ end: FromEnd) -> String {
        if case .place(place, let mode, let n?) = end { return EndsText.minutes(n, mode, .to, lang: model.lang) }
        return model.state.map { model.placeTime(place, $0.from.id, .to) } ?? ""
    }

    private func placeId(_ end: FromEnd) -> String? { if case .place(let p, _, _) = end { p.id } else { nil } }

    /// The minutes that are the rider's own, which a chip shows as chosen.
    private func ownMinutes(_ end: FromEnd) -> Int? {
        switch end {
        case .own(let n): n
        case .place(_, .other, let n): n
        default: nil
        }
    }

    private func choose(_ place: SavedPlace, _ mode: GettingThere? = nil, _ minutes: Int? = nil) {
        guard let from = model.state?.from.id else { return }
        model.leave(.place(PlaceChoice(place: place.id, mode: mode ?? model.likelyMode(place, from, .to), minutes: minutes)))
    }
}

/// `Arrive by`: where they go after the ferry and when they need to be there.
/// A draft until `Done`, with the answer in a box as they choose.
struct ArriveBySheet: View {
    @Environment(AppModel.self) private var model
    private var dismiss = CloseSheet()
    @State private var pinning = false
    @State private var at: Date?
    @State private var draft: ToChoice = .terminal

    /// What the draft goes to. A place removed while it was the draft's leaves the terminal.
    private var choice: ToChoice {
        get {
            if case .place(let c) = draft, !model.ends.places.contains(where: { $0.id == c.place }) { return .terminal }
            return draft
        }
        nonmutating set { draft = newValue }
    }

    private func tr(_ key: String, _ params: [String: String] = [:]) -> String { L10n.tr(model.lang, key, params) }

    var body: some View {
        NavigationStack {
            Form {
                if let ends = model.panelPick.ends, let at {
                    let to = ends.state.to
                    let usual = model.learnedMinutes(to.id)
                    let end = model.ends.resolve(
                        choice, to.id, table: model.placesTable(at: to.id), pace: model.settings.pace, usual: usual)
                    going(usual, end)
                    after(end)
                    time(at, ends.base, end)
                }
            }
            .endsForm(title: tr("ends.by"))
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button(tr("ends.done")) {
                        if let at { model.arrive(at: at, going: choice) }
                        dismiss()
                    }
                    .disabled(waitsForMinutes)
                }
            }
            .navigationDestination(isPresented: $pinning) {
                if let terminal = model.state?.to {
                    PinScreen(leg: .after, terminal: terminal) { place, mode in
                        model.save(place)
                        choice = .place(PlaceChoice(place: place.id, mode: mode))
                        pinning = false
                    }
                }
            }
        }
        .onAppear(perform: start)
    }

    private func start() {
        guard at == nil, let ends = model.panelPick.ends else { return }
        at = ends.time?.at ?? TripEnds.firstTime(now: model.now)
        choice = model.ends.goingTo(ends.state.to.id, usual: model.learnedMinutes(ends.state.to.id))
    }

    /// A place with no minutes: there is no boat to find yet.
    private var waitsForMinutes: Bool {
        guard let to = model.state?.to.id else { return true }
        let end = model.ends.resolve(
            choice, to, table: model.placesTable(at: to), pace: model.settings.pace, usual: model.learnedMinutes(to))
        return end.minutes == nil
    }

    // MARK: Going to

    private func going(_ usual: Int?, _ end: ToEnd) -> some View {
        Section {
            PinRow(places: model.ends) { pinning = true }
            ForEach(model.ends.places) { place in
                PlaceRow(place: place, detail: time(place, end), selected: chosen?.place == place.id) { choose(place) }
            }
            if let usual {
                EndChoiceRow(
                    title: tr("ends.usual"), detail: tr("ends.usualFrom", ["n": "\(usual)"]), symbol: "clock.arrow.circlepath",
                    selected: choice == .usual
                ) { choice = .usual }
            }
            EndChoiceRow(title: tr("ends.terminal"), detail: tr("ends.noTime"), symbol: "ferry", selected: choice == .terminal) {
                choice = .terminal
            }
            .accessibilityIdentifier("ends-terminal")
        } header: {
            Text(tr("ends.goingTo")).wbFormNote()
        }
        .listRowBackground(WB.panel)
    }

    /// The minutes in use for the place chosen, else the likely ones.
    private func time(_ place: SavedPlace, _ end: ToEnd) -> String {
        if case .place(place, let mode, let n?) = end { return EndsText.minutes(n, mode, .after, lang: model.lang) }
        return model.state.map { model.placeTime(place, $0.to.id, .after) } ?? ""
    }

    private var chosen: PlaceChoice? { if case .place(let c) = choice { c } else { nil } }

    private func choose(_ place: SavedPlace, _ mode: GettingThere? = nil, _ minutes: Int? = nil) {
        guard let to = model.state?.to.id else { return }
        choice = .place(
            PlaceChoice(
                place: place.id, mode: mode ?? model.likelyMode(place, to, .after),
                // Minutes picked in this draft count before the saved ones.
                minutes: minutes ?? (chosen?.place == place.id ? chosen?.minutes : nil) ?? model.ends.ownMinutes(place.id, to, .after)))
    }

    // MARK: After the ferry

    private func after(_ end: ToEnd) -> some View {
        Section {
            if case .place(let place, let mode, let minutes) = end {
                TravelModeRow(options: Pace.gettingThereChoices(model.lang), selected: mode, label: tr("ends.afterFerry")) {
                    choose(place, $0)
                }
                if minutes == nil { EndQuestion(tr("ends.howLongAfter", ["place": place.label(model.lang)])) }
            }
            MinuteChips(selected: ownMinutes(end)) { n in
                if case .place(let place, _, _) = end { choose(place, .other, n) } else { choice = .minutes(n) }
            }
        } header: {
            Text(tr("ends.afterFerry")).wbFormNote()
        }
        .listRowBackground(WB.panel)
    }

    private func ownMinutes(_ end: ToEnd) -> Int? {
        switch end {
        case .own(let n): n
        case .place(_, .other, let n): n
        default: nil
        }
    }

    // MARK: Be there by

    private func time(_ at: Date, _ base: ClockState, _ end: ToEnd) -> some View {
        let zone = base.board.timeZone
        return Section {
            HStack(spacing: 8) {
                step("minus", "ends.earlier") { self.at = TripEnds.step(at, minutes: -15, now: model.now, zone: zone) }
                Spacer(minLength: 0)
                DatePicker(tr("ends.thereBy"), selection: clock(at, zone), displayedComponents: .hourAndMinute)
                    .labelsHidden()
                    .environment(\.timeZone, TimeZone(identifier: zone) ?? .current)
                    .environment(\.locale, pickerLocale)
                    .accessibilityIdentifier("ends-time")
                Spacer(minLength: 0)
                step("plus", "ends.later") { self.at = TripEnds.step(at, minutes: 15, now: model.now, zone: zone) }
            }
            // The day, when it isn't today.
            if WBTime.localDate(at, zone) != WBTime.localDate(model.now, zone) {
                let by = Engine.arriveByLabel(at, now: model.now, zone: zone, style: base.style, lang: model.lang)
                Text(by.text).font(.wbZone).foregroundStyle(WB.ink2).accessibilityLabel(by.spoken)
            }
            ArrivePreview(base: base, at: at, minutes: end.minutes) { self.at = $0 }
        } header: {
            Text(tr("ends.thereBy")).wbFormNote()
        }
        .listRowBackground(WB.panel)
    }

    /// The app's clock setting, not the device's.
    private var pickerLocale: Locale {
        var parts = Locale.Components(locale: .current)
        parts.hourCycle = model.settings.clockStyle == .h24 ? .zeroToTwentyThree : .oneToTwelve
        return Locale(components: parts)
    }

    /// A picked clock time is the next time the terminal's clock reads it.
    private func clock(_ at: Date, _ zone: String) -> Binding<Date> {
        Binding(
            get: { at },
            set: { self.at = TripEnds.step($0, minutes: 0, now: model.now, zone: zone) })
    }

    private func step(_ symbol: String, _ key: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol).font(.wbLink).foregroundStyle(WB.accent)
                .frame(width: WB.Metric.tapTarget, height: WB.Metric.tapTarget)
                .background(Circle().fill(WB.bg))
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(tr(key))
        .accessibilityIdentifier(key)
    }
}

/// The boat for the time while it is being chosen.
private struct ArrivePreview: View {
    @Environment(AppModel.self) private var model
    let base: ClockState
    let at: Date
    let minutes: Int?
    let use: (Date) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            if let minutes {
                let found = base.arriving(by: ArriveBy(at: at, setAt: model.now, afterMinutes: minutes), now: model.now)
                if let problem = found.arrive?.problem {
                    Text(problem.title.text).font(.wbLink).foregroundStyle(WB.ink).accessibilityLabel(problem.title.spoken)
                    if let soonest = problem.soonest {
                        Text(soonest.text).font(.wbNext).foregroundStyle(WB.ink2).accessibilityLabel(soonest.spoken)
                    }
                    if let there = found.arrive?.thereAt {
                        let time = WBTime.clock(there, base.board.timeZone, base.style)
                        let heard = WBTime.full(there, base.board.timeZone, base.style, lang: model.lang)
                        Button(L10n.tr(model.lang, "ends.useTime", ["time": time])) { use(there) }
                            .accessibilityLabel(L10n.tr(model.lang, "ends.useTime", ["time": heard]))
                            .buttonStyle(WBLinkButtonStyle(font: .wbAction))
                            .accessibilityIdentifier("ends-use-time")
                    }
                } else if let there = found.arrive?.there {
                    Text(found.state.answer.text.detail).font(.wbLink).foregroundStyle(WB.ink)
                        .accessibilityLabel(found.state.answer.spoken)
                    Text(there.text).font(.wbNext).foregroundStyle(WB.ink2).accessibilityLabel(there.spoken)
                }
            } else {
                Text(L10n.tr(model.lang, "ends.pickMinutes")).font(.wbNext).foregroundStyle(WB.ink)
            }
        }
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("ends-preview")
    }
}

// MARK: Rows

/// `Drop a pin on the map`, or why it can't be done now. Nothing once every place is taken.
private struct PinRow: View {
    @Environment(AppModel.self) private var model
    @State private var network = OnlineWatch()
    let places: TripEnds
    let action: () -> Void

    var body: some View {
        Group {
            if !network.online {
                Text(L10n.tr(model.lang, "ends.offline")).font(.wbNext).foregroundStyle(WB.ink2)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("ends-offline")
            } else if !places.isFull {
                EndChoiceRow(title: L10n.tr(model.lang, "ends.dropPin"), symbol: "mappin.and.ellipse", selected: false, action: action)
                    .accessibilityIdentifier("ends-drop-pin")
            }
        }
        .onAppear { network.start() }
        .onDisappear { network.stop() }
    }
}

private struct PlaceRow: View {
    @Environment(AppModel.self) private var model
    let place: SavedPlace
    let detail: String
    let selected: Bool
    let action: () -> Void

    var body: some View {
        let name = place.label(model.lang)
        HStack(spacing: 4) {
            EndChoiceRow(title: name, detail: detail, symbol: "mappin", selected: selected, action: action)
                .accessibilityIdentifier("place-\(name)")
            Button {
                model.removePlace(place.id)
            } label: {
                Image(systemName: "trash").font(.wbNote).foregroundStyle(WB.ink2)
                    .frame(width: WB.Metric.tapTarget, height: WB.Metric.tapTarget)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(L10n.tr(model.lang, "ends.remove", ["place": name]))
        }
    }
}

private struct EndChoiceRow: View {
    @Environment(AppModel.self) private var model
    let title: String
    var detail: String?
    let symbol: String
    let selected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 12) {
                Image(systemName: symbol).foregroundStyle(WB.accent).frame(width: 24).accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).foregroundStyle(WB.ink)
                    if let detail {
                        Text(detail).font(.wbZone).foregroundStyle(WB.ink2)
                            .accessibilityLabel(EndsText.heard(detail, lang: model.lang))
                    }
                }
                .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 8)
                if selected { Image(systemName: "checkmark").foregroundStyle(WB.accent).accessibilityHidden(true) }
            }
            .frame(maxWidth: .infinity, minHeight: WB.Metric.tapTarget, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
    }
}

/// `How long from the ferry to Work?`
private struct EndQuestion: View {
    let text: String
    init(_ text: String) { self.text = text }

    var body: some View {
        Text(text).font(.wbBody).foregroundStyle(WB.ink).fixedSize(horizontal: false, vertical: true)
    }
}

/// Typical minutes from 5 to 90, and the rider's own number when it is another.
private struct MinuteChips: View {
    @Environment(AppModel.self) private var model
    let selected: Int?
    let choose: (Int) -> Void

    var body: some View {
        let all = Array(Set(TripEnds.minuteChoices + [selected].compactMap { $0 })).sorted()
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 66), spacing: 8)], alignment: .leading, spacing: 8) {
            ForEach(all, id: \.self) { n in
                let on = n == selected
                Button {
                    choose(n)
                } label: {
                    Text("\(n) min").font(.wbNote).foregroundStyle(on ? WB.bg : WB.ink)
                        .fixedSize()
                        .frame(maxWidth: .infinity, minHeight: WB.Metric.tapTarget)
                        .background(Capsule().fill(on ? WB.accent : WB.bg))
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(L10n.tr(model.lang, "arrive.spoken.min", ["n": "\(n)"]))
                .accessibilityAddTraits(on ? .isSelected : [])
                .accessibilityIdentifier("minutes-\(n)")
            }
        }
        .padding(.vertical, 4)
    }
}

extension View {
    fileprivate func endsForm(title: String) -> some View {
        wbForm()
            .scrollContentBackground(.hidden)
            .background(WB.bg.ignoresSafeArea())
            .tint(WB.accent)
            .navigationTitle(title)
            #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
            #endif
    }
}
