import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// `Leaving from` (docs/design/arrive-by.md "The sheets"): each tap counts at
/// once, and the answer behind the sheet follows.
struct LeavingFromSheet: View {
    @Environment(AppModel.self) private var model
    private var dismiss = CloseSheet()
    @State private var pinning = false
    /// Nil until they pick one: the way in use, else a likely one.
    @State private var picked: GettingThere?

    private func tr(_ key: String, _ params: [String: String] = [:]) -> String { L10n.tr(model.lang, key, params) }

    private var from: FromEnd { model.panelPick.ends?.from ?? .unset }

    var body: some View {
        NavigationStack {
            Form {
                ways
                places
            }
            .endsForm(title: tr("ends.from"))
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button(tr("ends.done")) { dismiss() } } }
            .navigationDestination(isPresented: $pinning) {
                if let terminal = model.state?.from {
                    PinScreen(leg: .to, terminal: terminal, way: way == .other ? nil : way) { place, mode in
                        model.save(place)
                        picked = mode
                        choose(place, by: mode)
                        pinning = false
                    }
                }
            }
        }
    }

    // MARK: How they get there

    private var way: GettingThere {
        if let picked { return picked }
        let shown = model.shownGettingThere
        let setting = shown == .other ? .walk : shown
        switch from {
        case .place(_, let mode, _): return mode
        case .own: return .other
        case .here: return setting
        default: return model.state.flatMap { model.likelyWay($0.from.id, .to) } ?? setting
        }
    }

    private var ways: some View {
        Section {
            TravelModeRow(
                options: Pace.gettingThereChoices(model.lang), selected: way, label: tr("ends.gettingThere"), labelled: true,
                onChoose: choose
            )
            .listRowSeparator(.hidden)
            if asksForMinutes {
                OwnMinutes(title: ownTitle, selected: ownMinutes) { n in
                    if case .place(let place, _, _) = from {
                        model.leave(.place(PlaceChoice(place: place.id, mode: .other, minutes: n)))
                    } else {
                        model.leaveInOwnTime(n)
                    }
                }
            }
        } header: {
            Text(tr("ends.wayTo")).wbFormNote()
        }
        .listRowBackground(WB.panel)
    }

    /// Their own minutes: asked for, in use, or the only ones there can be.
    private var asksForMinutes: Bool {
        if way == .other { return true }
        if case .place(_, let mode, let n) = from { return mode == .other || n == nil }
        return false
    }

    private var ownTitle: String {
        if case .place(let place, _, _) = from { return tr("ends.howLongTo", ["place": place.label(model.lang)]) }
        return tr("ends.ownTo")
    }

    /// The minutes that are the rider's own, which a chip shows as chosen.
    private var ownMinutes: Int? {
        switch from {
        case .own(let n): n
        case .place(_, .other, let n): n
        default: nil
        }
    }

    private func choose(_ to: GettingThere) {
        picked = to
        // Their own minutes take over once they pick some.
        guard to != .other else { return }
        if case .place(let place, _, _) = from {
            choose(place, by: to)
        } else if from != .unset, model.locationOn {
            model.chooseGettingThere(to)
        }
    }

    // MARK: Where from

    private var places: some View {
        Section {
            if model.location.available {
                EndChoiceRow(
                    title: tr("ends.here"), detail: model.locationOn ? nil : tr("ends.hereTurnsOn"), symbol: "location.fill",
                    selected: from == .here
                ) {
                    if way == .other { picked = nil } else { model.chooseGettingThere(way) }
                    model.leaveFromHere()
                }
                .accessibilityIdentifier("ends-here")
            }
            ForEach(model.ends.places) { place in
                PlaceRow(place: place, detail: time(place), selected: placeId == place.id) {
                    guard let id = model.state?.from.id else { return }
                    // Asked for or in use, their own minutes stay on top; another way follows the place.
                    if way == .other { picked = way }
                    choose(place, by: model.way(way, picked: picked != nil, for: place, id, .to))
                }
            }
            PinRow(places: model.ends) { pinning = true }
        } header: {
            Text(tr("ends.whereFrom")).wbFormNote()
        }
        .listRowBackground(WB.panel)
    }

    /// The minutes in use for the place chosen, else the ones for the way at the top.
    private func time(_ place: SavedPlace) -> String {
        if case .place(place, let mode, let n?) = from { return EndsText.minutes(n, mode, .to, lang: model.lang) }
        return model.state.map { model.placeTime(place, by: way, $0.from.id, .to) } ?? ""
    }

    private var placeId: String? { if case .place(let p, _, _) = from { p.id } else { nil } }

    private func choose(_ place: SavedPlace, by way: GettingThere) {
        guard let from = model.state?.from.id else { return }
        var choice = model.choice(place, by: way, from, .to)
        // The minutes kept for a place are found again when its way has none.
        if choice.mode != .other { choice.minutes = nil }
        model.leave(.place(choice))
    }
}

