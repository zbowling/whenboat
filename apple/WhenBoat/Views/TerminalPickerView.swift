import MapKit
import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The terminal picker (docs/flows/terminal-picker.md): a map of the ferry
/// terminals and the list of their names, behind each stop of the route. One
/// tap on a name picks and closes; a tap on a dot says what it is, with a
/// button that picks it. Rows say where the ferries go: never minutes, a
/// distance or a way of getting there. On FROM the list starts with
/// `Your ferries` (docs/flows/welcome.md).
struct TripPickerSheet: View {
    @Environment(AppModel.self) private var model
    private var dismiss = CloseSheet()
    let stop: TripStop

    /// The terminals at the tapped dot.
    @State private var tapped: [String] = []
    @State private var shows: Shows?
    /// The dot of many that was tapped.
    @State private var joined: [String] = []
    @State private var turn = 0
    /// The rider's text size, as a share of the usual one.
    @ScaledMetric(relativeTo: .body) private var unit: CGFloat = 1

    /// What the map is on: the terminals near the rider, the trip, every terminal, or a dot of many.
    private enum Shows { case near, trip, all, joined }

    /// From this width the map is beside the list.
    private static let wide = 600.0
    private static let wideShare = 0.55
    private static let share = 0.46
    /// Less height than this, counted in the rider's text size, and the names matter more than the map.
    private static let tooLow = 380.0
    /// The same with the map beside the list.
    private static let tooLowWide = 240.0

    init(stop: TripStop) { self.stop = stop }

    private func tr(_ key: String, _ params: [String: String] = [:]) -> String { L10n.tr(model.lang, "picker." + key, params) }