/// `Arrive by`: where they go after the ferry and when they need to be there.
/// A draft until `Done`, with the answer in a box as they choose.
struct ArriveBySheet: View {
    @Environment(AppModel.self) private var model
    private var dismiss = CloseSheet()
    @State private var pinning = false
    @State private var at: Date?
    /// The time the sheet started with, until the rider sets one: it moves when no boat makes it.
    @State private var started = false
    @State private var draft: ToChoice = .terminal
    /// Nil until they pick one: the way in use, else a likely one.
    @State private var picked: GettingThere?
    @Environment(\.dynamicTypeSize) private var textSize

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
                if let ends = model.panelPick.ends, let at, let end {
                    time(at, ends.base)
                    after(end)
                    going(end)
                    // At the largest text the answer would cover the form.
                    if textSize.isAccessibilitySize {
                        Section { preview(at, ends.base, end) }.listRowBackground(WB.panel)
                    }
                }
            }
            .safeAreaInset(edge: .bottom, spacing: 0) {
                if let ends = model.panelPick.ends, let at, let end, !textSize.isAccessibilitySize {
                    preview(at, ends.base, end)
                        .padding(14)
                        .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(WB.panel))
                        .padding(.horizontal, WB.Metric.narrowGutter)
                        .padding(.vertical, 10)
                        .background(WB.bg)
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
                    PinScreen(leg: .after, terminal: terminal, way: way == .other ? nil : way) { place, mode in
                        model.save(place)
                        picked = mode
                        choose(place, by: mode)
                        pinning = false
                    }
                }
            }
        }
        .onAppear(perform: start)
        .onChange(of: end?.minutes) { _, minutes in
            guard started, let at, let minutes, let base = model.panelPick.ends?.base else { return }
            let by = ArriveBy(at: at, setAt: model.now, afterMinutes: minutes)
            if base.arriving(by: by, now: model.now).arrive?.problem != nil {
                self.at = base.firstTime(afterMinutes: minutes, now: model.now)
            }
        }
    }

    private func start() {
        guard at == nil, let ends = model.panelPick.ends else { return }
        choice = model.ends.goingTo(ends.state.to.id, usual: model.learnedMinutes(ends.state.to.id))
        started = ends.time == nil
        at = ends.time?.at ?? ends.base.firstTime(afterMinutes: ends.to.minutes ?? 0, now: model.now)
    }

    private func setTime(_ to: Date) {
        started = false
        at = to
    }

    private var usual: Int? { model.state.flatMap { model.learnedMinutes($0.to.id) } }

    /// The draft's end with its minutes.
    private var end: ToEnd? {
        guard let to = model.state?.to.id else { return nil }
        return model.ends.resolve(choice, to, table: model.placesTable(at: to), pace: model.settings.pace, usual: usual)
    }

    /// A place with no minutes: there is no boat to find yet.
    private var waitsForMinutes: Bool { end?.minutes == nil }

    private func preview(_ at: Date, _ base: ClockState, _ end: ToEnd) -> some View {
        ArrivePreview(base: base, at: at, minutes: end.minutes, use: setTime)
    }

    // MARK: How they get there from the ferry

    private var way: GettingThere {
        if let picked { return picked }
        if case .place(_, let mode, _)? = end { return mode }
        if case .minutes = choice { return .other }
        return model.state.flatMap { model.likelyWay($0.to.id, .after) } ?? .walk
    }

    private func after(_ end: ToEnd) -> some View {
        Section {
            TravelModeRow(
                options: Pace.gettingThereChoices(model.lang), selected: way, label: tr("ends.afterFerry"), labelled: true, onChoose: choose
            )
            .listRowSeparator(.hidden)
            if asksForMinutes(end) {
                OwnMinutes(title: ownTitle(end), selected: ownMinutes(end)) { n in
                    if case .place(let place, _, _) = end {
                        choice = .place(PlaceChoice(place: place.id, mode: .other, minutes: n))
                    } else {
                        choice = .minutes(n)
                    }
                }
            }
        } header: {
            Text(tr("ends.wayAfter")).wbFormNote()
        }
        .listRowBackground(WB.panel)
    }

    /// Their own minutes: asked for, in use, or the only ones there can be.
    private func asksForMinutes(_ end: ToEnd) -> Bool {
        if way == .other { return true }
        if case .place(_, let mode, let n) = end { return mode == .other || n == nil }
        return false
    }

    private func ownTitle(_ end: ToEnd) -> String {
        if case .place(let place, _, _) = end { return tr("ends.howLongAfter", ["place": place.label(model.lang)]) }
        return tr("ends.ownAfter")
    }

    private func ownMinutes(_ end: ToEnd) -> Int? {
        switch end {
        case .own(let n): n
        case .place(_, .other, let n): n
        default: nil
        }
    }

    private func choose(_ to: GettingThere) {
        picked = to
        // Their own minutes take over once they pick some.
        guard to != .other else { return }
        if case .place(let place, _, _)? = end {
            choose(place, by: to)
        } else if case .minutes = choice {
            // Without them the answer is for the usual time, or the terminal.
            choice = usual == nil ? .terminal : .usual
        }
    }

    // MARK: Where to

    private func going(_ end: ToEnd) -> some View {
        Section {
            ForEach(model.ends.places) { place in
                PlaceRow(place: place, detail: time(place, end), selected: chosen?.place == place.id) {
                    guard let id = model.state?.to.id else { return }
                    // Asked for or in use, their own minutes stay on top; another way follows the place.
                    if way == .other { picked = way }
                    choose(place, by: model.way(way, picked: picked != nil, for: place, id, .after))
                }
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
            PinRow(places: model.ends) { pinning = true }
        } header: {
            Text(tr("ends.whereTo")).wbFormNote()
        }
        .listRowBackground(WB.panel)
    }

    /// The minutes in use for the place chosen, else the ones for the way at the top.
    private func time(_ place: SavedPlace, _ end: ToEnd) -> String {
        if case .place(place, let mode, let n?) = end { return EndsText.minutes(n, mode, .after, lang: model.lang) }
        return model.state.map { model.placeTime(place, by: way, $0.to.id, .after) } ?? ""
    }

    private var chosen: PlaceChoice? { if case .place(let c) = choice { c } else { nil } }

    private func choose(_ place: SavedPlace, by way: GettingThere) {
        guard let to = model.state?.to.id else { return }
        var next = model.choice(place, by: way, to, .after)
        // Minutes picked in this draft count before the saved ones.
        if chosen?.place == place.id, let drafted = chosen?.minutes { next.minutes = drafted }
        choice = .place(next)
    }

    // MARK: Be there by

    private func time(_ at: Date, _ base: ClockState) -> some View {
        let zone = base.board.timeZone
        return Section {
            HStack(spacing: 8) {
                step("minus", "ends.earlier") { setTime(TripEnds.step(at, minutes: -15, now: model.now, zone: zone)) }
                Spacer(minLength: 0)
                DatePicker(tr("ends.thereBy"), selection: clock(at, zone), displayedComponents: .hourAndMinute)
                    .labelsHidden()
                    .environment(\.timeZone, TimeZone(identifier: zone) ?? .current)
                    .environment(\.locale, pickerLocale)
                    .accessibilityIdentifier("ends-time")
                Spacer(minLength: 0)
                step("plus", "ends.later") { setTime(TripEnds.step(at, minutes: 15, now: model.now, zone: zone)) }
            }
            // The day, when it isn't today.
            if WBTime.localDate(at, zone) != WBTime.localDate(model.now, zone) {
                let by = Engine.arriveByLabel(at, now: model.now, zone: zone, style: base.style, lang: model.lang)
                Text(by.text).font(.wbZone).foregroundStyle(WB.ink2).accessibilityLabel(by.spoken)
            }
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
            set: { setTime(TripEnds.step($0, minutes: 0, now: model.now, zone: zone)) })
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
                // Stops growing at xxxLarge, as the way's glyphs do, to stay clear of the words.
                Image(systemName: symbol).foregroundStyle(WB.accent).dynamicTypeSize(...DynamicTypeSize.xxxLarge)
                    .frame(width: 24).accessibilityHidden(true)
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

/// The minutes the rider sets, under what they are for.
private struct OwnMinutes: View {
    let title: String
    let selected: Int?
    let choose: (Int) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title).font(.wbLink).foregroundStyle(WB.ink)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
            MinuteChips(selected: selected, choose: choose)
        }
    }
}

/// Typical minutes from 5 to 90, and the rider's own number when it is another.
private struct MinuteChips: View {
    @Environment(AppModel.self) private var model
    let selected: Int?
    let choose: (Int) -> Void
    @ScaledMetric(relativeTo: .footnote) private var chipWidth: CGFloat = 66

    var body: some View {
        let all = Array(Set(TripEnds.minuteChoices + [selected].compactMap { $0 })).sorted()
        LazyVGrid(columns: [GridItem(.adaptive(minimum: chipWidth), spacing: 8)], alignment: .leading, spacing: 8) {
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