    var body: some View {
        let points = points
        NavigationStack {
            GeometryReader { space in
                let wide = space.size.width >= Self.wide
                let map = !points.isEmpty && space.size.height / unit >= (wide ? Self.tooLowWide : Self.tooLow)
                let layout = wide ? AnyLayout(HStackLayout(spacing: 0)) : AnyLayout(VStackLayout(spacing: 0))
                layout {
                    if map {
                        pane(points)
                            .frame(
                                width: wide ? space.size.width * Self.wideShare : nil,
                                height: wide ? nil : space.size.height * Self.share)
                    }
                    VStack(spacing: 0) {
                        if points.isEmpty { noMap }
                        card
                        list
                    }
                }
            }
            .background(WB.bg.ignoresSafeArea())
            .tint(WB.accent)
            .navigationTitle(stop == .from ? L10n.tr(model.lang, "welcome.change") : tr("to"))
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            // The title is over the map and the list: one ground under both.
            .toolbarBackground(WB.bg, for: .navigationBar)
            .toolbarBackgroundVisibility(.visible, for: .navigationBar)
            #endif
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } } }
        }
        // Room for the map beside the list on an iPad.
        .presentationSizing(.page)
    }

    /// No travel table, so nowhere to put the dots. A map hidden for large text says nothing.
    private var noMap: some View {
        Text(tr("mapOff"))
            .font(.wbZone).foregroundStyle(WB.ink2)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, WB.Metric.gutter)
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(WB.panel)
    }

    // MARK: The terminals

    private var all: [Terminal] { model.store.terminals?.terminals ?? [] }
    private var boarding: [Terminal] { TerminalChoice.byName(all.filter { !$0.destinations.isEmpty }) }
    private var from: String { model.state?.from.id ?? "" }
    private var current: String { stop == .from ? from : model.state?.to.id ?? "" }
    private var listed: [Terminal] { stop == .from ? boarding : TerminalChoice.destinations(from: from, in: all) }

    private func short(_ id: String) -> String { all.first { $0.id == id }?.shortName ?? id }

    private func goes(_ t: Terminal) -> String {
        TerminalPicker.goes(model.lang, TerminalChoice.destinations(from: t.id, in: all).map(\.shortName))
    }

    /// The engine's `nearYou`, quickest first.
    private var near: [String] { model.locationOn ? model.location.nearYou(listed: boarding.map(\.id)) : [] }
    private var closest: String? { model.locationOn ? model.location.located?.terminal : nil }
    /// The terminals the map opens on with the rider.
    private var close: [String] { near.isEmpty ? [closest].compactMap(\.self) : near }

    /// No pick is live, and location can say which is closest: `Closest to me` is the selected row.
    private var automatic: Bool {
        stop == .from && model.location.available && model.locationOn && model.state.map { $0.choice?.source != .pick } ?? true
    }

    // MARK: The map

    /// Where each terminal's gate is, from the travel table.
    private var points: [String: DirectionsPoint] {
        guard let table = model.placesTable else { return [:] }
        let layers = Directions.layers(table)
        return Dictionary(
            uniqueKeysWithValues: mapped.compactMap { t in Directions.point(layers[t.id], gettingThere: "walk").map { (t.id, $0) } })
    }

    /// The map's terminals: those with a ferry, and on TO also one that ferries only arrive at.
    private var mapped: [Terminal] {
        let boarding = boarding
        return boarding + listed.filter { t in !boarding.contains { $0.id == t.id } }
    }

    /// Flow: docs/flows/terminal-picker.md#open-the-map
    private func look(_ shows: Shows) -> TerminalMap.Look {
        let every = boarding.map(\.id)
        return switch shows {
        case .near: .init(ids: close, rider: true, turn: turn)
        case .trip: .init(ids: TerminalPicker.opening(near: [], from: from, destinations: listed.map(\.id), all: every), turn: turn)
        case .all: .init(ids: every, turn: turn)
        case .joined: .init(ids: joined, turn: turn)
        }
    }

    private func pane(_ points: [String: DirectionsPoint]) -> some View {
        let now = shows ?? (stop == .to && !from.isEmpty ? .trip : close.isEmpty ? .all : .near)
        let button = now != .all || !close.isEmpty ? tr(now == .all ? "nearMe" : "wholeBay") : nil
        return TerminalMap(
            lang: model.lang, content: content(points),
            // The answer's last fix, on this map only.
            rider: model.location.recentOnMap().map {
                DirectionsPoint(latE6: $0.latE6, lonE6: $0.lonE6).coordinate
            },
            look: look(now), button: button, tap: { tapped = $0 },
            closer: {
                joined = $0
                show(.joined)
            }
        )
        .overlay(alignment: .bottomTrailing) {
            if let button { TerminalMapButton(words: button) { show(now == .all ? .near : .all) } }
        }
    }

    private func show(_ next: Shows) {
        shows = next
        turn += 1
    }

    private func content(_ points: [String: DirectionsPoint]) -> TerminalMapContent {
        // Once each: these read the whole timetable, and `close` the travel table.
        let mapped = mapped
        let listed = listed
        let close = close
        let reached = Set(listed.map(\.id))
        // One no ferry goes to has a card, and the terminal in use is the selected one.
        let selected = tapped.first(where: reached.contains) ?? current
        // Where room runs out, the names that matter most are placed first.
        func rank(_ id: String) -> Int {
            if id == selected { return 0 }
            if stop == .to, id == from { return 1 }
            if !reached.contains(id) { return 4 }
            return close.contains(id) ? 2 : 3
        }
        let lines: [[String]] =
            if stop == .from {
                TerminalChoice.destinations(from: selected, in: all).map { [selected, $0.id] }
            } else {
                listed.map { [from, $0.id] }
            }
        let dots = mapped.compactMap { t in
            points[t.id].map { p in
                TerminalDot(id: t.id, lat: p.latitude, lon: p.longitude, short: t.shortName, reached: reached.contains(t.id))
            }
        }
        // Of two that matter the same, the one with more ferries: the city's keeps its name in the whole Bay.
        func order(_ d: (offset: Int, element: TerminalDot)) -> (Int, Int, Int) {
            (rank(d.element.id), -(mapped.first { $0.id == d.element.id }?.destinations.count ?? 0), d.offset)
        }
        return TerminalMapContent(
            dots: dots.enumerated().sorted { order($0) < order($1) }.map(\.element),
            selected: selected, from: stop == .to ? from : nil, lines: lines)
    }

    /// The terminals at a tapped dot, each with its button. Not for the one already picked.
    @ViewBuilder private var card: some View {
        if !tapped.isEmpty, tapped != [current] {
            VStack(alignment: .leading, spacing: 10) {
                ForEach(tapped.compactMap { id in all.first { $0.id == id } }) { t in
                    let open = listed.contains { $0.id == t.id }
                    let sub = stop == .from ? goes(t) : open || t.id == from ? "" : tr("noFerry", ["name": short(from)])
                    VStack(alignment: .leading, spacing: 2) {
                        Text(t.name).font(.wbStop).foregroundStyle(WB.ink).accessibilityAddTraits(.isHeader)
                        if !sub.isEmpty { Text(sub).font(.wbZone).foregroundStyle(WB.ink2) }
                    }
                    .fixedSize(horizontal: false, vertical: true)
                    if open {
                        Button(tr(stop == .from ? "leaveHere" : "goHere")) { choose(t.id) }
                            .buttonStyle(WBPrimaryButtonStyle())
                            .accessibilityIdentifier("dot-pick-\(t.id)")
                    }
                }
            }
            .padding(.horizontal, WB.Metric.gutter)
            .padding(.vertical, 14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .overlay(alignment: .bottom) { Rectangle().fill(WB.rule).frame(height: 1) }
        }
    }

    // MARK: The list

    /// Flow: docs/flows/terminal-picker.md#list-the-terminals
    private var list: some View {
        Form {
            if stop == .from {
                YourFerriesSection { dismiss() }
                if model.location.available { closestSection }
                ForEach(TerminalPicker.sections(boarding.map(\.id), near: near)) { section in
                    Section {
                        ForEach(section.ids, id: \.self) { row($0, second: true) }
                    } header: {
                        Text(section.area.title(model.lang) ?? String(localized: "Near you")).wbFormNote()
                    }
                    .listRowBackground(WB.panel)
                }
            } else {
                Section {
                    ForEach(TerminalPicker.sections(listed.map(\.id), near: []).flatMap(\.ids), id: \.self) { row($0, second: false) }
                } header: {
                    Text(tr("fromHere", ["name": short(from)])).wbFormNote()
                }
                .listRowBackground(WB.panel)
            }
        }
        .wbForm()
        // The app's own ground, as on the main screen it opens from.
        .scrollContentBackground(.hidden)
        .accessibilityIdentifier("terminal-list")
    }

    private var closestSection: some View {
        let value =
            model.locationOn
            ? closest.flatMap { id in all.first { $0.id == id }?.name } ?? String(localized: "Not found yet") : tr("seeYou")
        return Section {
            Button {
                model.closestToMe()
                dismiss()
            } label: {
                PickerRow(name: String(localized: "Closest to me"), sub: value, on: automatic)
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Closest to me")
            .accessibilityValue(value)
            .accessibilityAddTraits(automatic ? [.isButton, .isSelected] : .isButton)
            .accessibilityIdentifier("pick-closest")
        } header: {
            Text(tr("from")).wbFormNote()
        }
        .listRowBackground(WB.panel)
    }

    @ViewBuilder private func row(_ id: String, second: Bool) -> some View {
        if let t = all.first(where: { $0.id == id }) {
            let on = id == current && !automatic
            Button {
                choose(id)
            } label: {
                PickerRow(name: t.name, sub: second ? goes(t) : "", on: on)
            }
            .buttonStyle(.plain)
            .accessibilityAddTraits(on ? .isSelected : [])
            .accessibilityIdentifier("pick-\(id)")
        }
    }

    /// A pick changes this end and keeps the other; today's TO as FROM swaps the trip.
    /// Flow: docs/flows/trip.md#settle-a-pick
    private func choose(_ id: String) {
        defer { dismiss() }
        guard let scene = model.tripScene(),
            let trip = TripChooser.pickStop(
                catalog: scene.catalog, boards: scene.boards, shown: model.state.map { TripPair(from: $0.from.id, to: $0.to.id) },
                stop: stop, terminal: id, now: model.now, timeZone: scene.timeZone)
        else { return }
        model.browse(from: trip.from, to: trip.to)
    }
}

/// A name, its second line, and a checkmark on the one in use.
private struct PickerRow: View {
    let name: String
    let sub: String
    let on: Bool

    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(name).foregroundStyle(WB.ink)
                if !sub.isEmpty { Text(sub).font(.wbZone).foregroundStyle(WB.ink2) }
            }
            .multilineTextAlignment(.leading)
            .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 8)
            if on { Image(systemName: "checkmark").foregroundStyle(WB.accent).accessibilityHidden(true) }
        }
        .frame(maxWidth: .infinity, minHeight: WB.Metric.tapTarget, alignment: .leading)
        .contentShape(Rectangle())
    }
}
